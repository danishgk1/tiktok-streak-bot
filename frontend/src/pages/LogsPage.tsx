import React, { useEffect, useState } from 'react';
import { Download, Trash2, Image as ImageIcon, Search, AlertCircle } from 'lucide-react';
import { apiFetch, formatWibTime } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import { ScreenshotModal } from '../components/ScreenshotModal';
import type { ExecutionLog } from '../types';

export const LogsPage: React.FC = () => {
  const [logs, setLogs] = useState<ExecutionLog[]>([]);
  const [total, setTotal] = useState(0);
  const [wibDate, setWibDate] = useState('');
  const [status, setStatus] = useState('ALL');
  const [triggerType, setTriggerType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [previewShot, setPreviewShot] = useState<string | null>(null);
  const [selectedError, setSelectedError] = useState<ExecutionLog | null>(null);
  const [cleanupMsg, setCleanupMsg] = useState('');

  const buildQuery = () => {
    const qs = new URLSearchParams();
    if (wibDate) qs.set('wib_date', wibDate);
    if (status !== 'ALL') qs.set('status', status);
    if (triggerType !== 'ALL') qs.set('trigger_type', triggerType);
    if (search.trim()) qs.set('search', search.trim());
    qs.set('limit', '100');
    return qs.toString();
  };

  const loadLogs = async () => {
    const res = await apiFetch<{ items: ExecutionLog[]; total: number }>(`/api/logs?${buildQuery()}`);
    setLogs(res.items);
    setTotal(res.total);
  };

  useEffect(() => {
    void loadLogs();
  }, [wibDate, status, triggerType, search]);

  const handleCleanup = async () => {
    const res = await apiFetch<{ deletedLogs: number; deletedScreenshots: number }>('/api/logs/cleanup', {
      method: 'POST',
    });
    setCleanupMsg(`Pembersihan selesai: ${res.deletedLogs} log lama & ${res.deletedScreenshots} screenshot dihapus.`);
    await loadLogs();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">Logs & Riwayat Eksekusi</h2>
          <p className="text-sm text-zinc-400">Total tercatat: {total} eksekusi pengiriman.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleCleanup}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-surface-800 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            <Trash2 className="h-3.5 w-3.5" /> Bersihkan Log Lama
          </button>
          <a
            href={`/api/logs/export/csv?${buildQuery()}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
      </div>

      {cleanupMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
          {cleanupMsg}
        </div>
      )}

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-zinc-800 bg-surface-900 p-4 sm:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            placeholder="Cari @username..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-surface-950 py-2 pl-9 pr-3 text-xs text-zinc-100 outline-none focus:border-rose-500"
          />
        </div>
        <input
          type="date"
          value={wibDate}
          onChange={(e) => setWibDate(e.target.value)}
          className="rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-rose-500"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-rose-500"
        >
          <option value="ALL">Semua Status</option>
          <option value="SUCCESS">Success</option>
          <option value="FAILED">Failed</option>
          <option value="SKIPPED">Skipped</option>
          <option value="PAUSED">Paused</option>
        </select>
        <select
          value={triggerType}
          onChange={(e) => setTriggerType(e.target.value)}
          className="rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-rose-500"
        >
          <option value="ALL">Semua Jenis Run</option>
          <option value="SCHEDULED">Scheduled (03:00 WIB)</option>
          <option value="MANUAL">Manual Batch</option>
          <option value="TEST">Test Send</option>
        </select>
      </div>

      {/* Logs Table */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-surface-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
              <tr>
                <th className="px-4 py-3">Waktu (WIB)</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Jenis / Mode</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Attempt / Durasi</th>
                <th className="px-4 py-3">Detail & Debug</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-zinc-500">
                    Tidak ada log eksekusi yang sesuai filter.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-surface-800/40">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-zinc-400">
                      {formatWibTime(l.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-white">@{l.username_snapshot}</p>
                      <p className="max-w-[200px] truncate text-[11px] text-zinc-500">{l.video_url_snapshot}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge status={l.trigger_type} />
                        <StatusBadge status={l.mode} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={l.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-zinc-400">
                      #{l.attempt} • {l.duration_ms} ms
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {l.error_message && (
                          <button
                            onClick={() => setSelectedError(l)}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-500/10 px-2 py-1 text-xs text-red-300 hover:bg-red-500/20"
                          >
                            <AlertCircle className="h-3.5 w-3.5" /> Detail Error
                          </button>
                        )}
                        {l.screenshot_path && (
                          <button
                            onClick={() => setPreviewShot(l.screenshot_path)}
                            className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                          >
                            <ImageIcon className="h-3.5 w-3.5" /> Screenshot
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Error Detail Modal */}
      {selectedError && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelectedError(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-surface-900 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-white">Detail Error (@{selectedError.username_snapshot})</h3>
            <p className="mt-1 text-xs text-zinc-400">{formatWibTime(selectedError.created_at)}</p>
            <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 font-mono text-xs text-red-200 whitespace-pre-wrap">
              {selectedError.error_message}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                onClick={() => setSelectedError(null)}
                className="rounded-xl bg-zinc-800 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-700"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <ScreenshotModal filename={previewShot} onClose={() => setPreviewShot(null)} />
    </div>
  );
};
