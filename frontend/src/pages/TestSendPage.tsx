import React, { useEffect, useState } from 'react';
import { Send, Loader2, CheckCircle2, XCircle, Image as ImageIcon, Terminal } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ScreenshotModal } from '../components/ScreenshotModal';
import type { Friend, SenderMode, StepLog, VideoItem } from '../types';

interface TestSendPageProps {
  preselectedFriend: Friend | null;
  liveSteps: StepLog[];
  activeTestId: string | null;
  onStartTestId: (testId: string) => void;
}

export const TestSendPage: React.FC<TestSendPageProps> = ({
  preselectedFriend,
  liveSteps,
  onStartTestId,
}) => {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);

  const [targetType, setTargetType] = useState<'friend' | 'manual'>(preselectedFriend ? 'friend' : 'friend');
  const [friendId, setFriendId] = useState<string>(preselectedFriend ? String(preselectedFriend.id) : '');
  const [manualUsername, setManualUsername] = useState('');

  const [videoSource, setVideoSource] = useState<'active' | 'library' | 'custom'>('active');
  const [videoId, setVideoId] = useState('');
  const [customUrl, setCustomUrl] = useState('');

  const [mode, setMode] = useState<SenderMode>('MOCK');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    durationMs: number;
    errorMessage?: string;
    screenshotPath?: string | null;
    steps: StepLog[];
  } | null>(null);
  const [previewShot, setPreviewShot] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [fRes, vRes] = await Promise.all([
        apiFetch<{ items: Friend[] }>('/api/friends'),
        apiFetch<{ items: VideoItem[] }>('/api/videos'),
      ]);
      setFriends(fRes.items);
      setVideos(vRes.items);
      if (preselectedFriend) {
        setTargetType('friend');
        setFriendId(String(preselectedFriend.id));
      } else if (fRes.items.length > 0 && !friendId) {
        setFriendId(String(fRes.items[0].id));
      }
      if (vRes.items.length > 0) {
        setVideoId(String(vRes.items[0].id));
      }
    })();
  }, [preselectedFriend]);

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const testId = `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    onStartTestId(testId);
    setRunning(true);
    setResult(null);

    try {
      const payload: Record<string, unknown> = { testId, mode };
      if (targetType === 'friend' && friendId) {
        payload.friendId = Number(friendId);
      } else {
        payload.username = manualUsername;
      }

      if (videoSource === 'library' && videoId) {
        payload.videoId = Number(videoId);
      } else if (videoSource === 'custom') {
        payload.videoUrl = customUrl;
      }

      const res = await apiFetch<{
        success: boolean;
        durationMs: number;
        errorMessage?: string;
        screenshotPath?: string | null;
        steps: StepLog[];
      }>('/api/test-send', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setResult(res);
    } catch (err) {
      setResult({
        success: false,
        durationMs: 0,
        errorMessage: err instanceof Error ? err.message : 'Test Send gagal.',
        steps: [],
      });
    } finally {
      setRunning(false);
    }
  };

  const displayedSteps = running ? liveSteps : result?.steps?.length ? result.steps : liveSteps;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Test Send (Uji Kirim Satuan)</h2>
        <p className="text-sm text-zinc-400">
          Uji alur pengiriman secara real-time dalam mode Dry-Run (Mock) atau Real Playwright sebelum jadwal 03:00 WIB.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Form */}
        <form
          onSubmit={handleRunTest}
          className="space-y-5 rounded-2xl border border-zinc-800 bg-surface-900 p-5 lg:col-span-5"
        >
          <div>
            <label className="mb-2 block text-xs font-medium text-zinc-400">Mode Pengiriman</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('MOCK')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  mode === 'MOCK'
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                    : 'border-zinc-800 bg-surface-950 text-zinc-400'
                }`}
              >
                Dry-Run / Mock
              </button>
              <button
                type="button"
                onClick={() => setMode('REAL')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  mode === 'REAL'
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                    : 'border-zinc-800 bg-surface-950 text-zinc-400'
                }`}
              >
                Real Send (Playwright)
              </button>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-zinc-400">Target Username</label>
            <div className="mb-2 flex gap-2">
              <button
                type="button"
                onClick={() => setTargetType('friend')}
                className={`rounded-lg px-3 py-1 text-xs ${
                  targetType === 'friend' ? 'bg-zinc-700 text-white' : 'bg-surface-950 text-zinc-400'
                }`}
              >
                Pilih dari Daftar
              </button>
              <button
                type="button"
                onClick={() => setTargetType('manual')}
                className={`rounded-lg px-3 py-1 text-xs ${
                  targetType === 'manual' ? 'bg-zinc-700 text-white' : 'bg-surface-950 text-zinc-400'
                }`}
              >
                Ketik Manual
              </button>
            </div>
            {targetType === 'friend' ? (
              <select
                value={friendId}
                onChange={(e) => setFriendId(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-rose-500"
              >
                <option value="">-- Pilih Teman --</option>
                {friends.map((f) => (
                  <option key={f.id} value={f.id}>
                    @{f.username} {f.display_note ? `(${f.display_note})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                placeholder="@username_target"
                value={manualUsername}
                onChange={(e) => setManualUsername(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-rose-500"
              />
            )}
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-zinc-400">Sumber Link Video</label>
            <div className="mb-2 flex flex-wrap gap-2">
              {(
                [
                  { k: 'active', l: 'Link Aktif Utama' },
                  { k: 'library', l: 'Pilih Library' },
                  { k: 'custom', l: 'Paste URL Baru' },
                ] as const
              ).map((o) => (
                <button
                  key={o.k}
                  type="button"
                  onClick={() => setVideoSource(o.k)}
                  className={`rounded-lg px-2.5 py-1 text-xs ${
                    videoSource === o.k ? 'bg-zinc-700 text-white' : 'bg-surface-950 text-zinc-400'
                  }`}
                >
                  {o.l}
                </button>
              ))}
            </div>

            {videoSource === 'library' && (
              <select
                value={videoId}
                onChange={(e) => setVideoId(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-rose-500"
              >
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title || v.url}
                  </option>
                ))}
              </select>
            )}

            {videoSource === 'custom' && (
              <input
                type="url"
                placeholder="https://www.tiktok.com/@user/video/..."
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-rose-500"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={running}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {running ? 'Menjalankan Test Send...' : `Kirim Test (${mode})`}
          </button>
        </form>

        {/* Live Step-by-Step Terminal */}
        <div className="flex flex-col rounded-2xl border border-zinc-800 bg-surface-900 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">Live Execution Timeline (SSE)</h3>
            </div>
            {running && <span className="text-xs text-cyan-400 animate-pulse">● Streaming...</span>}
          </div>

          <div className="flex-1 space-y-2.5 p-5 font-mono text-xs">
            {displayedSteps.length === 0 ? (
              <p className="py-12 text-center text-zinc-500">
                Belum ada eksekusi. Tekan tombol Kirim Test untuk melihat progres langkah demi langkah di sini.
              </p>
            ) : (
              displayedSteps.map((st, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 rounded-xl border border-zinc-800/80 bg-surface-950 p-3"
                >
                  <span
                    className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      st.step === 'ERROR'
                        ? 'bg-red-500/20 text-red-300'
                        : st.step === 'DONE'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-zinc-800 text-cyan-300'
                    }`}
                  >
                    {st.step}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-zinc-200">{st.message}</p>
                    <p className="mt-0.5 text-[10px] text-zinc-500">
                      {new Date(st.timestamp).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          {result && (
            <div
              className={`m-5 mt-0 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                result.success
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {result.success ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
                )}
                <div className="text-xs">
                  <p className="font-semibold">
                    {result.success ? `Sukses dalam ${result.durationMs} ms` : 'Pengiriman Gagal'}
                  </p>
                  {result.errorMessage && <p className="mt-0.5 opacity-90">{result.errorMessage}</p>}
                </div>
              </div>
              {result.screenshotPath && (
                <button
                  onClick={() => setPreviewShot(result.screenshotPath ?? null)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-surface-900 px-3 py-1.5 text-xs text-zinc-100 hover:bg-zinc-800"
                >
                  <ImageIcon className="h-3.5 w-3.5" /> Lihat Screenshot
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <ScreenshotModal filename={previewShot} onClose={() => setPreviewShot(null)} />
    </div>
  );
};
