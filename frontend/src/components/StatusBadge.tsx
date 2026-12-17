import React from 'react';

const STYLE_MAP: Record<string, string> = {
  CONNECTED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  SUCCESS: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  MOCK_MODE: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  MOCK: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  REAL: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  EXPIRING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  SKIPPED: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  NEVER: 'bg-zinc-700/30 text-zinc-400 border-zinc-700',
  PAUSED: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  NEEDS_ACTION: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  EXPIRED: 'bg-red-500/15 text-red-300 border-red-500/30',
  FAILED: 'bg-red-500/15 text-red-300 border-red-500/30',
  DISCONNECTED: 'bg-zinc-700/40 text-zinc-400 border-zinc-600/40',
  SCHEDULED: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  MANUAL: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  TEST: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
};

export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const cls = STYLE_MAP[status] ?? 'bg-zinc-700/40 text-zinc-300 border-zinc-600/40';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {label ?? status.replace(/_/g, ' ')}
    </span>
  );
};
