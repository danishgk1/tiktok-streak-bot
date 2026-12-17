import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Upload,
  Trash2,
  Save,
  Bell,
  Download,
  RefreshCw,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, formatWibTime } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import { ScreenshotModal } from '../components/ScreenshotModal';
import type { AppSettingsResponse } from '../types';

export const SettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<AppSettingsResponse | null>(null);
  const [sessionInfo, setSessionInfo] = useState<{
    label: string;
    hasSession: boolean;
    status: string;
    lastVerifiedAt: string | null;
    lastError: string | null;
  } | null>(null);

  const [sessionLabel, setSessionLabel] = useState('Primary TikTok Account');
  const [rawSessionJson, setRawSessionJson] = useState('');
  const [sessionMsg, setSessionMsg] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyShot, setVerifyShot] = useState<string | null>(null);

  const [cronHour, setCronHour] = useState(3);
  const [cronMinute, setCronMinute] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [notifMsg, setNotifMsg] = useState('');

  const loadAll = async () => {
    const [st, sess] = await Promise.all([
      apiFetch<AppSettingsResponse>('/api/settings'),
      apiFetch<{
        label: string;
        hasSession: boolean;
        status: string;
        lastVerifiedAt: string | null;
        lastError: string | null;
      }>('/api/session'),
    ]);
    setSettings(st);
    setSessionInfo(sess);
    setSessionLabel(sess.label);

    const parts = st.cron_expression.trim().split(/\s+/);
    setCronMinute(Number(parts[0]) || 0);
    setCronHour(Number(parts[1]) || 3);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSessionFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawSessionJson(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleSaveSession = async () => {
    setSessionMsg('');
    try {
      const res = await apiFetch<{ cookieCount: number }>('/api/session', {
        method: 'POST',
        body: JSON.stringify({ label: sessionLabel, rawJson: rawSessionJson }),
      });
      setSessionMsg(`Session tersimpan terenkripsi (${res.cookieCount} cookies). Klik "Verify Session" untuk cek status.`);
      setRawSessionJson('');
      await loadAll();
    } catch (err) {
      setSessionMsg(err instanceof Error ? err.message : 'Gagal menyimpan session.');
    }
  };

  const handleVerifySession = async () => {
    setVerifying(true);
    setSessionMsg('');
    try {
      const res = await apiFetch<{ valid: boolean; status: string; message: string; screenshotPath?: string | null }>(
        '/api/session/verify',
        { method: 'POST' },
      );
      setSessionMsg(res.message);
      if (res.screenshotPath) setVerifyShot(res.screenshotPath);
      await loadAll();
    } catch (err) {
      setSessionMsg(err instanceof Error ? err.message : 'Gagal verifikasi session.');
    } finally {
      setVerifying(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!confirm('Hapus cookies / storageState TikTok yang tersimpan?')) return;
    await apiFetch('/api/session', { method: 'DELETE' });
    setSessionMsg('Session TikTok telah dihapus.');
    await loadAll();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSaveMsg('');
    try {
      const cron_expression = `${cronMinute} ${cronHour} * * *`;
      const updated = await apiFetch<AppSettingsResponse>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          cron_expression,
          auto_run_enabled: settings.auto_run_enabled,
          sender_mode: settings.sender_mode,
          min_delay_sec: Number(settings.min_delay_sec),
          max_delay_sec: Number(settings.max_delay_sec),
          max_retries: Number(settings.max_retries),
          max_batch_size: Number(settings.max_batch_size),
          log_retention_days: Number(settings.log_retention_days),
          global_pause: settings.global_pause,
          telegram_bot_token: settings.telegram_bot_token,
          telegram_chat_id: settings.telegram_chat_id,
          discord_webhook_url: settings.discord_webhook_url,
          notify_on_daily_summary: settings.notify_on_daily_summary,
          notify_on_session_alert: settings.notify_on_session_alert,
        }),
      });
      setSettings(updated);
      setSaveMsg(`Pengaturan tersimpan! Jadwal berikutnya: ${updated.scheduler.nextRunWib}`);
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotif = async () => {
    setNotifMsg('');
    const res = await apiFetch<{
      ok: boolean;
      result: {
        telegram: { configured: boolean; sent: boolean; error?: string };
        discord: { configured: boolean; sent: boolean; error?: string };
      };
    }>('/api/settings/test-notification', { method: 'POST' });

    const parts: string[] = [];
    if (res.result.telegram.configured) {
      parts.push(res.result.telegram.sent ? 'Telegram: Terkirim' : `Telegram Gagal (${res.result.telegram.error})`);
    }
    if (res.result.discord.configured) {
      parts.push(res.result.discord.sent ? 'Discord: Terkirim' : `Discord Gagal (${res.result.discord.error})`);
    }
    setNotifMsg(parts.length > 0 ? parts.join(' | ') : 'Belum ada webhook Telegram/Discord yang diisi.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await apiFetch<{ friendsAdded: number; videosAdded: number }>('/api/settings/backup/import', {
        method: 'POST',
        body: JSON.stringify(json),
      });
      setSaveMsg(`Backup diimpor: +${res.friendsAdded} teman baru, +${res.videosAdded} video baru.`);
    } catch {
      setSaveMsg('Gagal mengimpor file JSON backup.');
    }
  };

  if (!settings || !sessionInfo) {
    return <div className="py-16 text-center text-sm text-zinc-400">Memuat pengaturan...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Settings & TikTok Session</h2>
        <p className="text-sm text-zinc-400">
          Kelola koneksi cookies terenkripsi, jadwal 03:00 WIB, pacing, notifikasi, dan backup data.
        </p>
      </div>

      {/* TikTok Session Card */}
      <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-semibold text-white">Koneksi Session TikTok Web</h3>
              <p className="text-xs text-zinc-400">
                Disimpan terenkripsi (AES-256-GCM). Verifikasi terakhir: {formatWibTime(sessionInfo.lastVerifiedAt)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={sessionInfo.status} />
            <button
              onClick={handleVerifySession}
              disabled={verifying}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-surface-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
            >
              {verifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Verify Session
            </button>
            {sessionInfo.hasSession && (
              <button
                onClick={handleDeleteSession}
                className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" /> Hapus
              </button>
            )}
          </div>
        </div>

        {sessionMsg && (
          <div className="rounded-xl border border-zinc-700 bg-surface-950 p-3 text-xs text-zinc-200">{sessionMsg}</div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Label Akun</label>
            <input
              type="text"
              value={sessionLabel}
              onChange={(e) => setSessionLabel(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2 text-sm text-white outline-none focus:border-rose-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Upload File storageState / Cookies (.json)</label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-surface-950 px-4 py-2 text-xs text-zinc-300 hover:border-rose-500">
              <Upload className="h-4 w-4" /> Pilih File JSON
              <input type="file" accept=".json,application/json" onChange={handleSessionFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        <textarea
          rows={4}
          placeholder='Paste JSON cookies [...] dari Cookie-Editor atau Playwright storageState { "cookies": [...] }'
          value={rawSessionJson}
          onChange={(e) => setRawSessionJson(e.target.value)}
          className="w-full rounded-xl border border-zinc-800 bg-surface-950 p-3 font-mono text-xs text-zinc-200 outline-none focus:border-rose-500"
        />
        <button
          onClick={handleSaveSession}
          disabled={!rawSessionJson.trim()}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" /> Simpan & Enkripsi Session
        </button>
      </div>

      {/* Scheduler, Pacing, & Notifications Form */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-6 space-y-5">
          <h3 className="text-base font-semibold text-white">Scheduler Harian (WIB) & Pacing Engine</h3>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Jam Harian (WIB 0-23)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={cronHour}
                onChange={(e) => setCronHour(Number(e.target.value))}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Menit (0-59)</label>
              <input
                type="number"
                min={0}
                max={59}
                value={cronMinute}
                onChange={(e) => setCronMinute(Number(e.target.value))}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Mode Pengiriman</label>
              <select
                value={settings.sender_mode}
                onChange={(e) => setSettings({ ...settings, sender_mode: e.target.value as 'MOCK' | 'REAL' })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              >
                <option value="MOCK">MOCK (Simulasi Aman)</option>
                <option value="REAL">REAL (Playwright TikTok Web)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Maksimal Target / Batch</label>
              <input
                type="number"
                min={1}
                max={500}
                value={settings.max_batch_size}
                onChange={(e) => setSettings({ ...settings, max_batch_size: Number(e.target.value) })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Random Delay Min (detik)</label>
              <input
                type="number"
                min={1}
                max={600}
                value={settings.min_delay_sec}
                onChange={(e) => setSettings({ ...settings, min_delay_sec: Number(e.target.value) })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Random Delay Max (detik)</label>
              <input
                type="number"
                min={1}
                max={900}
                value={settings.max_delay_sec}
                onChange={(e) => setSettings({ ...settings, max_delay_sec: Number(e.target.value) })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Max Retry per Teman</label>
              <input
                type="number"
                min={0}
                max={5}
                value={settings.max_retries}
                onChange={(e) => setSettings({ ...settings, max_retries: Number(e.target.value) })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Retensi Log & Screenshot (hari)</label>
              <input
                type="number"
                min={1}
                max={365}
                value={settings.log_retention_days}
                onChange={(e) => setSettings({ ...settings, log_retention_days: Number(e.target.value) })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-zinc-200">
              <input
                type="checkbox"
                checked={settings.auto_run_enabled}
                onChange={(e) => setSettings({ ...settings, auto_run_enabled: e.target.checked })}
              />
              Aktifkan Jadwal Harian Otomatis (WIB)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-amber-300">
              <input
                type="checkbox"
                checked={settings.global_pause}
                onChange={(e) => setSettings({ ...settings, global_pause: e.target.checked })}
              />
              Maintenance / Global Pause (Libur Automasi Sementara)
            </label>
          </div>
        </div>

        {/* Notifications Card */}
        <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-cyan-400" />
              <h3 className="text-base font-semibold text-white">Notifikasi Telegram & Discord Webhook</h3>
            </div>
            <button
              type="button"
              onClick={handleTestNotif}
              className="rounded-xl border border-zinc-700 bg-surface-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
            >
              Send Test Notification
            </button>
          </div>

          {notifMsg && (
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-200">
              {notifMsg}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Telegram Bot Token</label>
              <input
                type="password"
                placeholder="123456789:ABC..."
                value={settings.telegram_bot_token}
                onChange={(e) => setSettings({ ...settings, telegram_bot_token: e.target.value })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Telegram Chat ID</label>
              <input
                type="text"
                placeholder="987654321"
                value={settings.telegram_chat_id}
                onChange={(e) => setSettings({ ...settings, telegram_chat_id: e.target.value })}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-400">Discord Webhook URL</label>
            <input
              type="url"
              placeholder="https://discord.com/api/webhooks/..."
              value={settings.discord_webhook_url}
              onChange={(e) => setSettings({ ...settings, discord_webhook_url: e.target.value })}
              className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={settings.notify_on_daily_summary}
                onChange={(e) => setSettings({ ...settings, notify_on_daily_summary: e.target.checked })}
              />
              Kirim Ringkasan Batch Harian
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={settings.notify_on_session_alert}
                onChange={(e) => setSettings({ ...settings, notify_on_session_alert: e.target.checked })}
              />
              Alert Instan Session Expired / CAPTCHA
            </label>
          </div>
        </div>

        {saveMsg && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            {saveMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/settings/backup/export"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-surface-800 px-3.5 py-2 text-xs text-zinc-200 hover:bg-zinc-700"
            >
              <Download className="h-3.5 w-3.5" /> Export Backup JSON
            </a>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-surface-800 px-3.5 py-2 text-xs text-zinc-200 hover:bg-zinc-700">
              <Upload className="h-3.5 w-3.5" /> Import Backup JSON
              <input type="file" accept=".json,application/json" onChange={handleImportBackup} className="hidden" />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Simpan Semua Pengaturan
          </button>
        </div>
      </form>

      <ScreenshotModal filename={verifyShot} onClose={() => setVerifyShot(null)} />
    </div>
  );
};
