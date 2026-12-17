import { Router } from 'express';
import { checkDatabaseHealth } from '../db/database.js';
import { friendsRepo, jobRunsRepo, logsRepo, sessionRepo, settingsRepo, videosRepo } from '../db/repositories.js';
import { requireAuth } from '../middleware/auth.js';
import { queueEngine } from '../services/queueEngine.js';
import { schedulerService } from '../services/schedulerService.js';
import { formatWibDateTime, getWibDateString } from '../utils/timezone.js';

export const dashboardRouter = Router();

// Endpoint /api/health terbuka untuk uptime monitoring (Docker HEALTHCHECK / Uptime Kuma)
dashboardRouter.get('/health', (_req, res) => {
  const dbOk = checkDatabaseHealth();
  const sched = schedulerService.getStatus();
  const queue = queueEngine.getState();

  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'ok' : 'degraded',
    database: dbOk ? 'connected' : 'error',
    serverTimeWib: formatWibDateTime(),
    scheduler: sched,
    queueRunning: queue.isRunning,
  });
});

dashboardRouter.get('/dashboard/overview', requireAuth, (_req, res) => {
  const settings = settingsRepo.get();
  const session = sessionRepo.get();
  const wibDate = getWibDateString();
  const friendStats = friendsRepo.countStats();
  const todayStats = logsRepo.getTodayStats(wibDate);
  const recentLogs = logsRepo.list({ limit: 10 }).items;
  const recentRuns = jobRunsRepo.listRecent(5);
  const activeVideo = settings.active_video_id ? videosRepo.getById(settings.active_video_id) ?? null : null;
  const activeVideosCount = videosRepo.listActive().length;

  const effectiveSessionStatus = settings.sender_mode === 'MOCK' ? 'MOCK_MODE' : session.status;

  res.json({
    wibDate,
    serverTimeWib: formatWibDateTime(),
    mode: settings.sender_mode,
    globalPause: Boolean(settings.global_pause),
    session: {
      status: effectiveSessionStatus,
      rawStatus: session.status,
      hasSession: Boolean(session.encrypted_storage_state),
      label: session.label,
      lastVerifiedAt: session.last_verified_at,
      lastError: session.last_error,
    },
    friends: friendStats,
    videos: {
      activeCount: activeVideosCount,
      rotationMode: settings.video_rotation_mode,
      activeVideo,
    },
    todayStats,
    scheduler: schedulerService.getStatus(),
    queue: queueEngine.getState(),
    recentLogs,
    recentRuns,
  });
});
