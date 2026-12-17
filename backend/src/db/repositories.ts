import { db } from './database.js';

export type SenderMode = 'MOCK' | 'REAL';
export type VideoRotationMode = 'SINGLE' | 'RANDOM' | 'SEQUENTIAL';
export type SessionStatus = 'CONNECTED' | 'EXPIRING' | 'EXPIRED' | 'NEEDS_ACTION' | 'DISCONNECTED';
export type TriggerType = 'SCHEDULED' | 'MANUAL' | 'TEST';
export type ExecutionStatus = 'SUCCESS' | 'FAILED' | 'SKIPPED' | 'PAUSED';
export type JobRunStatus = 'RUNNING' | 'COMPLETED' | 'PAUSED' | 'STOPPED' | 'FAILED';

export interface AppSettings {
  id: number;
  cron_expression: string;
  timezone: string;
  auto_run_enabled: number;
  sender_mode: SenderMode;
  min_delay_sec: number;
  max_delay_sec: number;
  max_retries: number;
  max_batch_size: number;
  video_rotation_mode: VideoRotationMode;
  active_video_id: number | null;
  last_sequential_video_index: number;
  telegram_bot_token: string;
  telegram_chat_id: string;
  discord_webhook_url: string;
  notify_on_daily_summary: number;
  notify_on_session_alert: number;
  log_retention_days: number;
  global_pause: number;
  updated_at: string;
}

export interface TikTokSessionRow {
  id: number;
  label: string;
  encrypted_storage_state: string | null;
  status: SessionStatus;
  last_verified_at: string | null;
  last_error: string | null;
  updated_at: string;
}

export interface VideoRow {
  id: number;
  url: string;
  title: string;
  is_active: number;
  usage_count: number;
  last_used_at: string | null;
  created_at: string;
}

export interface FriendRow {
  id: number;
  username: string;
  display_note: string;
  is_active: number;
  override_video_id: number | null;
  sort_order: number;
  last_sent_at: string | null;
  last_sent_wib_date: string | null;
  last_status: 'NEVER' | ExecutionStatus;
  consecutive_failures: number;
  streak_count: number;
  created_at: string;
  updated_at: string;
}

export interface JobRunRow {
  id: number;
  trigger_type: TriggerType;
  mode: SenderMode;
  status: JobRunStatus;
  wib_date: string;
  total_targets: number;
  success_count: number;
  failed_count: number;
  skipped_count: number;
  started_at: string;
  finished_at: string | null;
  summary_note: string;
}

export interface ExecutionLogRow {
  id: number;
  job_run_id: number | null;
  friend_id: number | null;
  trigger_type: TriggerType;
  mode: SenderMode;
  wib_date: string;
  username_snapshot: string;
  video_url_snapshot: string;
  status: ExecutionStatus;
  attempt: number;
  duration_ms: number;
  error_message: string | null;
  screenshot_path: string | null;
  created_at: string;
}

// --- Settings Repository ---
export const settingsRepo = {
  get(): AppSettings {
    return db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as AppSettings;
  },

  update(patch: Partial<Omit<AppSettings, 'id' | 'updated_at'>>): AppSettings {
    const allowedKeys = [
      'cron_expression',
      'timezone',
      'auto_run_enabled',
      'sender_mode',
      'min_delay_sec',
      'max_delay_sec',
      'max_retries',
      'max_batch_size',
      'video_rotation_mode',
      'active_video_id',
      'last_sequential_video_index',
      'telegram_bot_token',
      'telegram_chat_id',
      'discord_webhook_url',
      'notify_on_daily_summary',
      'notify_on_session_alert',
      'log_retention_days',
      'global_pause',
    ] as const;

    const entries = Object.entries(patch).filter(
      ([k, v]) => (allowedKeys as readonly string[]).includes(k) && v !== undefined,
    );

    if (entries.length > 0) {
      const setClause = entries.map(([k]) => `${k} = ?`).join(', ');
      const values = entries.map(([, v]) => v);
      db.prepare(`UPDATE app_settings SET ${setClause}, updated_at = datetime('now') WHERE id = 1`).run(...values);
    }
    return this.get();
  },
};

