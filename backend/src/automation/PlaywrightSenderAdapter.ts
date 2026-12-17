import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright';
import { SCREENSHOT_DIR, env } from '../config/env.js';
import { validateTikTokVideoUrl } from '../utils/validators.js';
import {
  CaptchaOrCheckpointError,
  SessionExpiredError,
  type SenderAdapter,
  type SendVideoParams,
  type SendVideoResult,
  type StepEvent,
  type VerifySessionResult,
} from './SenderAdapter.js';
import { TIKTOK_SELECTORS, TIKTOK_URLS } from './tiktokSelectors.js';

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function humanDelay(minMs = 450, maxMs = 1100): Promise<void> {
  await new Promise((r) => setTimeout(r, randomInt(minMs, maxMs)));
}

export class PlaywrightSenderAdapter implements SenderAdapter {
  public readonly mode = 'REAL' as const;
  private browser: Browser | null = null;

  private async ensureBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }
    this.browser = await chromium.launch({
      headless: env.PLAYWRIGHT_HEADLESS,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
      ],
    });
    return this.browser;
  }

  private async createContext(storageStateJson: string): Promise<BrowserContext> {
    const browser = await this.ensureBrowser();
    const parsedState = JSON.parse(storageStateJson);
    const context = await browser.newContext({
      storageState: parsedState,
      viewport: { width: 1280, height: 800 },
      locale: 'id-ID',
      timezoneId: 'Asia/Jakarta',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    });
    context.setDefaultTimeout(env.PLAYWRIGHT_TIMEOUT_MS);
    return context;
  }

  private async captureScreenshot(page: Page, prefix: string): Promise<string | null> {
    try {
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
      const filename = `${safePrefix}_${Date.now()}.png`;
      const fullPath = path.join(SCREENSHOT_DIR, filename);
      await page.screenshot({ path: fullPath, fullPage: false });
      return filename;
    } catch {
      return null;
    }
  }

  private async findFirstVisible(page: Page, selectors: string[], timeoutMs = 4000): Promise<Locator | null> {
    for (const selector of selectors) {
      try {
        const loc = page.locator(selector).first();
        await loc.waitFor({ state: 'visible', timeout: timeoutMs });
        return loc;
      } catch {
        // Coba selector fallback berikutnya
      }
    }
    return null;
  }

  private async checkForCaptchaOrLogin(page: Page, contextPrefix: string): Promise<void> {
    const currentUrl = page.url().toLowerCase();

    // 1. Cek CAPTCHA / Checkpoint
    const captchaLoc = await this.findFirstVisible(page, TIKTOK_SELECTORS.captchaAndCheckpointIndicators, 1500);
    if (captchaLoc || currentUrl.includes('verify') || currentUrl.includes('captcha')) {
      const shot = await this.captureScreenshot(page, `captcha_${contextPrefix}`);
      throw new CaptchaOrCheckpointError(
        'Terdeteksi CAPTCHA atau checkpoint verifikasi TikTok. Antrean dijeda otomatis untuk penanganan manual.',
        shot,
      );
    }

    // 2. Cek halaman login / session expired
    const loginLoc = await this.findFirstVisible(page, TIKTOK_SELECTORS.loggedOutIndicators, 1500);
    if (loginLoc || currentUrl.includes('/login')) {
      const shot = await this.captureScreenshot(page, `expired_${contextPrefix}`);
      throw new SessionExpiredError(
        'Session TikTok tidak valid atau sudah expired (halaman login terdeteksi). Silakan perbarui cookies/storageState.',
        shot,
      );
    }
  }

  async verifySession(storageStateJson?: string | null): Promise<VerifySessionResult> {
    if (!storageStateJson) {
      return {
        valid: false,
        status: 'EXPIRED',
        message: 'Belum ada cookies / storageState TikTok yang tersimpan.',
        screenshotPath: null,
      };
    }

    let context: BrowserContext | null = null;
    try {
      context = await this.createContext(storageStateJson);
      const page = await context.newPage();
      await page.goto(TIKTOK_URLS.messages, { waitUntil: 'domcontentloaded' });
      await humanDelay(2000, 3000);

      await this.checkForCaptchaOrLogin(page, 'verify');

      const loggedIn = await this.findFirstVisible(page, TIKTOK_SELECTORS.loggedInIndicators, 5000);
      const hasDmBox = await this.findFirstVisible(
        page,
        [...TIKTOK_SELECTORS.dmSearchInput, ...TIKTOK_SELECTORS.dmMessageInput],
        3000,
      );

      if (loggedIn || hasDmBox) {
        return {
          valid: true,
          status: 'CONNECTED',
          message: 'Session TikTok aktif dan berhasil mengakses halaman TikTok Messages.',
          screenshotPath: null,
        };
      }

      const shot = await this.captureScreenshot(page, 'verify_unknown');
      return {
        valid: false,
        status: 'EXPIRED',
        message: 'Tidak dapat memverifikasi elemen akun login di TikTok Web. Periksa screenshot debug.',
        screenshotPath: shot,
      };
    } catch (err) {
      if (err instanceof CaptchaOrCheckpointError) {
        return {
          valid: false,
          status: 'NEEDS_ACTION',
          message: err.message,
          screenshotPath: err.screenshotPath,
        };
      }
      if (err instanceof SessionExpiredError) {
        return {
          valid: false,
          status: 'EXPIRED',
          message: err.message,
          screenshotPath: err.screenshotPath,
        };
      }
      return {
        valid: false,
        status: 'EXPIRED',
        message: `Gagal memverifikasi session: ${err instanceof Error ? err.message : String(err)}`,
        screenshotPath: null,
      };
    } finally {
      if (context) {
        await context.close().catch(() => {});
      }
    }
  }

  async sendVideo(params: SendVideoParams): Promise<SendVideoResult> {
    const started = Date.now();
    const emit = (step: StepEvent['step'], message: string) => {
      params.onStep?.({ step, message, timestamp: new Date().toISOString() });
    };

    const urlCheck = validateTikTokVideoUrl(params.videoUrl);
    emit('VALIDATE_URL', `Memvalidasi URL video: ${params.videoUrl}`);
    if (!urlCheck.valid) {
      emit('ERROR', urlCheck.error ?? 'URL video tidak valid');
      return {
        success: false,
        durationMs: Date.now() - started,
        errorMessage: urlCheck.error ?? 'URL video tidak valid',
      };
    }

    if (!params.storageStateJson) {
      const msg = 'Session TikTok belum dikonfigurasi. Upload cookies/storageState terlebih dahulu di halaman Settings.';
      emit('ERROR', msg);
      return {
        success: false,
        durationMs: Date.now() - started,
        errorMessage: msg,
        sessionIssue: 'EXPIRED',
      };
    }

    let context: BrowserContext | null = null;
    let page: Page | null = null;

    try {
      emit('CHECK_SESSION', 'Membuka browser Playwright dengan storageState terenkripsi...');
      context = await this.createContext(params.storageStateJson);
      page = await context.newPage();

      // Buka profil target untuk masuk ke DM target secara presisi
      emit('OPEN_DM', `Membuka profil @${params.username} untuk memulai/membuka DM...`);
      await page.goto(TIKTOK_URLS.profile(params.username), { waitUntil: 'domcontentloaded' });
      await humanDelay(1800, 3000);

      await this.checkForCaptchaOrLogin(page, `profile_${params.username}`);

      const msgBtn = await this.findFirstVisible(page, TIKTOK_SELECTORS.profileMessageButton, 6000);
      if (msgBtn) {
        await msgBtn.click();
        await humanDelay(1800, 3000);
      } else {
        // Fallback: buka /messages lalu cari percakapan username
        emit('OPEN_DM', `Tombol Message di profil tidak terlihat, mencoba pencarian di /messages untuk @${params.username}...`);
        await page.goto(TIKTOK_URLS.messages, { waitUntil: 'domcontentloaded' });
        await humanDelay(1800, 2800);
        await this.checkForCaptchaOrLogin(page, `messages_${params.username}`);

        const searchInput = await this.findFirstVisible(page, TIKTOK_SELECTORS.dmSearchInput, 4000);
        if (searchInput) {
          await searchInput.click();
          await searchInput.fill(params.username);
          await humanDelay(1000, 1800);
        }

        const convoItem = await this.findFirstVisible(
          page,
          TIKTOK_SELECTORS.dmConversationItemByUsername(params.username),
          5000,
        );
        if (!convoItem) {
          const shot = await this.captureScreenshot(page, `dm_not_found_${params.username}`);
          const msg = `Tidak menemukan ruang DM untuk @${params.username}. Pastikan akun sudah saling follow (mutual) atau pernah chat sebelumnya.`;
          emit('ERROR', msg);
          return {
            success: false,
            durationMs: Date.now() - started,
            errorMessage: msg,
            screenshotPath: shot,
          };
        }
        await convoItem.click();
        await humanDelay(1200, 2200);
      }

      await this.checkForCaptchaOrLogin(page, `dm_${params.username}`);

      // Cek apakah DM dibatasi (akun privat / bukan mutual)
      const restricted = await this.findFirstVisible(page, TIKTOK_SELECTORS.dmBlockedOrRestrictedIndicators, 1500);
      if (restricted) {
        const shot = await this.captureScreenshot(page, `dm_restricted_${params.username}`);
        const msg = `Akun @${params.username} membatasi pesan DM (bukan mutual atau privasi DM aktif).`;
        emit('ERROR', msg);
        return {
          success: false,
          durationMs: Date.now() - started,
          errorMessage: msg,
          screenshotPath: shot,
        };
      }

      // Cari kolom input pesan DM
      emit('SEND_VIDEO', `Mengetik dan mengirim tautan video ke @${params.username}...`);
      const inputBox = await this.findFirstVisible(page, TIKTOK_SELECTORS.dmMessageInput, 8000);
      if (!inputBox) {
        const shot = await this.captureScreenshot(page, `input_missing_${params.username}`);
        const msg = 'Kolom input pesan DM TikTok tidak ditemukan. Selector DOM mungkin berubah (cek src/automation/tiktokSelectors.ts).';
        emit('ERROR', msg);
        return {
          success: false,
          durationMs: Date.now() - started,
          errorMessage: msg,
          screenshotPath: shot,
        };
      }

      await inputBox.click();
      await humanDelay(300, 600);
      await page.keyboard.type(urlCheck.normalizedUrl!, { delay: randomInt(18, 45) });
      await humanDelay(500, 1000);

      // Coba klik tombol Send, jika tidak ada gunakan tombol Enter
      const sendBtn = await this.findFirstVisible(page, TIKTOK_SELECTORS.dmSendButton, 2000);
      if (sendBtn) {
        await sendBtn.click();
      } else {
        await page.keyboard.press('Enter');
      }

      emit('CONFIRM', 'Menunggu konfirmasi pengiriman pesan di ruang DM...');
      await humanDelay(1800, 2800);
      await this.checkForCaptchaOrLogin(page, `confirm_${params.username}`);

      let shot: string | null = null;
      if (params.captureScreenshotOnSuccess) {
        shot = await this.captureScreenshot(page, `test_ok_${params.username}`);
      }

      const durationMs = Date.now() - started;
      emit('DONE', `Pesan video berhasil dikirim ke @${params.username} (${durationMs} ms).`);
      return {
        success: true,
        durationMs,
        screenshotPath: shot,
      };
    } catch (err) {
      if (err instanceof CaptchaOrCheckpointError) {
        emit('ERROR', err.message);
        return {
          success: false,
          durationMs: Date.now() - started,
          errorMessage: err.message,
          screenshotPath: err.screenshotPath,
          sessionIssue: 'NEEDS_ACTION',
        };
      }
      if (err instanceof SessionExpiredError) {
        emit('ERROR', err.message);
        return {
          success: false,
          durationMs: Date.now() - started,
          errorMessage: err.message,
          screenshotPath: err.screenshotPath,
          sessionIssue: 'EXPIRED',
        };
      }

      const shot = page ? await this.captureScreenshot(page, `error_${params.username}`) : null;
      const msg = err instanceof Error ? err.message : String(err);
      emit('ERROR', `Gagal mengirim ke @${params.username}: ${msg}`);
      return {
        success: false,
        durationMs: Date.now() - started,
        errorMessage: msg,
        screenshotPath: shot,
      };
    } finally {
      if (context) {
        await context.close().catch(() => {});
      }
    }
  }

  async cleanup(): Promise<void> {
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
    }
  }
}
