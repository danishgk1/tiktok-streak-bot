import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  clearAuthCookie,
  loginRateLimiter,
  requireAuth,
  setAuthCookie,
  signAdminToken,
} from '../middleware/auth.js';
import { safeEqual } from '../utils/crypto.js';

export const authRouter = Router();

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

authRouter.post('/login', loginRateLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const validUser = safeEqual(parsed.data.username.trim(), env.ADMIN_USERNAME);
  const validPass = safeEqual(parsed.data.password, env.ADMIN_PASSWORD);

  if (!validUser || !validPass) {
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  const token = signAdminToken(env.ADMIN_USERNAME);
  setAuthCookie(res, token);
  res.json({ ok: true, username: env.ADMIN_USERNAME });
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const admin = (req as typeof req & { admin?: { sub: string } }).admin;
  res.json({ authenticated: true, username: admin?.sub ?? env.ADMIN_USERNAME });
});
