import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  FileEdit,
  FileText,
  History,
  Image as ImageIcon,
  Images,
  Palette,
  Plus,
  Quote,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { CmsArticle, FeaturedProgramItem, GalleryAlbum, MediaAsset, TestimonialItem } from '../../types';

const MEDIA_CATEGORIES = ['Hero', 'Kegiatan DPBI', 'Galeri', 'Program', 'Dokumentasi', 'Mitra', 'Banner', 'Lainnya'];
const FOCAL_POSITIONS = [
  { value: 'center center', label: 'Tengah' },
  { value: 'center top', label: 'Atas Tengah' },
  { value: 'center 25%', label: 'Atas 25%' },
  { value: 'center bottom', label: 'Bawah Tengah' },
  { value: 'left center', label: 'Kiri Tengah' },
  { value: 'right center', label: 'Kanan Tengah' },
];

export function MediaLibraryPanel({
  onAction,
  canManage,
}: {
  onAction: (msg: string) => void;
  canManage: boolean;
}) {
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [filterCat, setFilterCat] = useState('');
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Kegiatan DPBI');
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [focalPosition, setFocalPosition] = useState('center center');
  const [editing, setEditing] = useState<MediaAsset | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ item: MediaAsset; locations: string[] } | null>(null);

  const loadMedia = async () => {
    const q = filterCat ? `?category=${encodeURIComponent(filterCat)}` : '';
    const res = await apiFetch<{ media: MediaAsset[] }>(`/api/admin/media${q}`, { authScope: 'staff' });
    setMedia(res.media);
  };

  useEffect(() => {
    loadMedia();
  }, [filterCat]);

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title || file.name);
      fd.append('category', category);
      fd.append('altText', altText || title || file.name);
      fd.append('caption', caption);
      fd.append('focalPosition', focalPosition);

      await apiFetch('/api/admin/media', {
        method: 'POST',
        authScope: 'staff',
        body: fd,
      });
      setFile(null);
      setTitle('');
      setAltText('');
      setCaption('');
      onAction('Media berhasil diunggah ke Media Library DPBI.');
      await loadMedia();
    } catch (err) {
      onAction(err instanceof Error ? err.message : 'Gagal mengunggah media.');
    } finally {
      setUploading(false);
    }
  };

  const handleSetAsHero = async (item: MediaAsset) => {
    try {
      const cmsRes = await apiFetch<{ sections: any[] }>('/api/admin/cms', { authScope: 'staff' });
      const existing = cmsRes.sections.find((s) => s.sectionKey === 'hero_media');
      const body = existing?.body || {};
      await apiFetch('/api/admin/cms/hero_media', {
        method: 'PUT',
        authScope: 'staff',
        body: JSON.stringify({
          title: existing?.title || 'Visual Hero & CTA Portal',
          subtitle: existing?.subtitle || '',
          body: {
            ...body,
            heroImageUrl: item.fileUrl,
            heroImageAlt: item.altText || item.title,
            heroFocal: item.focalPosition || 'center center',
          },
        }),
      });
      onAction(`Foto "${item.title}" ditetapkan sebagai Foto Utama Hero Beranda.`);
      await loadMedia();
    } catch (err) {
      onAction(err instanceof Error ? err.message : 'Gagal memperbarui foto hero.');
    }
  };

  const handleDelete = async (item: MediaAsset, force = false) => {
    try {
      await apiFetch(`/api/admin/media/${item.id}${force ? '?force=true' : ''}`, {
        method: 'DELETE',
        authScope: 'staff',
      });
      setDeleteConfirm(null);
      onAction(`Media "${item.title}" dihapus.`);
      await loadMedia();
    } catch (err: any) {
      if (err?.inUseLocations && Array.isArray(err.inUseLocations)) {
        setDeleteConfirm({ item, locations: err.inUseLocations });
      } else {
        onAction(err instanceof Error ? err.message : 'Gagal menghapus media.');
      }
    }
  };

  return (
    <div className="space-y-6">
      {canManage && (
        <form onSubmit={handleUpload} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-[#B8860B]" />
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Unggah Aset ke Media Library</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">File Gambar / PDF (PNG/JPG/WEBP/PDF) *</label>
              <input
                type="file"
                required
                accept=".png,.jpg,.jpeg,.webp,.pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs border border-[#E4E6EC] rounded-xl p-2 bg-[#FDFBF7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Judul Foto *</label>
              <input
                type="text"
                required
                placeholder="Mis. Dokumentasi Pembekalan 2027"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
              >
                {MEDIA_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Alt Text (SEO & Aksesibilitas)"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
            <input
              type="text"
              placeholder="Caption singkat foto"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
            <select
              value={focalPosition}
              onChange={(e) => setFocalPosition(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
            >
              {FOCAL_POSITIONS.map((fp) => (
                <option key={fp.value} value={fp.value}>
                  Fokus Crop: {fp.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={uploading}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Mengunggah...' : 'Simpan ke Media Library'}
          </button>
        </form>
      )}

      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Koleksi Media Library ({media.length})</h2>
            <p className="text-xs text-[#636675]">Kelola foto Hero, Galeri Kegiatan, Artikel Berita, dan Dokumentasi Program.</p>
          </div>
          <select
            aria-label="Filter Kategori Media"
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
          >
            <option value="">Semua Kategori</option>
            {MEDIA_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {media.map((m) => (
            <div key={m.id} className="border border-[#E4E6EC] rounded-xl overflow-hidden bg-[#FDFBF7] flex flex-col">
              <div className="aspect-[16/10] bg-[#1A1A24] relative overflow-hidden">
                {m.mimeType === 'application/pdf' || m.fileUrl.toLowerCase().endsWith('.pdf') ? (
                  <a
                    href={m.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-full flex flex-col items-center justify-center bg-[#FDFBF7] text-[#6E4F2A] p-4 text-center hover:bg-[#FDF5E6]"
                  >
                    <FileText className="w-10 h-10 text-[#B8860B] mb-1.5" />
                    <span className="text-xs font-bold text-[#1A1A24] line-clamp-1">{m.filename}</span>
                    <span className="text-[10px] text-[#636675] mt-0.5">Dokumen PDF Publik</span>
                  </a>
                ) : (
                  <img
                    src={m.fileUrl}
                    alt={m.altText || m.title}
                    className="w-full h-full object-cover"
                    style={{ objectPosition: m.focalPosition || 'center center' }}
                  />
                )}
                <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] font-bold bg-[#1A1A24]/85 text-[#F5D98F] rounded">
                  {m.category}
                </span>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <p className="text-xs font-bold text-[#1A1A24] truncate">{m.title}</p>
                  <p className="text-[11px] text-[#636675] line-clamp-2 mt-0.5">{m.caption || m.altText}</p>
                  {m.inUseLocations && m.inUseLocations.length > 0 && (
                    <p className="text-[10px] text-emerald-700 font-semibold mt-1">
                      Digunakan di: {m.inUseLocations.join(' · ')}
                    </p>
                  )}
                </div>

                {canManage && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#E4E6EC]">
                    <button
                      type="button"
                      onClick={() => setEditing(m)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-lg cursor-pointer"
                    >
                      Edit Meta
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAsHero(m)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/40 rounded-lg cursor-pointer"
                    >
                      Set Hero
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(m, false)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-200 rounded-lg cursor-pointer ml-auto"
                    >
                      Hapus
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Edit Metadata Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#E4E6EC]">
            <h3 className="font-display text-lg font-bold text-[#1A1A24]">Edit Metadata Foto</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#1A1A24] mb-1">Judul</label>
                <input
                  type="text"
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E6EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#1A1A24] mb-1">Kategori</label>
                <select
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E6EC] rounded-lg bg-white"
                >
                  {MEDIA_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#1A1A24] mb-1">Alt Text</label>
                <input
                  type="text"
                  value={editing.altText}
                  onChange={(e) => setEditing({ ...editing, altText: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E6EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#1A1A24] mb-1">Caption</label>
                <textarea
                  rows={2}
                  value={editing.caption}
                  onChange={(e) => setEditing({ ...editing, caption: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E6EC] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#1A1A24] mb-1">Focal Position (Crop Focus)</label>
                <select
                  value={editing.focalPosition}
                  onChange={(e) => setEditing({ ...editing, focalPosition: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E6EC] rounded-lg bg-white"
                >
                  {FOCAL_POSITIONS.map((fp) => (
                    <option key={fp.value} value={fp.value}>
                      {fp.label} ({fp.value})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-xs border border-[#E4E6EC] rounded-xl cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/admin/media/${editing.id}`, {
                    method: 'PATCH',
                    authScope: 'staff',
                    body: JSON.stringify(editing),
                  });
                  setEditing(null);
                  onAction('Metadata foto berhasil diperbarui.');
                  loadMedia();
                }}
                className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe In-Use Warning Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-red-200">
            <h3 className="font-display text-lg font-bold text-red-800">Foto Sedang Digunakan</h3>
            <p className="text-xs text-[#4B4E5C] leading-relaxed">
              Media <strong>{deleteConfirm.item.title}</strong> masih terpasang pada lokasi berikut:
            </p>
            <ul className="list-disc pl-5 text-xs text-[#1A1A24] space-y-1">
              {deleteConfirm.locations.map((loc, idx) => (
                <li key={idx}>{loc}</li>
              ))}
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeleteConfirm(null)} className="px-4 py-2 text-xs border border-[#E4E6EC] rounded-xl cursor-pointer">
                Batalkan
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteConfirm.item, true)}
                className="px-4 py-2 text-xs font-bold text-white bg-red-700 rounded-xl cursor-pointer"
              >
                Hapus Paksa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function GalleryManagerPanel({
  onAction,
  canManage,
}: {
  onAction: (msg: string) => void;
  canManage: boolean;
}) {
  const [albums, setAlbums] = useState<GalleryAlbum[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10));
  const [newCoverId, setNewCoverId] = useState<string>('');
  const [attachMediaByAlbum, setAttachMediaByAlbum] = useState<Record<number, { mediaId: string; caption: string }>>({});

  const loadData = async () => {
    const [gRes, mRes] = await Promise.all([
      apiFetch<{ albums: GalleryAlbum[] }>('/api/admin/gallery', { authScope: 'staff' }),
      apiFetch<{ media: MediaAsset[] }>('/api/admin/media', { authScope: 'staff' }),
    ]);
    setAlbums(gRes.albums);
    setMedia(mRes.media);
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Images className="w-5 h-5 text-[#B8860B]" />
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Buat Album Galeri Kegiatan DPBI</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Judul Album Kegiatan"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
            <input
              type="text"
              placeholder="Deskripsi singkat kegiatan"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
            <select
              value={newCoverId}
              onChange={(e) => setNewCoverId(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
            >
              <option value="">-- Pilih Foto Sampul (Media Library) --</option>
              {media.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.category})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!newTitle.trim()) return;
              await apiFetch('/api/admin/gallery/albums', {
                method: 'POST',
                authScope: 'staff',
                body: JSON.stringify({
                  title: newTitle,
                  description: newDesc,
                  activityDate: newDate,
                  coverMediaId: newCoverId ? Number(newCoverId) : null,
                }),
              });
              setNewTitle('');
              setNewDesc('');
              setNewCoverId('');
              onAction('Album galeri kegiatan berhasil dibuat.');
              loadData();
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Album Galeri
          </button>
        </div>
      )}

      <div className="space-y-4">
        {albums.map((alb) => {
          const att = attachMediaByAlbum[alb.id] || { mediaId: '', caption: '' };
          return (
            <div key={alb.id} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E6EC] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-[#1A1A24]">{alb.title}</h3>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        alb.isPublished ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {alb.isPublished ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  <p className="text-xs text-[#636675] mt-0.5">
                    {alb.activityDate} · {alb.photos.length} foto terpasang
                  </p>
                  <p className="text-xs text-[#4B4E5C] mt-1">{alb.description}</p>
                </div>

                {canManage && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/gallery/albums/${alb.id}`, {
                          method: 'PATCH',
                          authScope: 'staff',
                          body: JSON.stringify({ isPublished: !alb.isPublished }),
                        });
                        loadData();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold border border-[#E4E6EC] rounded-xl cursor-pointer"
                    >
                      {alb.isPublished ? 'Sembunyikan' : 'Publikasikan'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/gallery/albums/${alb.id}`, { method: 'DELETE', authScope: 'staff' });
                        onAction(`Album "${alb.title}" dihapus.`);
                        loadData();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 rounded-xl cursor-pointer"
                    >
                      Hapus Album
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {alb.photos.map((ph) => (
                  <div key={ph.id} className="border border-[#E4E6EC] rounded-xl overflow-hidden bg-[#FDFBF7] relative group">
                    <img src={ph.fileUrl} alt={ph.altText} className="w-full h-28 object-cover" />
                    <p className="p-2 text-[11px] text-[#4B4E5C] line-clamp-2">{ph.caption || ph.altText}</p>
                    {canManage && (
                      <button
                        type="button"
                        aria-label="Hapus foto dari album"
                        onClick={async () => {
                          await apiFetch(`/api/admin/gallery/photos/${ph.id}`, { method: 'DELETE', authScope: 'staff' });
                          loadData();
                        }}
                        className="absolute top-1.5 right-1.5 p-1 bg-white/90 text-red-700 rounded-lg shadow cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {canManage && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <select
                    value={att.mediaId}
                    onChange={(e) =>
                      setAttachMediaByAlbum((p) => ({ ...p, [alb.id]: { ...att, mediaId: e.target.value } }))
                    }
                    className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
                  >
                    <option value="">-- Tambah Foto dari Media Library --</option>
                    {media.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Keterangan / caption foto..."
                    value={att.caption}
                    onChange={(e) =>
                      setAttachMediaByAlbum((p) => ({ ...p, [alb.id]: { ...att, caption: e.target.value } }))
                    }
                    className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!att.mediaId) return;
                      await apiFetch(`/api/admin/gallery/albums/${alb.id}/photos`, {
                        method: 'POST',
                        authScope: 'staff',
                        body: JSON.stringify({ mediaId: Number(att.mediaId), caption: att.caption }),
                      });
                      setAttachMediaByAlbum((p) => ({ ...p, [alb.id]: { mediaId: '', caption: '' } }));
                      onAction(`Foto ditambahkan ke album "${alb.title}".`);
                      loadData();
                    }}
                    className="px-3.5 py-2 text-xs font-bold text-white bg-[#1A1A24] rounded-xl cursor-pointer"
                  >
                    Pasang Foto
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CmsContentArticlesPanel({
  cmsSections,
  onRefresh,
  onAction,
}: {
  cmsSections: any[];
  onRefresh: () => Promise<void>;
  onAction: (msg: string) => void;
}) {
  const [articles, setArticles] = useState<CmsArticle[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [editSectionKey, setEditSectionKey] = useState<string>('hero');
  const [secTitle, setSecTitle] = useState('');
  const [secSubtitle, setSecSubtitle] = useState('');
  const [secBodyJson, setSecBodyJson] = useState('');

  // Article form
  const [artTitle, setArtTitle] = useState('');
  const [artCategory, setArtCategory] = useState('Berita');
  const [artSummary, setArtSummary] = useState('');
  const [artContent, setArtContent] = useState('');
  const [artCoverId, setArtCoverId] = useState('');
  const [artStatus, setArtStatus] = useState<'draft' | 'scheduled' | 'published'>('published');
  const [artPublishAt, setArtPublishAt] = useState('');
  const [artSeoTitle, setArtSeoTitle] = useState('');
  const [artSeoDesc, setArtSeoDesc] = useState('');
  const [revisions, setRevisions] = useState<any[] | null>(null);

  const loadExtras = async () => {
    const [aRes, mRes] = await Promise.all([
      apiFetch<{ articles: CmsArticle[] }>('/api/admin/articles', { authScope: 'staff' }),
      apiFetch<{ media: MediaAsset[] }>('/api/admin/media', { authScope: 'staff' }),
    ]);
    setArticles(aRes.articles);
    setMedia(mRes.media);
  };

  useEffect(() => {
    loadExtras();
  }, []);

  useEffect(() => {
    const found = cmsSections.find((s) => s.sectionKey === editSectionKey);
    if (found) {
      setSecTitle(found.title || '');
      setSecSubtitle(found.subtitle || '');
      setSecBodyJson(JSON.stringify(found.body || {}, null, 2));
    }
  }, [editSectionKey, cmsSections]);

  const handleSaveSection = async () => {
    try {
      const parsedBody = secBodyJson.trim() ? JSON.parse(secBodyJson) : {};
      await apiFetch(`/api/admin/cms/${encodeURIComponent(editSectionKey)}`, {
        method: 'PUT',
        authScope: 'staff',
        body: JSON.stringify({ title: secTitle, subtitle: secSubtitle, body: parsedBody }),
      });
      onAction(`Section CMS "${editSectionKey}" disimpan (revisi sebelumnya tersimpan otomatis).`);
      await onRefresh();
    } catch (err) {
      onAction(err instanceof Error ? `Format JSON tidak valid atau gagal simpan: ${err.message}` : 'Gagal menyimpan CMS.');
    }
  };

  const handleCreateArticle = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/articles', {
        method: 'POST',
        authScope: 'staff',
        body: JSON.stringify({
          title: artTitle,
          category: artCategory,
          summary: artSummary,
          content: artContent,
          coverMediaId: artCoverId ? Number(artCoverId) : null,
          status: artStatus,
          publishAt: artPublishAt || undefined,
          seoTitle: artSeoTitle || artTitle,
          seoDescription: artSeoDesc || artSummary,
        }),
      });
      setArtTitle('');
      setArtSummary('');
      setArtContent('');
      setArtCoverId('');
      setArtSeoTitle('');
      setArtSeoDesc('');
      onAction('Artikel berita / informasi baru berhasil diterbitkan.');
      await loadExtras();
    } catch (err) {
      onAction(err instanceof Error ? err.message : 'Gagal membuat artikel.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Section CMS Editor */}
      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">CMS Konten Section Halaman Publik</h2>
            <p className="text-xs text-[#636675]">Edit Hero, Tentang DPBI, FAQ, Panduan, Mitra, Kebijakan Privasi, dan Syarat Ketentuan.</p>
          </div>
          <select
            value={editSectionKey}
            onChange={(e) => setEditSectionKey(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-[#E4E6EC] rounded-xl bg-white"
          >
            {cmsSections.map((s) => (
              <option key={s.sectionKey} value={s.sectionKey}>
                Section: {s.sectionKey}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Judul Section</label>
            <input
              type="text"
              value={secTitle}
              onChange={(e) => setSecTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Subjudul / Deskripsi Singkat</label>
            <input
              type="text"
              value={secSubtitle}
              onChange={(e) => setSecSubtitle(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Struktur Konten Section (JSON)</label>
          <textarea
            rows={7}
            value={secBodyJson}
            onChange={(e) => setSecBodyJson(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono-num border border-[#E4E6EC] rounded-xl bg-[#FDFBF7]"
          />
        </div>
        <button
          type="button"
          onClick={handleSaveSection}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          Simpan Konten Section
        </button>
      </div>

      {/* Articles & News Manager */}
      <form onSubmit={handleCreateArticle} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <FileEdit className="w-5 h-5 text-[#B8860B]" />
          <h2 className="font-display text-xl font-bold text-[#1A1A24]">Manajemen Berita &amp; Artikel DPBI</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Judul Artikel *"
            value={artTitle}
            onChange={(e) => setArtTitle(e.target.value)}
            className="sm:col-span-2 px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
          />
          <input
            type="text"
            placeholder="Kategori (mis. Panduan / Berita)"
            value={artCategory}
            onChange={(e) => setArtCategory(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={artCoverId}
            onChange={(e) => setArtCoverId(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
          >
            <option value="">-- Pilih Gambar Sampul (Media Library) --</option>
            {media.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <select
            value={artStatus}
            onChange={(e) => setArtStatus(e.target.value as any)}
            className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
          >
            <option value="published">Published (Tayang Sekarang)</option>
            <option value="scheduled">Scheduled (Terjadwal)</option>
            <option value="draft">Draft (Simpan Internal)</option>
          </select>
          <input
            type="datetime-local"
            value={artPublishAt}
            onChange={(e) => setArtPublishAt(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <input
          type="text"
          placeholder="Ringkasan singkat artikel"
          value={artSummary}
          onChange={(e) => setArtSummary(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
        />
        <textarea
          rows={4}
          required
          placeholder="Isi artikel lengkap *"
          value={artContent}
          onChange={(e) => setArtContent(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="SEO Meta Title (opsional)"
            value={artSeoTitle}
            onChange={(e) => setArtSeoTitle(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
          />
          <input
            type="text"
            placeholder="SEO Meta Description (opsional)"
            value={artSeoDesc}
            onChange={(e) => setArtSeoDesc(e.target.value)}
            className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Terbitkan Artikel Baru
        </button>
      </form>

      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 shadow-sm">
        <h3 className="font-display text-lg font-bold text-[#1A1A24]">Daftar Artikel Tersimpan ({articles.length})</h3>
        <div className="divide-y divide-[#E4E6EC] text-xs">
          {articles.map((art) => (
            <div key={art.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-bold text-[#1A1A24]">{art.title}</p>
                <p className="text-[#636675]">
                  {art.category} · Status: <strong className="uppercase">{art.status}</strong> · Slug: {art.slug}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const nextStatus = art.status === 'published' ? 'draft' : 'published';
                    await apiFetch(`/api/admin/articles/${art.id}`, {
                      method: 'PATCH',
                      authScope: 'staff',
                      body: JSON.stringify({ status: nextStatus }),
                    });
                    loadExtras();
                  }}
                  className="px-2.5 py-1 border border-[#E4E6EC] rounded-lg cursor-pointer"
                >
                  {art.status === 'published' ? 'Jadikan Draft' : 'Tayangkan'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await apiFetch<{ revisions: any[] }>(`/api/admin/articles/${art.id}/revisions`, { authScope: 'staff' });
                    setRevisions(r.revisions);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E4E6EC] rounded-lg cursor-pointer"
                >
                  <History className="w-3 h-3" />
                  Revisi
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/articles/${art.id}`, { method: 'DELETE', authScope: 'staff' });
                    loadExtras();
                  }}
                  className="px-2.5 py-1 text-red-700 border border-red-200 rounded-lg cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {revisions && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#1A1A24]">Riwayat Revisi Artikel</h3>
              <button type="button" onClick={() => setRevisions(null)} className="text-xs text-[#636675] cursor-pointer">
                Tutup
              </button>
            </div>
            {revisions.length === 0 ? (
              <p className="text-xs text-[#636675]">Belum ada riwayat perubahan untuk artikel ini.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-[#E4E6EC] text-xs">
                {revisions.map((rev) => (
                  <div key={rev.id} className="py-2.5 space-y-1">
                    <p className="font-semibold text-[#1A1A24]">
                      Diedit oleh {rev.edited_by} · {rev.created_at}
                    </p>
                    <p className="text-[11px] font-mono-num text-[#636675] truncate">{rev.snapshot_json}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface AdminIdentityRow {
  site_name: string;
  short_name: string;
  tagline: string;
  logo_url: string;
  favicon_url: string;
  primary_gold: string;
  accent_brown: string;
  satu_portal_url: string;
  footer_ecosystem_text: string;
  footer_satu_text: string;
  footer_powered_text: string;
  social_instagram: string;
  social_youtube: string;
  social_tiktok: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  seo_title: string;
  seo_description: string;
}

export function SiteIdentityPanel({ onAction }: { onAction: (msg: string) => void }) {
  const [identity, setIdentity] = useState<AdminIdentityRow | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ identity: AdminIdentityRow }>('/api/admin/identity', { authScope: 'staff' }).then((res) => {
      setIdentity(res.identity);
    });
  }, []);

  if (!identity) {
    return <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 text-xs text-[#636675]">Memuat identitas website...</div>;
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/admin/identity', {
        method: 'PUT',
        authScope: 'staff',
        body: JSON.stringify(identity),
      });
      onAction('Identitas website & branding DPBI berhasil diperbarui.');
    } catch (err) {
      onAction(err instanceof Error ? err.message : 'Gagal menyimpan identitas website.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-[#E4E6EC] pb-4">
        <div className="flex items-center gap-3">
          <img src={identity.logo_url} alt="Preview Logo DPBI" className="w-11 h-11 object-contain border border-[#E4E6EC] rounded-xl p-1" />
          <div>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Identitas Website, Branding &amp; SEO</h2>
            <p className="text-xs text-[#636675]">Logo resmi DPBI &amp; tautan ekosistem SATU DPBI disinkronkan secara langsung.</p>
          </div>
        </div>
        <Palette className="w-5 h-5 text-[#B8860B]" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">Nama Situs</label>
          <input
            type="text"
            value={identity.site_name}
            onChange={(e) => setIdentity({ ...identity, site_name: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">Singkatan Resmi</label>
          <input
            type="text"
            value={identity.short_name}
            onChange={(e) => setIdentity({ ...identity, short_name: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold text-[#1A1A24] mb-1">Tagline Program</label>
          <input
            type="text"
            value={identity.tagline}
            onChange={(e) => setIdentity({ ...identity, tagline: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">URL Logo Resmi</label>
          <input
            type="text"
            value={identity.logo_url}
            onChange={(e) => setIdentity({ ...identity, logo_url: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl font-mono-num"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">URL Favicon</label>
          <input
            type="text"
            value={identity.favicon_url}
            onChange={(e) => setIdentity({ ...identity, favicon_url: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl font-mono-num"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">Email Resmi</label>
          <input
            type="email"
            value={identity.contact_email}
            onChange={(e) => setIdentity({ ...identity, contact_email: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">Instagram Resmi</label>
          <input
            type="text"
            value={identity.social_instagram}
            onChange={(e) => setIdentity({ ...identity, social_instagram: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold text-[#1A1A24] mb-1">URL Portal SATU DPBI</label>
          <input
            type="url"
            value={identity.satu_portal_url}
            onChange={(e) => setIdentity({ ...identity, satu_portal_url: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl font-mono-num"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold text-[#1A1A24] mb-1">Teks Footer Ekosistem</label>
          <input
            type="text"
            value={identity.footer_ecosystem_text}
            onChange={(e) => setIdentity({ ...identity, footer_ecosystem_text: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">SEO Meta Title</label>
          <input
            type="text"
            value={identity.seo_title}
            onChange={(e) => setIdentity({ ...identity, seo_title: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#1A1A24] mb-1">SEO Meta Description</label>
          <input
            type="text"
            value={identity.seo_description}
            onChange={(e) => setIdentity({ ...identity, seo_description: e.target.value })}
            className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
      >
        <Save className="w-3.5 h-3.5" />
        {saving ? 'Menyimpan...' : 'Simpan Pengaturan Identitas Website'}
      </button>
    </form>
  );
}

export function FeaturedProgramsCmsPanel({ onAction }: { onAction: (msg: string) => void }) {
  const [programs, setPrograms] = useState<FeaturedProgramItem[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [targetAudience, setTargetAudience] = useState('Pelajar & Mahasiswa Aktif');
  const [activityFormat, setActivityFormat] = useState('Kampanye Budaya & Edukasi Publik');
  const [coverMediaId, setCoverMediaId] = useState('');

  const loadData = async () => {
    const [fpRes, mRes] = await Promise.all([
      apiFetch<{ featuredPrograms: FeaturedProgramItem[] }>('/api/admin/featured-programs', { authScope: 'staff' }),
      apiFetch<{ media: MediaAsset[] }>('/api/admin/media', { authScope: 'staff' }),
    ]);
    setPrograms(fpRes.featuredPrograms || []);
    setMedia((mRes.media || []).filter((m) => m.mimeType !== 'application/pdf'));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await apiFetch('/api/admin/featured-programs', {
      method: 'POST',
      authScope: 'staff',
      body: JSON.stringify({
        title,
        tagline,
        description,
        targetAudience,
        activityFormat,
        coverMediaId: coverMediaId ? Number(coverMediaId) : null,
      }),
    });
    setTitle('');
    setTagline('');
    setDescription('');
    setCoverMediaId('');
    onAction('Program Budaya Unggulan baru ditambahkan.');
    await loadData();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#B8860B]" />
          <div>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">CMS Program Budaya Unggulan</h2>
            <p className="text-xs text-[#636675]">
              Kelola inisiatif budaya seperti Behind The Culture, Sedapnya Warisanku, dan Budaya Masuk Sekolah.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <input
            type="text"
            required
            placeholder="Nama Program Budaya *"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
          <input
            type="text"
            placeholder="Tagline Program"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            className="px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
          <input
            type="text"
            placeholder="Target Sasaran"
            value={targetAudience}
            onChange={(e) => setTargetAudience(e.target.value)}
            className="px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
          <select
            value={coverMediaId}
            onChange={(e) => setCoverMediaId(e.target.value)}
            className="px-3 py-2 border border-[#E4E6EC] rounded-xl bg-white"
          >
            <option value="">-- Pilih Gambar Sampul (Opsional) --</option>
            {media.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>
        <textarea
          rows={2}
          placeholder="Deskripsi singkat program budaya..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Tambah Program Unggulan
        </button>
      </form>

      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 shadow-sm">
        <h3 className="font-display text-lg font-bold text-[#1A1A24]">Daftar Program Unggulan ({programs.length})</h3>
        <div className="divide-y divide-[#E4E6EC] text-xs">
          {programs.map((fp) => (
            <div key={fp.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-xl">
                <p className="font-bold text-[#1A1A24]">
                  {fp.title} <span className="font-normal text-[#636675]">({fp.tagline})</span>
                </p>
                <p className="text-[#4B4E5C] mt-0.5 line-clamp-2">{fp.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/featured-programs/${fp.id}`, {
                      method: 'PATCH',
                      authScope: 'staff',
                      body: JSON.stringify({ isActive: !fp.isActive }),
                    });
                    loadData();
                  }}
                  className={`px-3 py-1 rounded-lg font-semibold border cursor-pointer ${
                    fp.isActive ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {fp.isActive ? 'Tayang' : 'Disembunyikan'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/featured-programs/${fp.id}`, {
                      method: 'DELETE',
                      authScope: 'staff',
                    });
                    onAction(`Program "${fp.title}" dihapus.`);
                    loadData();
                  }}
                  className="px-2.5 py-1 text-red-700 border border-red-200 rounded-lg cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TestimonialsCmsPanel({ onAction }: { onAction: (msg: string) => void }) {
  const [items, setItems] = useState<TestimonialItem[]>([]);
  const [personName, setPersonName] = useState('');
  const [roleOrBatch, setRoleOrBatch] = useState('Duta Pelajar Berbudaya Indonesia');
  const [province, setProvince] = useState('');
  const [quote, setQuote] = useState('');

  const loadData = async () => {
    const res = await apiFetch<{ testimonials: TestimonialItem[] }>('/api/admin/testimonials', { authScope: 'staff' });
    setItems(res.testimonials || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!personName.trim() || !quote.trim()) return;
    await apiFetch('/api/admin/testimonials', {
      method: 'POST',
      authScope: 'staff',
      body: JSON.stringify({ personName, roleOrBatch, province: province || 'Indonesia', quote }),
    });
    setPersonName('');
    setProvince('');
    setQuote('');
    onAction('Testimoni alumni baru ditambahkan.');
    await loadData();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Quote className="w-5 h-5 text-[#B8860B]" />
          <div>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">CMS Testimoni Alumni &amp; Delegasi</h2>
            <p className="text-xs text-[#636675]">Kutipan resmi alumni DPBI yang tampil di halaman beranda publik.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input
            type="text"
            required
            placeholder="Nama Alumni *"
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
            className="px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
          <input
            type="text"
            placeholder="Peran / Angkatan"
            value={roleOrBatch}
            onChange={(e) => setRoleOrBatch(e.target.value)}
            className="px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
          <input
            type="text"
            placeholder="Asal Provinsi"
            value={province}
            onChange={(e) => setProvince(e.target.value)}
            className="px-3 py-2 border border-[#E4E6EC] rounded-xl"
          />
        </div>
        <textarea
          rows={2}
          required
          placeholder="Kutipan pengalaman atau pesan inspiratif alumni *"
          value={quote}
          onChange={(e) => setQuote(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Tambah Testimoni
        </button>
      </form>

      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 shadow-sm">
        <h3 className="font-display text-lg font-bold text-[#1A1A24]">Daftar Testimoni ({items.length})</h3>
        <div className="divide-y divide-[#E4E6EC] text-xs">
          {items.map((t) => (
            <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-xl">
                <p className="font-bold text-[#1A1A24]">
                  {t.personName} · <span className="font-normal text-[#636675]">{t.roleOrBatch} ({t.province})</span>
                </p>
                <p className="text-[#4B4E5C] italic mt-0.5">&ldquo;{t.quote}&rdquo;</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/testimonials/${t.id}`, {
                      method: 'PATCH',
                      authScope: 'staff',
                      body: JSON.stringify({ isPublished: !t.isPublished }),
                    });
                    loadData();
                  }}
                  className={`px-3 py-1 rounded-lg font-semibold border cursor-pointer ${
                    t.isPublished ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {t.isPublished ? 'Tayang' : 'Disembunyikan'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/testimonials/${t.id}`, {
                      method: 'DELETE',
                      authScope: 'staff',
                    });
                    onAction(`Testimoni ${t.personName} dihapus.`);
                    loadData();
                  }}
                  className="px-2.5 py-1 text-red-700 border border-red-200 rounded-lg cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
