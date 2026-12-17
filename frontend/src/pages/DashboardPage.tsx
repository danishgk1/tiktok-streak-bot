import React, { useEffect, useState } from 'react';
import {
  Clock,
  Play,
  Pause,
  Square,
  Send,
  Users,
  ShieldCheck,
  Activity,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { apiFetch, formatWibTime } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import type { DashboardOverview, PageKey, QueueState } from '../types';

interface DashboardPageProps {
  onNavigate: (page: PageKey) => void;
  liveQueue: QueueState | null;
}

function formatCountdown(targetIso: string): string {
  const diffMs = new Date(targetIso).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return '00:00:00';
  const totalSec = Math.floor(diffMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate, liveQueue }) => {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [countdown, setCountdown] = useState('--:--:--');
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState('');

  const loadOverview = async () => {
    try {
      const res = await apiFetch<DashboardOverview>('/api/dashboard/overview');
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [liveQueue?.isRunning, liveQueue?.processedCount]);

  useEffect(() => {
    if (!data?.scheduler.nextRunIso) return;
    const tick = () => setCountdown(formatCountdown(data.scheduler.nextRunIso));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [data?.scheduler.nextRunIso]);

  const queue = liveQueue ?? data?.queue;

  const handleRunBatch = async () => {
    setActionMsg('');
    try {
      const res = await apiFetch<{ message: string }>('/api/queue/run', { method: 'POST', body: '{}' });
      setActionMsg(res.message);
      await loadOverview();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Gagal menjalankan batch.');
    }
  };

  const handleQueueControl = async (action: 'pause' | 'resume' | 'stop') => {
    await apiFetch(`/api/queue/${action}`, { method: 'POST' });
    await loadOverview();
  };

  if (loading || !data) {
    return <div className="py-16 text-center text-sm text-zinc-400">Memuat ringkasan dashboard...</div>;
  }

  const progressPct =
    queue && queue.totalTargets > 0 ? Math.round((queue.processedCount / queue.totalTargets) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Overview Dashboard</h2>
          <p className="text-sm text-zinc-400">
            Waktu Server: <span className="text-zinc-200">{data.serverTimeWib}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigate('test-send')}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-surface-800 px-4 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700"
          >
            <Send className="h-4 w-4 text-cyan-400" />
            Test Send
          </button>
          <button
            onClick={handleRunBatch}
            disabled={queue?.isRunning}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            Run Batch Now
          </button>
          <button
            onClick={loadOverview}
            className="rounded-xl border border-zinc-800 bg-surface-900 p-2 text-zinc-400 hover:text-zinc-100"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {data.globalPause && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
          <span>
            <strong>Maintenance / Global Pause aktif.</strong> Jadwal otomatis 03:00 WIB dijeda sementara hingga
            dinonaktifkan di halaman Settings.
          </span>
        </div>
      )}

      {actionMsg && (
        <div className="rounded-xl border border-zinc-700 bg-surface-800 px-4 py-3 text-sm text-zinc-200">
          {actionMsg}
        </div>
      )}

      {/* Active Queue Progress Banner */}
      {queue?.isRunning && (
        <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-r from-rose-500/10 via-surface-900 to-surface-900 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                <h3 className="text-sm font-semibold text-white">
                  Antrean Batch Sedang Berjalan ({queue.mode})
                </h3>
                {queue.isPaused && <StatusBadge status="PAUSED" label="DIJEDA" />}
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Target saat ini:{' '}
                <span className="font-mono text-zinc-200">
                  {queue.currentUsername ? `@${queue.currentUsername}` : 'Menyiapkan...'}
                </span>
                {queue.nextDelaySec ? ` • Jeda human-like berikutnya: ${queue.nextDelaySec} dtk` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {queue.isPaused ? (
                <button
                  onClick={() => handleQueueControl('resume')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  <Play className="h-3.5 w-3.5" /> Resume
                </button>
              ) : (
                <button
                  onClick={() => handleQueueControl('pause')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500"
                >
                  <Pause className="h-3.5 w-3.5" /> Pause
                </button>
              )}
              <button
                onClick={() => handleQueueControl('stop')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
              >
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex justify-between text-xs text-zinc-400">
              <span>
                Progres: {queue.processedCount} / {queue.totalTargets} ({progressPct}%)
              </span>
              <span>
                Sukses: {queue.successCount} • Gagal: {queue.failedCount} • Skip: {queue.skippedCount}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Countdown Jadwal WIB</span>
            <Clock className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white">{countdown}</p>
          <p className="mt-1 text-xs text-zinc-500">
            Berikutnya: {data.scheduler.nextRunWib}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Session & Mode Aktif</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <StatusBadge status={data.session.status} />
            <StatusBadge status={data.mode} />
          </div>
          <p className="mt-2 truncate text-xs text-zinc-500">
            {data.session.lastError ? data.session.lastError : `Akun: ${data.session.label}`}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Teman Aktif</span>
            <Users className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {data.friends.active}{' '}
            <span className="text-sm font-normal text-zinc-500">/ {data.friends.total}</span>
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Paused: {data.friends.paused} • Gagal terakhir: {data.friends.failed}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Statistik Hari Ini ({data.wibDate})</span>
            <Activity className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-2xl font-bold text-emerald-400">{data.todayStats.success}</span>
            <span className="text-xs text-zinc-400">Sukses</span>
            <span className="text-lg font-semibold text-red-400">{data.todayStats.failed}</span>
            <span className="text-xs text-zinc-400">Gagal</span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Total eksekusi: {data.todayStats.total} • Skip: {data.todayStats.skipped}
          </p>
        </div>
      </div>

      {/* Recent 10 Logs */}
      <div className="rounded-2xl border border-zinc-800 bg-surface-900">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <h3 className="text-sm font-semibold text-white">10 Aktivitas Pengiriman Terakhir</h3>
          <button
            onClick={() => onNavigate('logs')}
            className="text-xs font-medium text-rose-400 hover:text-rose-300"
          >
            Lihat Semua Log →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800/80 text-xs uppercase text-zinc-500">
              <tr>
                <th className="px-5 py-3">Waktu (WIB)</th>
                <th className="px-5 py-3">Target</th>
                <th className="px-5 py-3">Jenis</th>
                <th className="px-5 py-3">Mode</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Durasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {data.recentLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-zinc-500">
                    Belum ada riwayat pengiriman. Coba jalankan Test Send terlebih dahulu.
                  </td>
                </tr>
              ) : (
                data.recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-surface-800/40">
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-zinc-400">
                      {formatWibTime(log.created_at)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-zinc-100">@{log.username_snapshot}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={log.trigger_type} />
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={log.mode} />
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={log.status} />
                    </td>
                    <td className="px-5 py-3 text-xs text-zinc-400">{log.duration_ms} ms</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
