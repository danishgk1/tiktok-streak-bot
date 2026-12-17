import React, { useEffect, useState } from 'react';
import { Plus, Star, Trash2, ExternalLink, Eye, RefreshCw } from 'lucide-react';
import { apiFetch, formatWibTime } from '../lib/api';
import type { VideoItem, VideoRotationMode } from '../types';

export const VideosPage: React.FC = () => {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [activeVideoId, setActiveVideoId] = useState<number | null>(null);
  const [rotationMode, setRotationMode] = useState<VideoRotationMode>('SINGLE');

  const [newUrl, setNewUrl] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [setAsMain, setSetAsMain] = useState(true);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ title?: string; author_name?: string; thumbnail_url?: string } | null>(
    null,
  );
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadVideos = async () => {
    const res = await apiFetch<{
      items: VideoItem[];
      activeVideoId: number | null;
      rotationMode: VideoRotationMode;
    }>('/api/videos');
    setVideos(res.items);
    setActiveVideoId(res.activeVideoId);
    setRotationMode(res.rotationMode);
  };

  useEffect(() => {
    void loadVideos();
  }, []);

  const handleAddVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/videos', {
        method: 'POST',
        body: JSON.stringify({ url: newUrl, title: newTitle, set_as_main: setAsMain }),
      });
      setNewUrl('');
      setNewTitle('');
      setPreview(null);
      await loadVideos();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan video.');
    }
  };

  const handleRotationChange = async (mode: VideoRotationMode) => {
    setRotationMode(mode);
    await apiFetch('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ video_rotation_mode: mode }),
    });
  };

  const handleSetActive = async (id: number) => {
    await apiFetch(`/api/videos/${id}/set-active`, { method: 'POST' });
    await loadVideos();
  };

  const handleToggleActive = async (v: VideoItem) => {
    await apiFetch(`/api/videos/${v.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !Boolean(v.is_active) }),
    });
    await loadVideos();
  };

  const handleDelete = async (v: VideoItem) => {
    if (!confirm('Hapus link video ini dari library?')) return;
    await apiFetch(`/api/videos/${v.id}`, { method: 'DELETE' });
    await loadVideos();
  };

  const handleFetchPreview = async (urlToCheck: string) => {
    if (!urlToCheck.trim()) return;
    setPreviewLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ title?: string; author_name?: string; thumbnail_url?: string }>(
        `/api/videos/oembed?url=${encodeURIComponent(urlToCheck)}`,
      );
      setPreview(data);
      if (data.title && !newTitle) {
        setNewTitle(data.title.slice(0, 120));
      }
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'oEmbed tidak tersedia.');
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Video Library & Bahan Link TikTok</h2>
        <p className="text-sm text-zinc-400">
          Atur link video utama atau kelola pool video untuk rotasi pengiriman streak harian.
        </p>
      </div>

      {/* Quick Add Active Video */}
      <form onSubmit={handleAddVideo} className="rounded-2xl border border-zinc-800 bg-surface-900 p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white">Tambah / Set Link Video TikTok</h3>
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{error}</div>
        )}
        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <input
              type="url"
              required
              placeholder="https://www.tiktok.com/@user/video/... atau https://vt.tiktok.com/..."
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-rose-500"
            />
          </div>
          <div className="md:col-span-4">
            <input
              type="text"
              placeholder="Label / Catatan Video (opsional)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-rose-500"
            />
          </div>
          <div className="flex gap-2 md:col-span-2">
            <button
              type="button"
              onClick={() => handleFetchPreview(newUrl)}
              disabled={!newUrl.trim() || previewLoading}
              title="Preview oEmbed"
              className="flex items-center justify-center rounded-xl border border-zinc-700 bg-surface-800 px-3 text-zinc-300 hover:bg-zinc-700 disabled:opacity-50"
            >
              {previewLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="submit"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500"
            >
              <Plus className="h-4 w-4" /> Simpan
            </button>
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={setAsMain}
            onChange={(e) => setSetAsMain(e.target.checked)}
            className="rounded border-zinc-700 bg-surface-950 text-rose-500"
          />
          Jadikan sebagai Video Aktif Utama (untuk mode Single Active Video)
        </label>

        {preview && (
          <div className="flex items-center gap-4 rounded-xl border border-zinc-800 bg-surface-950 p-3">
            {preview.thumbnail_url && (
              <img src={preview.thumbnail_url} alt="Thumbnail" className="h-16 w-12 rounded-lg object-cover" />
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{preview.title || 'TikTok Video'}</p>
              <p className="text-xs text-zinc-400">Kreator: {preview.author_name || '-'}</p>
            </div>
          </div>
        )}
      </form>

      {/* Rotation Mode Selector */}
      <div className="rounded-2xl border border-zinc-800 bg-surface-900 p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">Mode Pemilihan Video Harian</h3>
        <div className="grid gap-3 md:grid-cols-3">
          {(
            [
              {
                key: 'SINGLE',
                title: 'Single Active Video',
                desc: 'Kirim 1 link video utama yang ditandai bintang ke semua teman.',
              },
              {
                key: 'RANDOM',
                title: 'Random Rotation',
                desc: 'Pilih secara acak dari daftar video aktif di pool untuk tiap target.',
              },
              {
                key: 'SEQUENTIAL',
                title: 'Sequential Rotation',
                desc: 'Bergiliran secara urut setiap pengiriman agar video tidak monoton.',
              },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              onClick={() => handleRotationChange(item.key)}
              className={`rounded-xl border p-4 text-left transition ${
                rotationMode === item.key
                  ? 'border-rose-500/60 bg-rose-500/10'
                  : 'border-zinc-800 bg-surface-950 hover:border-zinc-700'
              }`}
            >
              <p className="text-sm font-semibold text-white">{item.title}</p>
              <p className="mt-1 text-xs text-zinc-400">{item.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Video Pool Table */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-surface-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
              <tr>
                <th className="px-5 py-3">Aktif</th>
                <th className="px-5 py-3">Judul & URL Video</th>
                <th className="px-5 py-3">Dipakai</th>
                <th className="px-5 py-3">Terakhir Dipakai</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {videos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-zinc-500">
                    Belum ada link video tersimpan. Tambahkan minimal 1 link TikTok di atas.
                  </td>
                </tr>
              ) : (
                videos.map((v) => {
                  const isMain = v.id === activeVideoId;
                  return (
                    <tr key={v.id} className="hover:bg-surface-800/40">
                      <td className="px-5 py-3">
                        <button
                          onClick={() => handleToggleActive(v)}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                            v.is_active ? 'bg-emerald-500' : 'bg-zinc-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                              v.is_active ? 'translate-x-4' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </td>
                      <td className="max-w-md px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-white">{v.title || 'Tanpa Judul'}</span>
                          {isMain && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/30">
                              UTAMA
                            </span>
                          )}
                        </div>
                        <p className="truncate font-mono text-xs text-zinc-400">{v.url}</p>
                      </td>
                      <td className="px-5 py-3 text-xs text-zinc-300">{v.usage_count}x</td>
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-zinc-400">
                        {formatWibTime(v.last_used_at)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleSetActive(v.id)}
                            title="Set sebagai Video Utama"
                            className={`rounded-lg p-1.5 ${
                              isMain ? 'text-amber-400' : 'text-zinc-500 hover:bg-zinc-800 hover:text-amber-300'
                            }`}
                          >
                            <Star className="h-4 w-4" fill={isMain ? 'currentColor' : 'none'} />
                          </button>
                          <a
                            href={v.url}
                            target="_blank"
                            rel="noreferrer"
                            title="Buka di Tab Baru"
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                          <button
                            onClick={() => handleDelete(v)}
                            title="Hapus"
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