// --- Session Repository ---
export const sessionRepo = {
  get(): TikTokSessionRow {
    return db.prepare('SELECT * FROM tiktok_sessions WHERE id = 1').get() as TikTokSessionRow;
  },

  saveEncrypted(label: string, encryptedState: string): TikTokSessionRow {
    db.prepare(`
      UPDATE tiktok_sessions
      SET label = ?, encrypted_storage_state = ?, status = 'EXPIRING', last_error = NULL, updated_at = datetime('now')
      WHERE id = 1
    `).run(label, encryptedState);
    return this.get();
  },

  updateStatus(status: SessionStatus, lastError: string | null = null, verifiedNow = false): TikTokSessionRow {
    if (verifiedNow) {
      db.prepare(`
        UPDATE tiktok_sessions
        SET status = ?, last_error = ?, last_verified_at = datetime('now'), updated_at = datetime('now')
        WHERE id = 1
      `).run(status, lastError);
    } else {
      db.prepare(`
        UPDATE tiktok_sessions
        SET status = ?, last_error = ?, updated_at = datetime('now')
        WHERE id = 1
      `).run(status, lastError);
    }
    return this.get();
  },

  clear(): TikTokSessionRow {
    db.prepare(`
      UPDATE tiktok_sessions
      SET encrypted_storage_state = NULL, status = 'DISCONNECTED', last_verified_at = NULL, last_error = NULL, updated_at = datetime('now')
      WHERE id = 1
    `).run();
    return this.get();
  },
};

// --- Videos Repository ---
export const videosRepo = {
  list(): VideoRow[] {
    return db.prepare('SELECT * FROM videos ORDER BY created_at DESC, id DESC').all() as VideoRow[];
  },

  listActive(): VideoRow[] {
    return db.prepare('SELECT * FROM videos WHERE is_active = 1 ORDER BY id ASC').all() as VideoRow[];
  },

  getById(id: number): VideoRow | undefined {
    return db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as VideoRow | undefined;
  },

  getByUrl(url: string): VideoRow | undefined {
    return db.prepare('SELECT * FROM videos WHERE url = ?').get(url) as VideoRow | undefined;
  },

  create(data: { url: string; title?: string; is_active?: boolean }): VideoRow {
    const info = db
      .prepare('INSERT INTO videos (url, title, is_active) VALUES (?, ?, ?)')
      .run(data.url, data.title ?? '', data.is_active === false ? 0 : 1);
    return this.getById(Number(info.lastInsertRowid))!;
  },

  update(id: number, data: { url?: string; title?: string; is_active?: boolean }): VideoRow | undefined {
    const existing = this.getById(id);
    if (!existing) return undefined;
    db.prepare('UPDATE videos SET url = ?, title = ?, is_active = ? WHERE id = ?').run(
      data.url ?? existing.url,
      data.title ?? existing.title,
      data.is_active === undefined ? existing.is_active : data.is_active ? 1 : 0,
      id,
    );
    return this.getById(id);
  },

  incrementUsage(id: number): void {
    db.prepare("UPDATE videos SET usage_count = usage_count + 1, last_used_at = datetime('now') WHERE id = ?").run(id);
  },

  delete(id: number): boolean {
    const settings = settingsRepo.get();
    if (settings.active_video_id === id) {
      settingsRepo.update({ active_video_id: null });
    }
    const info = db.prepare('DELETE FROM videos WHERE id = ?').run(id);
    return info.changes > 0;
  },
};

