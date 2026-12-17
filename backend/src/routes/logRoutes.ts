import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { SCREENSHOT_DIR } from '../config/env.js';
import { logsRepo } from '../db/repositories.js';
import { requireAuth } from '../middleware/auth.js';
import { schedulerService } from '../services/schedulerService.js';
import { formatWibDateTime } from '../utils/timezone.js';
import { escapeCsvCell } from '../utils/validators.js';

export const logRouter = Router();
logRouter.use(requireAuth);

logRouter.get('/logs', (req, res) => {
  const wib_date = typeof req.query.wib_date === 'string' && req.query.wib_date ? req.query.wib_date : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const trigger_type = typeof req.query.trigger_type === 'string' ? req.query.trigger_type : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 50;
  const offset = req.query.offset ? Number(req.query.offset) : 0;

  const result = logsRepo.list({ wib_date, status, trigger_type, search, limit, offset });
  res.json(result);
});

logRouter.get('/logs/export/csv', (req, res) => {
  const wib_date = typeof req.query.wib_date === 'string' && req.query.wib_date ? req.query.wib_date : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const trigger_type = typeof req.query.trigger_type === 'string' ? req.query.trigger_type : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;

  const { items } = logsRepo.list({ wib_date, status, trigger_type, search, limit: 500, offset: 0 });
  const header = [
    'id',
    'waktu_wib',
    'wib_date',
    'trigger_type',
    'mode',
    'username',
    'video_url',
    'status',
    'attempt',
    'duration_ms',
    'error_message',
    'screenshot_path',
  ];

  const lines = [
    header.join(','),
    ...items.map((l) =>
      [
        l.id,
        formatWibDateTime(l.created_at + 'Z'),
        l.wib_date,
        l.trigger_type,
        l.mode,
        `@${l.username_snapshot}`,
        l.video_url_snapshot,
        l.status,
        l.attempt,
        l.duration_ms,
        l.error_message ?? '',
        l.screenshot_path ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="tiktok-execution-logs.csv"');
  res.send(lines.join('\n'));
});

logRouter.post('/logs/cleanup', (_req, res) => {
  const result = schedulerService.runRetentionCleanup();
  res.json({ ok: true, ...result });
});

// Serve debug screenshot dengan proteksi auth & path traversal guard
logRouter.get('/screenshots/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  if (!/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i.test(safeName)) {
    res.status(400).json({ error: 'Nama file screenshot tidak valid.' });
    return;
  }
  const fullPath = path.join(SCREENSHOT_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File screenshot tidak ditemukan.' });
    return;
  }
  res.sendFile(fullPath);
});
