import fs from 'node:fs';
import Database from 'better-sqlite3';
import { DATA_DIR, DB_PATH, SCREENSHOT_DIR, env } from '../config/env.js';

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      cron_expression TEXT NOT NULL DEFAULT '0 3 * * *',
      timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
      auto_run_enabled INTEGER NOT NULL DEFAULT 1,
      sender_mode TEXT NOT NULL DEFAULT 'MOCK' CHECK (sender_mode IN ('MOCK', 'REAL')),
      min_delay_sec INTEGER NOT NULL DEFAULT 20,
      max_delay_sec INTEGER NOT NULL DEFAULT 60,
      max_retries INTEGER NOT NULL DEFAULT 2,
      max_batch_size INTEGER NOT NULL DEFAULT 50,
      video_rotation_mode TEXT NOT NULL DEFAULT 'SINGLE' CHECK (video_rotation_mode IN ('SINGLE', 'RANDOM', 'SEQUENTIAL')),
      active_video_id INTEGER NULL,
      last_sequential_video_index INTEGER NOT NULL DEFAULT -1,
      telegram_bot_token TEXT NOT NULL DEFAULT '',
      telegram_chat_id TEXT NOT NULL DEFAULT '',
      discord_webhook_url TEXT NOT NULL DEFAULT '',
      notify_on_daily_summary INTEGER NOT NULL DEFAULT 1,
      notify_on_session_alert INTEGER NOT NULL DEFAULT 1,
      log_retention_days INTEGER NOT NULL DEFAULT 30,
      global_pause INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tiktok_sessions (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      label TEXT NOT NULL DEFAULT 'Primary TikTok Account',
      encrypted_storage_state TEXT NULL,
      status TEXT NOT NULL DEFAULT 'DISCONNECTED'
        CHECK (status IN ('CONNECTED', 'EXPIRING', 'EXPIRED', 'NEEDS_ACTION', 'DISCONNECTED')),
      last_verified_at TEXT NULL,
      last_error TEXT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      usage_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS friends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_note TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      override_video_id INTEGER NULL REFERENCES videos(id) ON DELETE SET NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      last_sent_at TEXT NULL,
      last_sent_wib_date TEXT NULL,
      last_status TEXT NOT NULL DEFAULT 'NEVER'
        CHECK (last_status IN ('NEVER', 'SUCCESS', 'FAILED', 'SKIPPED', 'PAUSED')),
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      streak_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS job_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_type TEXT NOT NULL CHECK (trigger_type IN ('SCHEDULED', 'MANUAL', 'TEST')),
      mode TEXT NOT NULL CHECK (mode IN ('MOCK', 'REAL')),
      status TEXT NOT NULL CHECK (status IN ('RUNNING', 'COMPLETED', 'PAUSED', 'STOPPED', 'FAILED')),
      wib_date TEXT NOT NULL,
      total_targets INTEGER NOT NULL DEFAULT 0,
      success_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT NULL,
      summary_note TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS execution_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_run_id INTEGER NULL REFERENCES job_runs(id) ON DELETE SET NULL,
      friend_id INTEGER NULL REFERENCES friends(id) ON DELETE SET NULL,
      trigger_type TEXT NOT NULL CHECK (trigger_type IN ('SCHEDULED', 'MANUAL', 'TEST')),
      mode TEXT NOT NULL CHECK (mode IN ('MOCK', 'REAL')),
      wib_date TEXT NOT NULL,
      username_snapshot TEXT NOT NULL,
      video_url_snapshot TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED', 'SKIPPED', 'PAUSED')),
      attempt INTEGER NOT NULL DEFAULT 1,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NULL,
      screenshot_path TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_friends_active_sort ON friends(is_active, sort_order, id);
    CREATE INDEX IF NOT EXISTS idx_friends_last_status ON friends(last_status);
    CREATE INDEX IF NOT EXISTS idx_videos_active ON videos(is_active);
    CREATE INDEX IF NOT EXISTS idx_job_runs_started ON job_runs(started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_logs_created ON execution_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_logs_wib_date ON execution_logs(wib_date);
    CREATE INDEX IF NOT EXISTS idx_logs_status ON execution_logs(status);
    CREATE INDEX IF NOT EXISTS idx_logs_username ON execution_logs(username_snapshot);
  `);

  // Seed default singleton settings row
  db.prepare(`
    INSERT OR IGNORE INTO app_settings (
      id, cron_expression, timezone, auto_run_enabled, sender_mode,
      telegram_bot_token, telegram_chat_id, discord_webhook_url
    ) VALUES (1, '0 3 * * *', 'Asia/Jakarta', 1, ?, ?, ?, ?)
  `).run(
    env.DEFAULT_SENDER_MODE,
    env.TELEGRAM_BOT_TOKEN,
    env.TELEGRAM_CHAT_ID,
    env.DISCORD_WEBHOOK_URL,
  );

  // Seed default singleton tiktok_sessions row
  db.prepare(`
    INSERT OR IGNORE INTO tiktok_sessions (id, label, status)
    VALUES (1, 'Primary TikTok Account', 'DISCONNECTED')
  `).run();
}

export function checkDatabaseHealth(): boolean {
  try {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}
