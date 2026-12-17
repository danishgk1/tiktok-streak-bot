import { Router } from 'express';
import { z } from 'zod';
import { sessionRepo, settingsRepo } from '../db/repositories.js';
import { requireAuth } from '../middleware/auth.js';
import { queueEngine } from '../services/queueEngine.js';
import { encryptString } from '../utils/crypto.js';
import { sseHub } from '../utils/sse.js';
import { normalizePlaywrightStorageState } from '../utils/validators.js';

export const sessionRouter = Router();
sessionRouter.use(requireAuth);

sessionRouter.get('/', (_req, res) => {
  const settings = settingsRepo.get();
  const sess = sessionRepo.get();
  res.json({
    label: sess.label,
    hasSession: Boolean(sess.encrypted_storage_state),
    status: settings.sender_mode === 'MOCK' ? 'MOCK_MODE' : sess.status,
    rawStatus: sess.status,
    lastVerifiedAt: sess.last_verified_at,
    lastError: sess.last_error,
    updatedAt: sess.updated_at,
  });
});

const uploadSessionSchema = z.object({
  label: z.string().trim().min(1).max(80).default('Primary TikTok Account'),
  rawJson: z.string().min(2, 'JSON cookies / storageState wajib diisi'),
});

sessionRouter.post('/', (req, res) => {
  const parsed = uploadSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid.' });
    return;
  }

  try {
    const normalized = normalizePlaywrightStorageState(parsed.data.rawJson);
    const encrypted = encryptString(JSON.stringify(normalized));
    const saved = sessionRepo.saveEncrypted(parsed.data.label, encrypted);

    sseHub.broadcast('session_status', {
      status: saved.status,
      hasSession: true,
    });

    res.json({
      ok: true,
      cookieCount: normalized.cookies.length,
      session: {
        label: saved.label,
        hasSession: true,
        status: saved.status,
        updatedAt: saved.updated_at,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memproses JSON cookies.' });
  }
});

sessionRouter.post('/verify', async (_req, res) => {
  try {
    const result = await queueEngine.verifyCurrentSession();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memverifikasi session.' });
  }
});

sessionRouter.delete('/', (_req, res) => {
  const cleared = sessionRepo.clear();
  sseHub.broadcast('session_status', { status: cleared.status, hasSession: false });
  res.json({ ok: true, status: cleared.status });
});
