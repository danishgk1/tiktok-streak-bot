import { MockSenderAdapter } from '../automation/MockSenderAdapter.js';
import { PlaywrightSenderAdapter } from '../automation/PlaywrightSenderAdapter.js';
import type { SenderAdapter, StepEvent } from '../automation/SenderAdapter.js';
import {
  friendsRepo,
  jobRunsRepo,
  logsRepo,
  sessionRepo,
  settingsRepo,
  videosRepo,
  type AppSettings,
  type FriendRow,
  type SenderMode,
  type TriggerType,
  type VideoRow,
} from '../db/repositories.js';
import { decryptString } from '../utils/crypto.js';
import { sseHub } from '../utils/sse.js';
import { getWibDateString } from '../utils/timezone.js';
import { notificationService } from './notificationService.js';

export interface QueueStateSnapshot {
  isRunning: boolean;
  isPaused: boolean;
  stopRequested: boolean;
  currentJobRunId: number | null;
  triggerType: TriggerType | null;
  mode: SenderMode | null;
  currentUsername: string | null;
  processedCount: number;
  totalTargets: number;
  successCount: number;
  failedCount: number;
  skippedCount: number;
  nextDelaySec: number | null;
  startedAt: string | null;
}

function randomInt(min: number, max: number): number {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  return Math.floor(Math.random() * (high - low + 1)) + low;
}

class QueueEngine {
  private mockAdapter = new MockSenderAdapter();
  private playwrightAdapter = new PlaywrightSenderAdapter();

  private state: QueueStateSnapshot = {
    isRunning: false,
    isPaused: false,
    stopRequested: false,
    currentJobRunId: null,
    triggerType: null,
    mode: null,
    currentUsername: null,
    processedCount: 0,
    totalTargets: 0,
    successCount: 0,
    failedCount: 0,
    skippedCount: 0,
    nextDelaySec: null,
    startedAt: null,
  };

  getAdapter(mode: SenderMode): SenderAdapter {
    return mode === 'REAL' ? this.playwrightAdapter : this.mockAdapter;
  }

  getState(): QueueStateSnapshot {
    return { ...this.state };
  }

  private emitQueueStatus(): void {
    sseHub.broadcast('queue_status', this.getState() as unknown as Record<string, unknown>);
  }

  private getDecryptedStorageState(): string | null {
    const sess = sessionRepo.get();
    if (!sess.encrypted_storage_state) return null;
    try {
      return decryptString(sess.encrypted_storage_state);
    } catch {
      return null;
    }
  }

  private selectVideoForFriend(friend: FriendRow, settings: AppSettings): VideoRow | null {
    // 1. Override video khusus per teman
    if (friend.override_video_id) {
      const override = videosRepo.getById(friend.override_video_id);
      if (override && override.is_active) return override;
    }

    // 2. Single Active Video
    if (settings.video_rotation_mode === 'SINGLE') {
      if (settings.active_video_id) {
        const active = videosRepo.getById(settings.active_video_id);
        if (active) return active;
      }
      const activeList = videosRepo.listActive();
      return activeList[0] ?? null;
    }

    const activePool = videosRepo.listActive();
    if (activePool.length === 0) return null;

    // 3. Random Rotation
    if (settings.video_rotation_mode === 'RANDOM') {
      const idx = randomInt(0, activePool.length - 1);
      return activePool[idx];
    }

    // 4. Sequential Rotation
    const nextIdx = (settings.last_sequential_video_index + 1) % activePool.length;
    settingsRepo.update({ last_sequential_video_index: nextIdx });
    return activePool[nextIdx];
  }

  private async interruptibleWait(seconds: number): Promise<void> {
    let remaining = Math.max(0, seconds);
    while (remaining > 0 && !this.state.stopRequested) {
      this.state.nextDelaySec = remaining;
      this.emitQueueStatus();
      await new Promise((r) => setTimeout(r, 1000));
      while (this.state.isPaused && !this.state.stopRequested) {
        await new Promise((r) => setTimeout(r, 500));
      }
      remaining -= 1;
    }
    this.state.nextDelaySec = null;
    this.emitQueueStatus();
  }

  pause(): boolean {
    if (!this.state.isRunning) return false;
    this.state.isPaused = true;
    this.emitQueueStatus();
    return true;
  }

  resume(): boolean {
    if (!this.state.isRunning || !this.state.isPaused) return false;
    this.state.isPaused = false;
    this.emitQueueStatus();
    return true;
  }

