import { Router } from 'express';
import cron from 'node-cron';
import { z } from 'zod';
import { friendsRepo, settingsRepo, videosRepo } from '../db/repositories.js';
import { requireAuth } from '../middleware/auth.js';
import { notificationService } from '../services/notificationService.js';
import { schedulerService } from '../services/schedulerService.js';
import { normalizeTikTokUsername, validateTikTokVideoUrl } from '../utils/validators.js';

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get('/', (_req, res) => {
  const settings = settingsRepo.get();
  res.json({
    ...settings,
    auto_run_enabled: Boolean(settings.auto_run_enabled),
    notify_on_daily_summary: Boolean(settings.notify_on_daily_summary),
    notify_on_session_alert: Boolean(settings.notify_on_session_alert),
    global_pause: Boolean(settings.global_pause),
    scheduler: schedulerService.getStatus(),
  });
});

const updateSettingsSchema = z.object({
  cron_expression: z.string().min(5).max(60).optional(),
  auto_run_enabled: z.boolean().optional(),
  sender_mode: z.enum(['MOCK', 'REAL']).optional(),
  min_delay_sec: z.number().int().min(1).max(600).optional(),
  max_delay_sec: z.number().int().min(1).max(900).optional(),
  max_retries: z.number().int().min(0).max(5).optional(),
  max_batch_size: z.number().int().min(1).max(500).optional(),
  video_rotation_mode: z.enum(['SINGLE', 'RANDOM', 'SEQUENTIAL']).optional(),
  active_video_id: z.number().int().positive().nullable().optional(),
  telegram_bot_token: z.string().max(200).optional(),
  telegram_chat_id: z.string().max(100).optional(),
  discord_webhook_url: z.string().max(400).optional(),
  notify_on_daily_summary: z.boolean().optional(),
  notify_on_session_alert: z.boolean().optional(),
  log_retention_days: z.number().int().min(1).max(365).optional(),
  global_pause: z.boolean().optional(),
});

settingsRouter.patch('/', (req, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Pengaturan tidak valid.', details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  if (data.cron_expression && !cron.validate(data.cron_expression)) {
    res.status(400).json({ error: 'Format cron expression tidak valid (contoh: 0 3 * * *).' });
    return;
  }

  const current = settingsRepo.get();
  const minDelay = data.min_delay_sec ?? current.min_delay_sec;
  const maxDelay = data.max_delay_sec ?? current.max_delay_sec;
  if (minDelay > maxDelay) {
    res.status(400).json({ error: 'Random delay minimum tidak boleh lebih besar dari maksimum.' });
    return;
  }

  const updated = settingsRepo.update({
    cron_expression: data.cron_expression,
    auto_run_enabled: data.auto_run_enabled === undefined ? undefined : data.auto_run_enabled ? 1 : 0,
    sender_mode: data.sender_mode,
    min_delay_sec: data.min_delay_sec,
    max_delay_sec: data.max_delay_sec,
    max_retries: data.max_retries,
    max_batch_size: data.max_batch_size,
    video_rotation_mode: data.video_rotation_mode,
    active_video_id: data.active_video_id,
    telegram_bot_token: data.telegram_bot_token,
    telegram_chat_id: data.telegram_chat_id,
    discord_webhook_url: data.discord_webhook_url,
    notify_on_daily_summary:
      data.notify_on_daily_summary === undefined ? undefined : data.notify_on_daily_summary ? 1 : 0,
    notify_on_session_alert:
      data.notify_on_session_alert === undefined ? undefined : data.notify_on_session_alert ? 1 : 0,
    log_retention_days: data.log_retention_days,
    global_pause: data.global_pause === undefined ? undefined : data.global_pause ? 1 : 0,
  });

  if (data.cron_expression !== undefined || data.auto_run_enabled !== undefined || data.global_pause !== undefined) {
    schedulerService.reloadDailySchedule();
  }

  res.json({
    ...updated,
    auto_run_enabled: Boolean(updated.auto_run_enabled),
    notify_on_daily_summary: Boolean(updated.notify_on_daily_summary),
    notify_on_session_alert: Boolean(updated.notify_on_session_alert),
    global_pause: Boolean(updated.global_pause),
    scheduler: schedulerService.getStatus(),
  });
});

settingsRouter.post('/test-notification', async (_req, res) => {
  const result = await notificationService.sendTestNotification();
  res.json({ ok: result.telegram.sent || result.discord.sent, result });
});

// Export backup JSON (daftar teman + video pool + preferensi non-sensitif)
settingsRouter.get('/backup/export', (_req, res) => {
  const settings = settingsRepo.get();
  const payload = {
    exportedAt: new Date().toISOString(),
    version: 1,
    settings: {
      cron_expression: settings.cron_expression,
      auto_run_enabled: Boolean(settings.auto_run_enabled),
      sender_mode: settings.sender_mode,
      min_delay_sec: settings.min_delay_sec,
      max_delay_sec: settings.max_delay_sec,
      max_retries: settings.max_retries,
      max_batch_size: settings.max_batch_size,
      video_rotation_mode: settings.video_rotation_mode,
      log_retention_days: settings.log_retention_days,
    },
    friends: friendsRepo.list().map((f) => ({
      username: f.username,
      display_note: f.display_note,
      is_active: Boolean(f.is_active),
      sort_order: f.sort_order,
    })),
    videos: videosRepo.list().map((v) => ({
      url: v.url,
      title: v.title,
      is_active: Boolean(v.is_active),
    })),
  };

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="tiktok-streak-backup.json"');
  res.send(JSON.stringify(payload, null, 2));
});

const importBackupSchema = z.object({
  friends: z
    .array(
      z.object({
        username: z.string(),
        display_note: z.string().optional(),
        is_active: z.boolean().optional(),
        sort_order: z.number().int().optional(),
      }),
    )
    .optional()
    .default([]),
  videos: z
    .array(
      z.object({
        url: z.string(),
        title: z.string().optional(),
        is_active: z.boolean().optional(),
      }),
    )
    .optional()
    .default([]),
});

settingsRouter.post('/backup/import', (req, res) => {
  const parsed = importBackupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Format JSON backup tidak valid.' });
    return;
  }

  let friendsAdded = 0;
  let videosAdded = 0;

  for (const f of parsed.data.friends) {
    const norm = normalizeTikTokUsername(f.username);
    if (!norm || friendsRepo.getByUsername(norm)) continue;
    friendsRepo.create({
      username: norm,
      display_note: f.display_note ?? '',
      is_active: f.is_active ?? true,
      sort_order: f.sort_order ?? 0,
    });
    friendsAdded += 1;
  }

  for (const v of parsed.data.videos) {
    const check = validateTikTokVideoUrl(v.url);
    if (!check.valid || !check.normalizedUrl || videosRepo.getByUrl(check.normalizedUrl)) continue;
    videosRepo.create({
      url: check.normalizedUrl,
      title: v.title ?? '',
      is_active: v.is_active ?? true,
    });
    videosAdded += 1;
  }

  res.json({ ok: true, friendsAdded, videosAdded });
});