// --- Friends Repository ---
export const friendsRepo = {
  list(filters?: { search?: string; status?: string }): FriendRow[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      conditions.push('(LOWER(username) LIKE ? OR LOWER(display_note) LIKE ?)');
      params.push(q, q);
    }

    if (filters?.status === 'active') {
      conditions.push('is_active = 1');
    } else if (filters?.status === 'paused') {
      conditions.push('is_active = 0');
    } else if (filters?.status === 'failed') {
      conditions.push("last_status = 'FAILED'");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return db
      .prepare(`SELECT * FROM friends ${whereClause} ORDER BY sort_order ASC, id ASC`)
      .all(...params) as FriendRow[];
  },

  listActiveOrdered(limit: number): FriendRow[] {
    return db
      .prepare('SELECT * FROM friends WHERE is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT ?')
      .all(limit) as FriendRow[];
  },

  getById(id: number): FriendRow | undefined {
    return db.prepare('SELECT * FROM friends WHERE id = ?').get(id) as FriendRow | undefined;
  },

  getByUsername(username: string): FriendRow | undefined {
    return db.prepare('SELECT * FROM friends WHERE username = ?').get(username) as FriendRow | undefined;
  },

  create(data: {
    username: string;
    display_note?: string;
    is_active?: boolean;
    override_video_id?: number | null;
    sort_order?: number;
  }): FriendRow {
    const info = db
      .prepare(
        `INSERT INTO friends (username, display_note, is_active, override_video_id, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        data.username,
        data.display_note ?? '',
        data.is_active === false ? 0 : 1,
        data.override_video_id ?? null,
        data.sort_order ?? 0,
      );
    return this.getById(Number(info.lastInsertRowid))!;
  },

  update(
    id: number,
    data: {
      username?: string;
      display_note?: string;
      is_active?: boolean;
      override_video_id?: number | null;
      sort_order?: number;
    },
  ): FriendRow | undefined {
    const existing = this.getById(id);
    if (!existing) return undefined;
    db.prepare(
      `UPDATE friends
       SET username = ?, display_note = ?, is_active = ?, override_video_id = ?, sort_order = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      data.username ?? existing.username,
      data.display_note ?? existing.display_note,
      data.is_active === undefined ? existing.is_active : data.is_active ? 1 : 0,
      data.override_video_id === undefined ? existing.override_video_id : data.override_video_id,
      data.sort_order ?? existing.sort_order,
      id,
    );
    return this.getById(id);
  },

  recordSuccess(id: number, wibDate: string): void {
    db.prepare(
      `UPDATE friends
       SET last_sent_at = datetime('now'),
           last_sent_wib_date = ?,
           last_status = 'SUCCESS',
           consecutive_failures = 0,
           streak_count = CASE WHEN last_sent_wib_date = ? THEN streak_count ELSE streak_count + 1 END,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(wibDate, wibDate, id);
  },

  recordFailure(id: number, status: 'FAILED' | 'PAUSED' = 'FAILED'): void {
    db.prepare(
      `UPDATE friends
       SET last_status = ?,
           consecutive_failures = consecutive_failures + 1,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(status, id);
  },

  delete(id: number): boolean {
    const info = db.prepare('DELETE FROM friends WHERE id = ?').run(id);
    return info.changes > 0;
  },

  countStats(): { total: number; active: number; paused: number; failed: number } {
    const row = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS paused,
          SUM(CASE WHEN last_status = 'FAILED' THEN 1 ELSE 0 END) AS failed
         FROM friends`,
      )
      .get() as { total: number; active: number | null; paused: number | null; failed: number | null };
    return {
      total: row.total ?? 0,
      active: row.active ?? 0,
      paused: row.paused ?? 0,
      failed: row.failed ?? 0,
    };
  },
};

// --- Job Runs Repository ---
export const jobRunsRepo = {
  create(data: { trigger_type: TriggerType; mode: SenderMode; wib_date: string; total_targets: number }): JobRunRow {
    const info = db
      .prepare(
        `INSERT INTO job_runs (trigger_type, mode, status, wib_date, total_targets)
         VALUES (?, ?, 'RUNNING', ?, ?)`,
      )
      .run(data.trigger_type, data.mode, data.wib_date, data.total_targets);
    return db.prepare('SELECT * FROM job_runs WHERE id = ?').get(Number(info.lastInsertRowid)) as JobRunRow;
  },

  finish(
    id: number,
    data: {
      status: JobRunStatus;
      success_count: number;
      failed_count: number;
      skipped_count: number;
      summary_note?: string;
    },
  ): JobRunRow {
    db.prepare(
      `UPDATE job_runs
       SET status = ?, success_count = ?, failed_count = ?, skipped_count = ?,
           summary_note = ?, finished_at = datetime('now')
       WHERE id = ?`,
    ).run(
      data.status,
      data.success_count,
      data.failed_count,
      data.skipped_count,
      data.summary_note ?? '',
      id,
    );
    return db.prepare('SELECT * FROM job_runs WHERE id = ?').get(id) as JobRunRow;
  },

  listRecent(limit = 20): JobRunRow[] {
    return db.prepare('SELECT * FROM job_runs ORDER BY id DESC LIMIT ?').all(limit) as JobRunRow[];
  },
};

// --- Execution Logs Repository ---
export const logsRepo = {
  create(data: {
    job_run_id?: number | null;
    friend_id?: number | null;
    trigger_type: TriggerType;
    mode: SenderMode;
    wib_date: string;
    username_snapshot: string;
    video_url_snapshot: string;
    status: ExecutionStatus;
    attempt: number;
    duration_ms: number;
    error_message?: string | null;
    screenshot_path?: string | null;
  }): ExecutionLogRow {
    const info = db
      .prepare(
        `INSERT INTO execution_logs (
          job_run_id, friend_id, trigger_type, mode, wib_date,
          username_snapshot, video_url_snapshot, status, attempt,
          duration_ms, error_message, screenshot_path
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.job_run_id ?? null,
        data.friend_id ?? null,
        data.trigger_type,
        data.mode,
        data.wib_date,
        data.username_snapshot,
        data.video_url_snapshot,
        data.status,
        data.attempt,
        data.duration_ms,
        data.error_message ?? null,
        data.screenshot_path ?? null,
      );
    return db.prepare('SELECT * FROM execution_logs WHERE id = ?').get(Number(info.lastInsertRowid)) as ExecutionLogRow;
  },

  hasSuccessfulSendOnDate(username: string, wibDate: string): boolean {
    const row = db
      .prepare(
        `SELECT id FROM execution_logs
         WHERE username_snapshot = ? AND wib_date = ? AND status = 'SUCCESS' AND trigger_type != 'TEST'
         LIMIT 1`,
      )
      .get(username, wibDate);
    return Boolean(row);
  },

  list(filters: {
    wib_date?: string;
    status?: string;
    trigger_type?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): { items: ExecutionLogRow[]; total: number } {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.wib_date) {
      conditions.push('wib_date = ?');
      params.push(filters.wib_date);
    }
    if (filters.status && filters.status !== 'ALL') {
      conditions.push('status = ?');
      params.push(filters.status);
    }
    if (filters.trigger_type && filters.trigger_type !== 'ALL') {
      conditions.push('trigger_type = ?');
      params.push(filters.trigger_type);
    }
    if (filters.search?.trim()) {
      conditions.push('LOWER(username_snapshot) LIKE ?');
      params.push(`%${filters.search.trim().toLowerCase()}%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM execution_logs ${where}`).get(...params) as {
      cnt: number;
    };

    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 500);
    const offset = Math.max(filters.offset ?? 0, 0);

    const items = db
      .prepare(`SELECT * FROM execution_logs ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as ExecutionLogRow[];

    return { items, total: countRow.cnt };
  },

  getTodayStats(wibDate: string): { total: number; success: number; failed: number; skipped: number } {
    const row = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'SUCCESS' THEN 1 ELSE 0 END) AS success,
          SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed,
          SUM(CASE WHEN status = 'SKIPPED' THEN 1 ELSE 0 END) AS skipped
         FROM execution_logs
         WHERE wib_date = ?`,
      )
      .get(wibDate) as {
      total: number;
      success: number | null;
      failed: number | null;
      skipped: number | null;
    };

    return {
      total: row.total ?? 0,
      success: row.success ?? 0,
      failed: row.failed ?? 0,
      skipped: row.skipped ?? 0,
    };
  },

  deleteOlderThanDays(days: number): { deletedLogs: number; screenshotFiles: string[] } {
    const safeDays = Math.max(1, Math.floor(days));
    const modifier = `-${safeDays} days`;
    const oldScreenshots = db
      .prepare(
        `SELECT screenshot_path FROM execution_logs
         WHERE created_at < datetime('now', ?) AND screenshot_path IS NOT NULL`,
      )
      .all(modifier) as Array<{ screenshot_path: string }>;

    const info = db.prepare("DELETE FROM execution_logs WHERE created_at < datetime('now', ?)").run(modifier);
    db.prepare("DELETE FROM job_runs WHERE started_at < datetime('now', ?)").run(modifier);

    return {
      deletedLogs: info.changes,
      screenshotFiles: oldScreenshots.map((r) => r.screenshot_path),
    };
  },
};
