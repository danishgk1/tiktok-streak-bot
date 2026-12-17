import { settingsRepo } from '../db/repositories.js';
import { formatWibDateTime } from '../utils/timezone.js';

export interface NotificationResult {
  telegram: { configured: boolean; sent: boolean; error?: string };
  discord: { configured: boolean; sent: boolean; error?: string };
}

async function sendTelegramMessage(token: string, chatId: string, text: string): Promise<void> {
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Telegram HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
}

async function sendDiscordWebhook(webhookUrl: string, content: string): Promise<void> {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'TikTok Streak Bot',
      content,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Discord HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
}

export const notificationService = {
  async sendRaw(title: string, lines: string[]): Promise<NotificationResult> {
    const settings = settingsRepo.get();
    const result: NotificationResult = {
      telegram: { configured: false, sent: false },
      discord: { configured: false, sent: false },
    };

    const tgToken = settings.telegram_bot_token.trim();
    const tgChatId = settings.telegram_chat_id.trim();
    const discordUrl = settings.discord_webhook_url.trim();

    if (tgToken && tgChatId) {
      result.telegram.configured = true;
      const htmlText = `<b>${title}</b>\n${lines.join('\n')}\n<i>${formatWibDateTime()}</i>`;
      try {
        await sendTelegramMessage(tgToken, tgChatId, htmlText);
        result.telegram.sent = true;
      } catch (err) {
        result.telegram.error = err instanceof Error ? err.message : String(err);
      }
    }

    if (discordUrl) {
      result.discord.configured = true;
      const mdText = `**${title}**\n${lines.join('\n')}\n_${formatWibDateTime()}_`;
      try {
        await sendDiscordWebhook(discordUrl, mdText);
        result.discord.sent = true;
      } catch (err) {
        result.discord.error = err instanceof Error ? err.message : String(err);
      }
    }

    return result;
  },

  async sendBatchSummary(summary: {
    triggerType: string;
    mode: string;
    status: string;
    total: number;
    success: number;
    failed: number;
    skipped: number;
    durationSec: number;
    note?: string;
  }): Promise<void> {
    const settings = settingsRepo.get();
    if (!settings.notify_on_daily_summary) return;
    const lines = [
      `• Trigger: ${summary.triggerType} (${summary.mode})`,
      `• Status: ${summary.status}`,
      `• Total Target: ${summary.total}`,
      `• Sukses: ${summary.success} | Gagal: ${summary.failed} | Dilewati: ${summary.skipped}`,
      `• Durasi: ${summary.durationSec} detik`,
    ];
    if (summary.note) lines.push(`• Catatan: ${summary.note}`);
    await this.sendRaw('🔥 Laporan Batch TikTok Streak', lines);
  },

  async sendSessionAlert(issueType: 'EXPIRED' | 'NEEDS_ACTION', detail: string): Promise<void> {
    const settings = settingsRepo.get();
    if (!settings.notify_on_session_alert) return;
    const emoji = issueType === 'NEEDS_ACTION' ? '⚠️' : '🔐';
    await this.sendRaw(`${emoji} ALERT: Session TikTok ${issueType}`, [
      detail,
      'Antrean batch dijeda otomatis. Silakan buka dashboard untuk cek screenshot debug dan perbarui session.',
    ]);
  },

  async sendTestNotification(): Promise<NotificationResult> {
    return this.sendRaw('✅ Test Notifikasi TikTok Streak Automation', [
      'Koneksi webhook berhasil! Notifikasi ringkasan batch 03:00 WIB dan alert session aktif.',
    ]);
  },
};
