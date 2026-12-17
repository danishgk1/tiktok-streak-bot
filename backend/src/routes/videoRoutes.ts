import { Router } from 'express';
import { z } from 'zod';
import { settingsRepo, videosRepo } from '../db/repositories.js';
import { requireAuth } from '../middleware/auth.js';
import { fetchTikTokOEmbed } from '../services/oembedService.js';
import { validateTikTokVideoUrl } from '../utils/validators.js';

export const videoRouter = Router();
videoRouter.use(requireAuth);

videoRouter.get('/', (_req, res) => {
  const settings = settingsRepo.get();
  const items = videosRepo.list();
  res.json({
    items,
    activeVideoId: settings.active_video_id,
    rotationMode: settings.video_rotation_mode,
  });
});

const createVideoSchema = z.object({
  url: z.string().min(1),
  title: z.string().max(160).optional().default(''),
  is_active: z.boolean().optional().default(true),
  set_as_main: z.boolean().optional().default(false),
});

videoRouter.post('/', (req, res) => {
  const parsed = createVideoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Input video tidak valid.' });
    return;
  }

  const check = validateTikTokVideoUrl(parsed.data.url);
  if (!check.valid || !check.normalizedUrl) {
    res.status(400).json({ error: check.error ?? 'Format URL TikTok tidak valid.' });
    return;
  }

  const existing = videosRepo.getByUrl(check.normalizedUrl);
  if (existing) {
    if (parsed.data.set_as_main) {
      settingsRepo.update({ active_video_id: existing.id });
    }
    res.json({ video: existing, existed: true });
    return;
  }

  const created = videosRepo.create({
    url: check.normalizedUrl,
    title: parsed.data.title,
    is_active: parsed.data.is_active,
  });

  const currentSettings = settingsRepo.get();
  if (parsed.data.set_as_main || !currentSettings.active_video_id) {
    settingsRepo.update({ active_video_id: created.id });
  }

  res.status(201).json({ video: created, existed: false });
});

const updateVideoSchema = z.object({
  url: z.string().min(1).optional(),
  title: z.string().max(160).optional(),
  is_active: z.boolean().optional(),
});

videoRouter.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID video tidak valid.' });
    return;
  }

  const parsed = updateVideoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data update video tidak valid.' });
    return;
  }

  let normalizedUrl: string | undefined;
  if (parsed.data.url !== undefined) {
    const check = validateTikTokVideoUrl(parsed.data.url);
    if (!check.valid || !check.normalizedUrl) {
      res.status(400).json({ error: check.error ?? 'Format URL TikTok tidak valid.' });
      return;
    }
    normalizedUrl = check.normalizedUrl;
  }

  const updated = videosRepo.update(id, {
    ...parsed.data,
    url: normalizedUrl,
  });
  if (!updated) {
    res.status(404).json({ error: 'Video tidak ditemukan.' });
    return;
  }
  res.json(updated);
});

videoRouter.post('/:id/set-active', (req, res) => {
  const id = Number(req.params.id);
  const video = videosRepo.getById(id);
  if (!video) {
    res.status(404).json({ error: 'Video tidak ditemukan.' });
    return;
  }
  settingsRepo.update({ active_video_id: video.id });
  res.json({ ok: true, activeVideoId: video.id });
});

videoRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID video tidak valid.' });
    return;
  }
  const deleted = videosRepo.delete(id);
  if (!deleted) {
    res.status(404).json({ error: 'Video tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

videoRouter.get('/oembed', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const check = validateTikTokVideoUrl(rawUrl);
  if (!check.valid || !check.normalizedUrl) {
    res.status(400).json({ error: check.error ?? 'URL tidak valid.' });
    return;
  }
  const data = await fetchTikTokOEmbed(check.normalizedUrl);
  if (!data) {
    res.status(404).json({ error: 'Metadata oEmbed tidak tersedia untuk link ini (mungkin shortlink atau video privat).' });
    return;
  }
  res.json(data);
});
