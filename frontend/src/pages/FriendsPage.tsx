import React, { useEffect, useState } from 'react';
import { Plus, Upload, Download, Search, Trash2, Edit2, Send, Flame } from 'lucide-react';
import { apiFetch, formatWibTime } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Friend, VideoItem } from '../types';

interface FriendsPageProps {
  onQuickTestSend: (friend: Friend) => void;
}

export const FriendsPage: React.FC<FriendsPageProps> = ({ onQuickTestSend }) => {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'paused' | 'failed'>('all');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Friend | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formOrder, setFormOrder] = useState(0);
  const [formOverrideVideo, setFormOverrideVideo] = useState<string>('');
  const [formError, setFormError] = useState('');

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkResult, setBulkResult] = useState<string>('');

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (filterStatus !== 'all') qs.set('status', filterStatus);
      const [fRes, vRes] = await Promise.all([
        apiFetch<{ items: Friend[] }>(`/api/friends?${qs.toString()}`),
        apiFetch<{ items: VideoItem[] }>('/api/videos'),
      ]);
      setFriends(fRes.items);
      setVideos(vRes.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [search, filterStatus]);

  const openAdd = () => {
    setEditing(null);
    setFormUsername('');
    setFormNote('');
    setFormOrder(friends.length);
    setFormOverrideVideo('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (f: Friend) => {
    setEditing(f);
    setFormUsername(f.username);
    setFormNote(f.display_note);
    setFormOrder(f.sort_order);
    setFormOverrideVideo(f.override_video_id ? String(f.override_video_id) : '');
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const payload = {
      username: formUsername,
      display_note: formNote,
      sort_order: Number(formOrder) || 0,
      override_video_id: formOverrideVideo ? Number(formOverrideVideo) : null,
    };
    try {
      if (editing) {
        await apiFetch(`/api/friends/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      } else {
        await apiFetch('/api/friends', { method: 'POST', body: JSON.stringify(payload) });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data teman.');
    }
  };

  const toggleActive = async (f: Friend) => {
    await apiFetch(`/api/friends/${f.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !Boolean(f.is_active) }),
    });
    await loadData();
  };

  const handleDelete = async (f: Friend) => {
    if (!confirm(`Hapus @${f.username} dari daftar teman?`)) return;
    await apiFetch(`/api/friends/${f.id}`, { method: 'DELETE' });
    await loadData();
  };

  const handleBulkImport = async () => {
    setBulkResult('');
    try {
      const res = await apiFetch<{
        addedCount: number;
        duplicateCount: number;
        invalidCount: number;
      }>('/api/friends/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ text: bulkText }),
      });
      setBulkResult(
        `Berhasil tambah ${res.addedCount} teman. Duplikat: ${res.duplicateCount}, Tidak valid: ${res.invalidCount}.`,
      );
      setBulkText('');
      await loadData();
    } catch (err) {
      setBulkResult(err instanceof Error ? err.message : 'Bulk import gagal.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">Daftar Teman (Target Streak)</h2>
          <p className="text-sm text-zinc-400">Kelola target username, prioritas urutan, dan status aktif harian.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setBulkResult('');
              setBulkOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-surface-800 px-3.5 py-2 text-sm text-zinc-200 hover:bg-zinc-700"
          >
            <Upload className="h-4 w-4" /> Bulk Import
          </button>
          <a
            href="/api/friends/export/csv"
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-surface-800 px-3.5 py-2 text-sm text-zinc-200 hover:bg-zinc-700"
          >
            <Download className="h-4 w-4" /> Export CSV
          </a>
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
          >
            <Plus className="h-4 w-4" /> Tambah Teman
          </button>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            placeholder="Cari @username atau catatan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-surface-900 py-2 pl-10 pr-4 text-sm text-zinc-100 outline-none focus:border-rose-500"
          />
        </div>
        <div className="flex gap-1.5">
          {(['all', 'active', 'paused', 'failed'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                filterStatus === st
                  ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                  : 'bg-surface-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {st === 'all' ? 'Semua' : st === 'active' ? 'Aktif' : st === 'paused' ? 'Nonaktif' : 'Gagal Terakhir'}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-surface-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
              <tr>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Username</th>
                <th className="px-5 py-3">Catatan</th>
                <th className="px-5 py-3">Streak</th>
                <th className="px-5 py-3">Terakhir Kirim</th>
                <th className="px-5 py-3">Status Terakhir</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                    Memuat daftar teman...
                  </td>
                </tr>
              ) : friends.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                    Belum ada teman yang sesuai filter. Klik "Tambah Teman" atau "Bulk Import".
                  </td>
                </tr>
              ) : (
                friends.map((f) => (
                  <tr key={f.id} className="hover:bg-surface-800/40">
                    <td className="px-5 py-3">
                      <button
                        onClick={() => toggleActive(f)}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                          f.is_active ? 'bg-emerald-500' : 'bg-zinc-700'
                        }`}
                        title={f.is_active ? 'Aktif (klik untuk pause)' : 'Paused (klik untuk aktifkan)'}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                            f.is_active ? 'translate-x-4' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-white">@{f.username}</td>
                    <td className="px-5 py-3 text-xs text-zinc-400">{f.display_note || '-'}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-400">
                        <Flame className="h-3.5 w-3.5" /> {f.streak_count}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-zinc-400">
                      {formatWibTime(f.last_sent_at)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={f.last_status} />
                        {f.consecutive_failures > 0 && (
                          <span className="text-[11px] text-red-400">({f.consecutive_failures}x)</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => onQuickTestSend(f)}
                          title="Test Send ke teman ini"
                          className="rounded-lg p-1.5 text-cyan-400 hover:bg-cyan-500/10"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => openEdit(f)}
                          title="Edit"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(f)}
                          title="Hapus"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-surface-900 p-6">
            <h3 className="text-lg font-bold text-white">{editing ? 'Edit Teman' : 'Tambah Teman Baru'}</h3>
            {formError && (
              <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {formError}
              </div>
            )}
            <form onSubmit={handleSaveFriend} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Username TikTok (otomatis normalisasi @)</label>
                <input
                  type="text"
                  required
                  placeholder="@nama_teman"
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2 text-sm text-white outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Nama Panggilan / Catatan (Opsional)</label>
                <input
                  type="text"
                  placeholder="Bestie kampus"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2 text-sm text-white outline-none focus:border-rose-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Urutan Prioritas</label>
                  <input
                    type="number"
                    min={0}
                    value={formOrder}
                    onChange={(e) => setFormOrder(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3.5 py-2 text-sm text-white outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Override Video Khusus</label>
                  <select
                    value={formOverrideVideo}
                    onChange={(e) => setFormOverrideVideo(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-surface-950 px-3 py-2 text-sm text-white outline-none focus:border-rose-500"
                  >
                    <option value="">Default Pool</option>
                    {videos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title || v.url.slice(0, 32)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-surface-900 p-6">
            <h3 className="text-lg font-bold text-white">Bulk Import Daftar Teman</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Paste daftar username dipisah baris baru, koma, atau format CSV <code>username,catatan</code>.
            </p>
            <textarea
              rows={7}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'@teman_satu, Sahabat SMA\n@teman_dua\nteman_tiga, Kantor'}
              className="mt-3 w-full rounded-xl border border-zinc-800 bg-surface-950 p-3 font-mono text-xs text-zinc-100 outline-none focus:border-rose-500"
            />
            {bulkResult && (
              <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                {bulkResult}
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setBulkOpen(false)}
                className="rounded-xl border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
              >
                Tutup
              </button>
              <button
                onClick={handleBulkImport}
                disabled={!bulkText.trim()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                Import Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
