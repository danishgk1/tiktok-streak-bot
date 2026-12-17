import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { initDatabase } from './db/database.js';
import { authRouter } from './routes/authRoutes.js';
import { dashboardRouter } from './routes/dashboardRoutes.js';
import { friendRouter } from './routes/friendRoutes.js';
import { logRouter } from './routes/logRoutes.js';
import { queueRouter } from './routes/queueRoutes.js';
import { sessionRouter } from './routes/sessionRoutes.js';
import { settingsRouter } from './routes/settingsRoutes.js';
import { videoRouter } from './routes/videoRoutes.js';
import { queueEngine } from './services/queueEngine.js';
import { schedulerService } from './services/schedulerService.js';
import { formatWibDateTime } from './utils/timezone.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initDatabase();

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(
  cors({
    origin: env.NODE_ENV === 'development' ? ['http://localhost:5173', 'http://127.0.0.1:5173'] : true,
    credentials: true,
  }),
);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));

// API Routes
app.use('/api/auth', authRouter);
app.use('/api', dashboardRouter);
app.use('/api/session', sessionRouter);
app.use('/api/friends', friendRouter);
app.use('/api/videos', videoRouter);
app.use('/api', queueRouter);
app.use('/api', logRouter);
app.use('/api/settings', settingsRouter);

// Serve compiled React frontend in production
const frontendDistPath = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

// 404 & Error handler untuk API
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Express Error]', err);
  res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
});

schedulerService.start();

const server = app.listen(env.PORT, () => {
  console.log(`🚀 TikTok Streak Automation berjalan di http://localhost:${env.PORT} (${formatWibDateTime()})`);
});

// Graceful shutdown agar tidak meninggalkan proses Chromium zombie
let shuttingDown = false;
async function gracefulShutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n🛑 Menerima sinyal ${signal}. Menutup scheduler, browser Playwright, dan HTTP server...`);
  schedulerService.stop();
  await queueEngine.shutdown();
  server.close(() => {
    console.log('✅ Server berhenti dengan bersih.');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
