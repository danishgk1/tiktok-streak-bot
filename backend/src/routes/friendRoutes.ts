import { Router } from 'express';
import { z } from 'zod';
import { friendsRepo } from '../db/repositories.js';
import { requireAuth } from '../middleware/auth.js';
import { escapeCsvCell, normalizeTikTokUsername, parseBulkUsernames } from '../utils/validators.js';

export const friendRouter = Router();
friendRouter.use(requireAuth);

friendRouter.get('/', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const items = friendsRepo.list({ search, status });
  res.json({ items, stats: friendsRepo.countStats() });
});

const createFriendSchema = z.object({
  username: z.string().min(1),
  display_note: z.string().max(120).optional().default(''),
  is_active: z.boolean().optional().default(true),
  override_video_id: z.number().int().positive().nullable().optional().default(null),
  sort_order: z.number().int().min(0).max(9999).optional().default(0),
});

friendRouter.post('/', (req, res) => {
  const parsed = createFriendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Input teman tidak valid.', details: parsed.error.flatten() });
    return;
  }

  const normalized = normalizeTikTokUsername(parsed.data.username);
  if (!normalized) {
    res.status(400).json({ error: 'Format username TikTok tidak valid (hanya huruf, angka, titik, underscore; 2-24 karakter).' });
    return;
  }

  if (friendsRepo.getByUsername(normalized)) {
    res.status(409).json({ error: `Username @${normalized} sudah ada di daftar teman.` });
    return;
  }

  const created = friendsRepo.create({
    username: normalized,
    display_note: parsed.data.display_note,
    is_active: parsed.data.is_active,
    override_video_id: parsed.data.override_video_id,
    sort_order: parsed.data.sort_order,
  });
  res.status(201).json(created);
});

const updateFriendSchema = z.object({
  username: z.string().min(1).optional(),
  display_note: z.string().max(120).optional(),
  is_active: z.boolean().optional(),
  override_video_id: z.number().int().positive().nullable().optional(),
  sort_order: z.number().int().min(0).max(9999).optional(),
});

friendRouter.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID teman tidak valid.' });
    return;
  }

  const parsed = updateFriendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data update tidak valid.' });
    return;
  }

  let normalizedUsername: string | undefined;
  if (parsed.data.username !== undefined) {
    const norm = normalizeTikTokUsername(parsed.data.username);
    if (!norm) {
      res.status(400).json({ error: 'Format username TikTok tidak valid.' });
      return;
    }
    const duplicate = friendsRepo.getByUsername(norm);
    if (duplicate && duplicate.id !== id) {
      res.status(409).json({ error: `Username @${norm} sudah digunakan teman lain.` });
      return;
    }
    normalizedUsername = norm;
  }

  const updated = friendsRepo.update(id, {
    ...parsed.data,
    username: normalizedUsername,
  });
  if (!updated) {
    res.status(404).json({ error: 'Teman tidak ditemukan.' });
    return;
  }
  res.json(updated);
});

friendRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID teman tidak valid.' });
    return;
  }
  const deleted = friendsRepo.delete(id);
  if (!deleted) {
    res.status(404).json({ error: 'Teman tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

const bulkImportSchema = z.object({
  text: z.string().min(1, 'Teks daftar username tidak boleh kosong'),
});

friendRouter.post('/bulk-import', (req, res) => {
  const parsed = bulkImportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input bulk import tidak valid.' });
    return;
  }

  const rows = parseBulkUsernames(parsed.data.text);
  const added: string[] = [];
  const duplicates: string[] = [];
  const invalid: string[] = [];

  for (const row of rows) {
    if (!row.username) {
      invalid.push(row.raw);
      continue;
    }
    if (friendsRepo.getByUsername(row.username)) {
      duplicates.push(`@${row.username}`);
      continue;
    }
    friendsRepo.create({
      username: row.username,
      display_note: row.note,
      is_active: true,
    });
    added.push(`@${row.username}`);
  }

  res.json({
    ok: true,
    addedCount: added.length,
    duplicateCount: duplicates.length,
    invalidCount: invalid.length,
    added,
    duplicates,
    invalid,
  });
});

friendRouter.get('/export/csv', (_req, res) => {
  const items = friendsRepo.list();
  const header = ['username', 'display_note', 'is_active', 'sort_order', 'streak_count', 'last_status', 'last_sent_at'];
  const lines = [
    header.join(','),
    ...items.map((f) =>
      [
        `@${f.username}`,
        f.display_note,
        f.is_active ? 'true' : 'false',
        f.sort_order,
        f.streak_count,
        f.last_status,
        f.last_sent_at ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="tiktok-friends.csv"');
  res.send(lines.join('\n'));
});
