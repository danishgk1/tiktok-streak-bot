import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { friendsRepo, settingsRepo, videosRepo } from '../db/repositories.js';
import { requireAuth } from '../middleware/auth.js';
import { queueEngine } from '../services/queueEngine.js';
import { sseHub } from '../utils/sse.js';
import { normalizeTikTokUsername, validateTikTokVideoUrl } from '../utils/validators.js';

export const queueRouter = Router();
queueRouter.use(requireAuth);

// SSE real-time stream untuk progres antrean & Test Send
queueRouter.get('/events/stream', (req, res) => {
  sseHub.addClient(res);
  // Kirim state antrean terkini segera setelah terhubung
  const snapshot = queueEngine.getState();
  res.write(
    `event: queue_status\ndata: ${JSON.stringify({
      type: 'queue_status',
      timestamp: new Date().toISOString(),
      data: snapshot,
    })}\n\n`,
  );
  req.on('close', () => {
    res.end();
  });
});

queueRouter.get('/queue/status', (_req, res) => {
  res.json(queueEngine.getState());
});

const runBatchSchema = z.object({
  forceIgnoreIdempotency: z.boolean().optional().default(false),
});

queueRouter.post('/queue/run', async (req, res) => {
  const parsed = runBatchSchema.safeParse(req.body ?? {});
  const result = await queueEngine.runBatch({
    triggerType: 'MANUAL',
    forceIgnoreIdempotency: parsed.success ? parsed.data.forceIgnoreIdempotency : false,
  });
  res.status(result.started ? 200 : 400).json(result);
});

queueRouter.post('/queue/pause', (_req, res) => {
  const ok = queueEngine.pause();
  res.status(ok ? 200 : 400).json({ ok, state: queueEngine.getState() });
});

queueRouter.post('/queue/resume', (_req, res) => {
  const ok = queueEngine.resume();
  res.status(ok ? 200 : 400).json({ ok, state: queueEngine.getState() });
});

queueRouter.post('/queue/stop', (_req, res) => {
  const ok = queueEngine.stop();
  res.status(ok ? 200 : 400).json({ ok, state: queueEngine.getState() });
});

const testSendSchema = z.object({
  testId: z.string().min(4).max(64).optional(),
  friendId: z.number().int().positive().nullable().optional(),
  username: z.string().optional(),
  videoId: z.number().int().positive().nullable().optional(),
  videoUrl: z.string().optional(),
  mode: z.enum(['MOCK', 'REAL']).optional(),
});

queueRouter.post('/test-send', async (req, res) => {
  const parsed = testSendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Parameter Test Send tidak valid.' });
    return;
  }

  const data = parsed.data;
  const settings = settingsRepo.get();
  const mode = data.mode ?? settings.sender_mode;

  // Tentukan target username
  let targetUsername: string | null = null;
  let friendId: number | null = null;

  if (data.friendId) {
    const friend = friendsRepo.getById(data.friendId);
    if (!friend) {
      res.status(404).json({ error: 'Teman target tidak ditemukan.' });
      return;
    }
    targetUsername = friend.username;
    friendId = friend.id;
  } else if (data.username) {
    targetUsername = normalizeTikTokUsername(data.username);
  }

  if (!targetUsername) {
    res.status(400).json({ error: 'Pilih teman atau masukkan username TikTok yang valid.' });
    return;
  }

  // Tentukan link video
  let targetVideoUrl = '';
  if (data.videoUrl?.trim()) {
    const check = validateTikTokVideoUrl(data.videoUrl);
    if (!check.valid || !check.normalizedUrl) {
      res.status(400).json({ error: check.error ?? 'URL video tidak valid.' });
      return;
    }
    targetVideoUrl = check.normalizedUrl;
  } else if (data.videoId) {
    const vid = videosRepo.getById(data.videoId);
    if (!vid) {
      res.status(404).json({ error: 'Video dari library tidak ditemukan.' });
      return;
    }
    targetVideoUrl = vid.url;
  } else if (settings.active_video_id) {
    const active = videosRepo.getById(settings.active_video_id);
    if (active) targetVideoUrl = active.url;
  } else {
    const firstActive = videosRepo.listActive()[0];
    if (firstActive) targetVideoUrl = firstActive.url;
  }

  if (!targetVideoUrl) {
    res.status(400).json({ error: 'Belum ada link video aktif. Masukkan URL video atau tambahkan di halaman Videos.' });
    return;
  }

  try {
    const testId = data.testId ?? crypto.randomUUID();
    const result = await queueEngine.runTestSend({
      testId,
      username: targetUsername,
      videoUrl: targetVideoUrl,
      mode,
      friendId,
    });
    res.json({ testId, username: targetUsername, videoUrl: targetVideoUrl, mode, ...result });
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : 'Gagal menjalankan Test Send.' });
  }
});
