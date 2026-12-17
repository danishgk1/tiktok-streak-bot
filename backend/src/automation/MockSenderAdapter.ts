import { env } from '../config/env.js';
import { validateTikTokVideoUrl } from '../utils/validators.js';
import type { SenderAdapter, SendVideoParams, SendVideoResult, StepEvent, VerifySessionResult } from './SenderAdapter.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class MockSenderAdapter implements SenderAdapter {
  public readonly mode = 'MOCK' as const;

  async verifySession(): Promise<VerifySessionResult> {
    await sleep(350);
    return {
      valid: true,
      status: 'CONNECTED',
      message: '[MOCK] Simulasi verifikasi session berhasil (tidak menyentuh akun TikTok asli).',
      screenshotPath: null,
    };
  }

  async sendVideo(params: SendVideoParams): Promise<SendVideoResult> {
    const started = Date.now();
    const emit = (step: StepEvent['step'], message: string) => {
      params.onStep?.({ step, message, timestamp: new Date().toISOString() });
    };

    try {
      emit('VALIDATE_URL', `[MOCK] Memvalidasi URL video: ${params.videoUrl}`);
      await sleep(250);
      const urlCheck = validateTikTokVideoUrl(params.videoUrl);
      if (!urlCheck.valid) {
        emit('ERROR', `[MOCK] URL tidak valid: ${urlCheck.error}`);
        return {
          success: false,
          durationMs: Date.now() - started,
          errorMessage: urlCheck.error ?? 'URL video tidak valid',
          screenshotPath: null,
        };
      }

      emit('CHECK_SESSION', '[MOCK] Memeriksa session simulasi TikTok...');
      await sleep(300);

      emit('OPEN_DM', `[MOCK] Membuka ruang DM target @${params.username}...`);
      await sleep(450 + Math.floor(Math.random() * 350));

      emit('SEND_VIDEO', `[MOCK] Mengirim tautan video TikTok ke @${params.username}...`);
      await sleep(500 + Math.floor(Math.random() * 450));

      // Simulasi kegagalan acak opsional sesuai MOCK_FAIL_RATE
      if (Math.random() < env.MOCK_FAIL_RATE) {
        const mockError = `[MOCK] Simulasi timeout jaringan saat mengirim ke @${params.username}`;
        emit('ERROR', mockError);
        return {
          success: false,
          durationMs: Date.now() - started,
          errorMessage: mockError,
          screenshotPath: null,
        };
      }

      emit('CONFIRM', `[MOCK] Pesan video terkonfirmasi terkirim ke @${params.username}.`);
      await sleep(200);

      const durationMs = Date.now() - started;
      emit('DONE', `[MOCK] Selesai dalam ${durationMs} ms.`);
      return {
        success: true,
        durationMs,
        screenshotPath: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      emit('ERROR', `[MOCK] Error tak terduga: ${msg}`);
      return {
        success: false,
        durationMs: Date.now() - started,
        errorMessage: msg,
        screenshotPath: null,
      };
    }
  }

  async cleanup(): Promise<void> {
    // Tidak ada resource browser yang perlu ditutup di mode Mock
  }
}