  stop(): boolean {
    if (!this.state.isRunning) return false;
    this.state.stopRequested = true;
    this.state.isPaused = false;
    this.emitQueueStatus();
    return true;
  }

  async verifyCurrentSession(): Promise<{
    valid: boolean;
    status: string;
    message: string;
    screenshotPath?: string | null;
  }> {
    const settings = settingsRepo.get();
    const adapter = this.getAdapter(settings.sender_mode);
    const storageState = this.getDecryptedStorageState();

    if (settings.sender_mode === 'MOCK') {
      const mockRes = await adapter.verifySession();
      return mockRes;
    }

    const res = await adapter.verifySession(storageState);
    const updated = sessionRepo.updateStatus(res.status, res.valid ? null : res.message, true);
    sseHub.broadcast('session_status', {
      status: updated.status,
      last_verified_at: updated.last_verified_at,
      last_error: updated.last_error,
    });

    if (!res.valid && (res.status === 'EXPIRED' || res.status === 'NEEDS_ACTION')) {
      await notificationService.sendSessionAlert(res.status, res.message);
    }

    return res;
  }

  async runBatch(options: { triggerType: 'SCHEDULED' | 'MANUAL'; forceIgnoreIdempotency?: boolean }): Promise<{
    started: boolean;
    message: string;
    jobRunId?: number;
  }> {
    const settings = settingsRepo.get();

    if (settings.global_pause && options.triggerType === 'SCHEDULED') {
      return { started: false, message: 'Global Pause / Maintenance aktif — jadwal otomatis dilewati.' };
    }

    if (this.state.isRunning) {
      return { started: false, message: 'Antrean batch lain sedang berjalan (execution lock aktif).' };
    }

    const targets = friendsRepo.listActiveOrdered(settings.max_batch_size);
    if (targets.length === 0) {
      return { started: false, message: 'Tidak ada daftar teman aktif untuk dikirim.' };
    }

    const activeVideos = videosRepo.listActive();
    if (activeVideos.length === 0 && !settings.active_video_id) {
      return { started: false, message: 'Belum ada link video TikTok aktif di Video Library.' };
    }

    const wibDate = getWibDateString();
    const jobRun = jobRunsRepo.create({
      trigger_type: options.triggerType,
      mode: settings.sender_mode,
      wib_date: wibDate,
      total_targets: targets.length,
    });

    this.state = {
      isRunning: true,
      isPaused: false,
      stopRequested: false,
      currentJobRunId: jobRun.id,
      triggerType: options.triggerType,
      mode: settings.sender_mode,
      currentUsername: null,
      processedCount: 0,
      totalTargets: targets.length,
      successCount: 0,
      failedCount: 0,
      skippedCount: 0,
      nextDelaySec: null,
      startedAt: new Date().toISOString(),
    };

    sseHub.broadcast('batch_started', this.getState() as unknown as Record<string, unknown>);

    // Jalankan asynchronous di background agar HTTP response tidak timeout
    void this.executeBatchLoop(jobRun.id, targets, options.triggerType, Boolean(options.forceIgnoreIdempotency));

    return {
      started: true,
      message: `Batch dimulai untuk ${targets.length} teman aktif (Mode: ${settings.sender_mode}).`,
      jobRunId: jobRun.id,
    };
  }

