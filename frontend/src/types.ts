export type SenderMode = 'MOCK' | 'REAL';
export type VideoRotationMode = 'SINGLE' | 'RANDOM' | 'SEQUENTIAL';
export type PageKey = 'dashboard' | 'friends' | 'videos' | 'test-send' | 'logs' | 'settings';

export interface Friend {
  id: number;
  username: string;
  display_note: string;
  is_active: number;
  override_video_id: number | null;
  sort_order: number;
  last_sent_at: string | null;
  last_sent_wib_date: string | null;
  last_status: 'NEVER' | 'SUCCESS' | 'FAILED' | 'SKIPPED' | 'PAUSED';
  consecutive_failures: number;
  streak_count: number;
  created_at: string;
  updated_at: string;
}

export interface VideoItem {
  id: number;
  url: string;
  title: string;
  is_active: number;
  usage_count: number;
  last_used_at: string | null;
  created_at: string;
}

export interface ExecutionLog {
  id: number;
  job_run_id: number | null;
  friend_id: number | null;
  trigger_type: 'SCHEDULED' | 'MANUAL' | 'TEST';
  mode: SenderMode;
  wib_date: string;
  username_snapshot: string;
  video_url_snapshot: string;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED' | 'PAUSED';
  attempt: number;
  duration_ms: number;
  error_message: string | null;
  screenshot_path: string | null;
  created_at: string;
}

export interface QueueState {
  isRunning: boolean;
  isPaused: boolean;
  stopRequested: boolean;
  currentJobRunId: number | null;
  triggerType: string | null;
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

export interface DashboardOverview {
  wibDate: string;
  serverTimeWib: string;
  mode: SenderMode;
  globalPause: boolean;
  session: {
    status: string;
    rawStatus: string;
    hasSession: boolean;
    label: string;
    lastVerifiedAt: string | null;
    lastError: string | null;
  };
  friends: { total: number; active: number; paused: number; failed: number };
  videos: {
    activeCount: number;
    rotationMode: VideoRotationMode;
    activeVideo: VideoItem | null;
  };
  todayStats: { total: number; success: number; failed: number; skipped: number };
  scheduler: {
    active: boolean;
    cronExpression: string;
    timezone: string;
    nextRunIso: string;
    nextRunWib: string;
  };
  queue: QueueState;
  recentLogs: ExecutionLog[];
}

export interface AppSettingsResponse {
  cron_expression: string;
  timezone: string;
  auto_run_enabled: boolean;
  sender_mode: SenderMode;
  min_delay_sec: number;
  max_delay_sec: number;
  max_retries: number;
  max_batch_size: number;
  video_rotation_mode: VideoRotationMode;
  active_video_id: number | null;
  telegram_bot_token: string;
  telegram_chat_id: string;
  discord_webhook_url: string;
  notify_on_daily_summary: boolean;
  notify_on_session_alert: boolean;
  log_retention_days: number;
  global_pause: boolean;
  scheduler: {
    active: boolean;
    cronExpression: string;
    timezone: string;
    nextRunIso: string;
    nextRunWib: string;
  };
}

export interface StepLog {
  step: string;
  message: string;
  timestamp: string;
}
