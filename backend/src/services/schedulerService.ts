import fs from 'node:fs';
import path from 'node:path';
import cron, { type ScheduledTask } from 'node-cron';
import { SCREENSHOT_DIR } from '../config/env.js';
import { logsRepo, settingsRepo } from '../db/repositories.js';
import { WIB_TIMEZONE, formatWibDateTime, getNextDailyWibRun } from '../utils/timezone.js';
import { queueEngine } from './queueEngine.js';

class SchedulerService {
  private dailyTask: ScheduledTask | null = null;
  private retentionTask: ScheduledTask | null = null;

  start(): void {
    this.reloadDailySchedule();
    this.startRetentionCleanupJob();
  }

  reloadDailySchedule(): void {
    if (this.dailyTask) {
      this.dailyTask.stop();
      this.dailyTask = null;
    }

    const settings = settingsRepo.get();
    const expr = cron.validate(settings.cron_expression) ? settings.cron_expression : '0 3 * * *';

    this.dailyTask = cron.schedule(
      expr,
      async () => {
        const current = settingsRepo.get();
        if (!current.auto_run_enabled || current.global_pause) {
          console.log(
            `[Scheduler ${formatWibDateTime()}] Dilewati (auto_run_enabled=${current.auto_run_enabled}, global_pause=${current.global_pause}).`,
          );
          return;
        }
        console.log(`[Scheduler ${formatWibDateTime()}] Memicu batch harian TikTok Streak...`);
        const res = await queueEngine.runBatch({ triggerType: 'SCHEDULED' });
        console.log(`[Scheduler] Hasil trigger: ${res.message}`);
      },
      {
        scheduled: Boolean(settings.auto_run_enabled),
        timezone: WIB_TIMEZONE,
      },
    );

    const nextRun = getNextDailyWibRun(expr);
    console.log(
      `⏰ Scheduler harian WIB aktif (${expr}, auto_run=${Boolean(settings.auto_run_enabled)}). Jadwal berikutnya: ${formatWibDateTime(nextRun)}`,
    );
  }

  private startRetentionCleanupJob(): void {
    if (this.retentionTask) {
      this.retentionTask.stop();
    }
    // Jalankan pembersihan log & screenshot lama setiap hari pukul 04:30 WIB
    this.retentionTask = cron.schedule(
      '30 4 * * *',
      () => {
        this.runRetentionCleanup();
      },
      { scheduled: true, timezone: WIB_TIMEZONE },
    );
  }

  runRetentionCleanup(): { deletedLogs: number; deletedScreenshots: number } {
    const settings = settingsRepo.get();
    const { deletedLogs, screenshotFiles } = logsRepo.deleteOlderThanDays(settings.log_retention_days);
    let deletedScreenshots = 0;

    for (const filename of screenshotFiles) {
      const fullPath = path.join(SCREENSHOT_DIR, path.basename(filename));
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
          deletedScreenshots += 1;
        } catch {
          // Abaikan file yang terkunci
        }
      }
    }

    // Bersihkan juga file screenshot orphan lebih tua dari retention_days
    const cutoffMs = Date.now() - Math.max(1, settings.log_retention_days) * 24 * 60 * 60 * 1000;
    try {
      for (const file of fs.readdirSync(SCREENSHOT_DIR)) {
        const fullPath = path.join(SCREENSHOT_DIR, file);
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && stat.mtimeMs < cutoffMs) {
          fs.unlinkSync(fullPath);
          deletedScreenshots += 1;
        }
      }
    } catch {
      // Abaikan jika folder tidak dapat dibaca
    }

    return { deletedLogs, deletedScreenshots };
  }

  getStatus(): {
    active: boolean;
    cronExpression: string;
    timezone: string;
    nextRunIso: string;
    nextRunWib: string;
  } {
    const settings = settingsRepo.get();
    const nextRun = getNextDailyWibRun(settings.cron_expression);
    return {
      active: Boolean(settings.auto_run_enabled) && !settings.global_pause,
      cronExpression: settings.cron_expression,
      timezone: WIB_TIMEZONE,
      nextRunIso: nextRun.toISOString(),
      nextRunWib: formatWibDateTime(nextRun),
    };
  }

  stop(): void {
    this.dailyTask?.stop();
    this.retentionTask?.stop();
  }
}

export const schedulerService = new SchedulerService();