  private async executeBatchLoop(
    jobRunId: number,
    targets: FriendRow[],
    triggerType: 'SCHEDULED' | 'MANUAL',
    forceIgnoreIdempotency: boolean,
  ): Promise<void> {
    const startedMs = Date.now();
    const wibDate = getWibDateString();
    let finalStatus: 'COMPLETED' | 'PAUSED' | 'STOPPED' | 'FAILED' = 'COMPLETED';
    let summaryNote = '';

    try {
      const settings = settingsRepo.get();
      const adapter = this.getAdapter(settings.sender_mode);
      const storageState = settings.sender_mode === 'REAL' ? this.getDecryptedStorageState() : null;

      for (let i = 0; i < targets.length; i += 1) {
        while (this.state.isPaused && !this.state.stopRequested) {
          await new Promise((r) => setTimeout(r, 500));
        }
        if (this.state.stopRequested) {
          finalStatus = 'STOPPED';
          summaryNote = 'Antrean dihentikan manual oleh admin.';
          break;
        }

        const friend = targets[i];
        this.state.currentUsername = friend.username;
        this.emitQueueStatus();

        // Idempotency Guard per tanggal WIB
        if (!forceIgnoreIdempotency && logsRepo.hasSuccessfulSendOnDate(friend.username, wibDate)) {
          this.state.skippedCount += 1;
          this.state.processedCount += 1;
          logsRepo.create({
            job_run_id: jobRunId,
            friend_id: friend.id,
            trigger_type: triggerType,
            mode: settings.sender_mode,
            wib_date: wibDate,
            username_snapshot: friend.username,
            video_url_snapshot: '-',
            status: 'SKIPPED',
            attempt: 0,
            duration_ms: 0,
            error_message: `Sudah terkirim sukses hari ini (${wibDate} WIB) — Idempotency Guard.`,
          });
          sseHub.broadcast('batch_progress', this.getState() as unknown as Record<string, unknown>);
          continue;
        }

        const latestSettings = settingsRepo.get();
        const video = this.selectVideoForFriend(friend, latestSettings);
        if (!video) {
          this.state.failedCount += 1;
          this.state.processedCount += 1;
          friendsRepo.recordFailure(friend.id, 'FAILED');
          logsRepo.create({
            job_run_id: jobRunId,
            friend_id: friend.id,
            trigger_type: triggerType,
            mode: latestSettings.sender_mode,
            wib_date: wibDate,
            username_snapshot: friend.username,
            video_url_snapshot: '-',
            status: 'FAILED',
            attempt: 1,
            duration_ms: 0,
            error_message: 'Tidak ada link video aktif yang tersedia.',
          });
          continue;
        }

        const maxAttempts = Math.max(1, latestSettings.max_retries + 1);
        let succeeded = false;
        let sessionHalted = false;

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          if (this.state.stopRequested) break;

          const res = await adapter.sendVideo({
            username: friend.username,
            videoUrl: video.url,
            storageStateJson: storageState,
          });

          if (res.success) {
            succeeded = true;
            this.state.successCount += 1;
            friendsRepo.recordSuccess(friend.id, wibDate);
            videosRepo.incrementUsage(video.id);
            logsRepo.create({
              job_run_id: jobRunId,
              friend_id: friend.id,
              trigger_type: triggerType,
              mode: latestSettings.sender_mode,
              wib_date: wibDate,
              username_snapshot: friend.username,
              video_url_snapshot: video.url,
              status: 'SUCCESS',
              attempt,
              duration_ms: res.durationMs,
              screenshot_path: res.screenshotPath ?? null,
            });
            break;
          }

          // Jika session expired atau CAPTCHA: auto-pause batch, simpan screenshot, update status, kirim alert
          if (res.sessionIssue) {
            sessionHalted = true;
            finalStatus = 'PAUSED';
            summaryNote = res.errorMessage ?? `Batch dijeda karena status session ${res.sessionIssue}.`;
            friendsRepo.recordFailure(friend.id, 'PAUSED');
            logsRepo.create({
              job_run_id: jobRunId,
              friend_id: friend.id,
              trigger_type: triggerType,
              mode: latestSettings.sender_mode,
              wib_date: wibDate,
              username_snapshot: friend.username,
              video_url_snapshot: video.url,
              status: 'PAUSED',
              attempt,
              duration_ms: res.durationMs,
              error_message: res.errorMessage ?? 'Session memerlukan tindakan manual.',
              screenshot_path: res.screenshotPath ?? null,
            });
            const updatedSess = sessionRepo.updateStatus(res.sessionIssue, res.errorMessage ?? null, false);
            sseHub.broadcast('session_status', {
              status: updatedSess.status,
              last_error: updatedSess.last_error,
            });
            await notificationService.sendSessionAlert(res.sessionIssue, summaryNote);
            break;
          }

          // Kegagalan biasa: retry dengan exponential backoff jika masih ada jatah attempt
          if (attempt < maxAttempts) {
            const backoffMs = Math.min(15000, 2000 * Math.pow(2, attempt - 1));
            await new Promise((r) => setTimeout(r, backoffMs));
          } else {
            this.state.failedCount += 1;
            friendsRepo.recordFailure(friend.id, 'FAILED');
            logsRepo.create({
              job_run_id: jobRunId,
              friend_id: friend.id,
              trigger_type: triggerType,
              mode: latestSettings.sender_mode,
              wib_date: wibDate,
              username_snapshot: friend.username,
              video_url_snapshot: video.url,
              status: 'FAILED',
              attempt,
              duration_ms: res.durationMs,
              error_message: res.errorMessage ?? 'Gagal mengirim pesan video.',
              screenshot_path: res.screenshotPath ?? null,
            });
          }
        }

        this.state.processedCount += 1;
        sseHub.broadcast('batch_progress', this.getState() as unknown as Record<string, unknown>);

        if (sessionHalted) {
          break;
        }

        // Human-like random delay sebelum target berikutnya
        if (i < targets.length - 1 && !this.state.stopRequested && succeeded !== undefined) {
          const delaySec = randomInt(latestSettings.min_delay_sec, latestSettings.max_delay_sec);
          await this.interruptibleWait(delaySec);
        }
      }
    } catch (err) {
      finalStatus = 'FAILED';
      summaryNote = err instanceof Error ? err.message : String(err);
    } finally {
      const durationSec = Math.round((Date.now() - startedMs) / 1000);
      const finishedRun = jobRunsRepo.finish(jobRunId, {
        status: finalStatus,
        success_count: this.state.successCount,
        failed_count: this.state.failedCount,
        skipped_count: this.state.skippedCount,
        summary_note: summaryNote,
      });

      const snapshot = {
        ...this.state,
        isRunning: false,
        isPaused: false,
        stopRequested: false,
        currentUsername: null,
        nextDelaySec: null,
      };
      this.state = snapshot;

      sseHub.broadcast('batch_finished', {
        jobRun: finishedRun,
        queue: this.getState(),
      });

      await notificationService.sendBatchSummary({
        triggerType,
        mode: finishedRun.mode,
        status: finishedRun.status,
        total: finishedRun.total_targets,
        success: finishedRun.success_count,
        failed: finishedRun.failed_count,
        skipped: finishedRun.skipped_count,
        durationSec,
        note: summaryNote,
      });
    }
  }

  async runTestSend(params: {
    testId: string;
    username: string;
    videoUrl: string;
    mode: SenderMode;
    friendId?: number | null;
  }): Promise<{
    success: boolean;
    durationMs: number;
    errorMessage?: string;
    screenshotPath?: string | null;
    steps: StepEvent[];
    logId: number;
  }> {
    if (this.state.isRunning && params.mode === 'REAL') {
      throw new Error('Tidak dapat menjalankan Real Test Send saat batch utama sedang berjalan.');
    }

    const steps: StepEvent[] = [];
    const adapter = this.getAdapter(params.mode);
    const storageState = params.mode === 'REAL' ? this.getDecryptedStorageState() : null;
    const wibDate = getWibDateString();

    const onStep = (event: StepEvent) => {
      steps.push(event);
      sseHub.broadcast('test_send_step', {
        testId: params.testId,
        ...event,
      });
    };

    const res = await adapter.sendVideo({
      username: params.username,
      videoUrl: params.videoUrl,
      storageStateJson: storageState,
      captureScreenshotOnSuccess: params.mode === 'REAL',
      onStep,
    });

    if (res.sessionIssue && params.mode === 'REAL') {
      const updatedSess = sessionRepo.updateStatus(res.sessionIssue, res.errorMessage ?? null, false);
      sseHub.broadcast('session_status', {
        status: updatedSess.status,
        last_error: updatedSess.last_error,
      });
      await notificationService.sendSessionAlert(res.sessionIssue, res.errorMessage ?? 'Session issue saat Test Send');
    }

    const logRow = logsRepo.create({
      job_run_id: null,
      friend_id: params.friendId ?? null,
      trigger_type: 'TEST',
      mode: params.mode,
      wib_date: wibDate,
      username_snapshot: params.username,
      video_url_snapshot: params.videoUrl,
      status: res.success ? 'SUCCESS' : res.sessionIssue ? 'PAUSED' : 'FAILED',
      attempt: 1,
      duration_ms: res.durationMs,
      error_message: res.errorMessage ?? null,
      screenshot_path: res.screenshotPath ?? null,
    });

    sseHub.broadcast('test_send_finished', {
      testId: params.testId,
      success: res.success,
      durationMs: res.durationMs,
      errorMessage: res.errorMessage ?? null,
      screenshotPath: res.screenshotPath ?? null,
      logId: logRow.id,
    });

    return {
      success: res.success,
      durationMs: res.durationMs,
      errorMessage: res.errorMessage,
      screenshotPath: res.screenshotPath,
      steps,
      logId: logRow.id,
    };
  }

  async shutdown(): Promise<void> {
    this.state.stopRequested = true;
    await Promise.all([this.mockAdapter.cleanup(), this.playwrightAdapter.cleanup()]);
  }
}

export const queueEngine = new QueueEngine();
