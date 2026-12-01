import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  FilePlus2,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../../components/ui/Primitives';
import { SimpleMarkdown } from '../../components/ui/SimpleMarkdown';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import type { ArtikelRecord, KategoriArtikel } from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import {
  KATEGORI_ARTIKEL_LABELS,
  KATEGORI_ARTIKEL_VALUES,
} from '../../lib/validators/fase7';

export function ArtikelPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'admin' || user?.role === 'bidan';

  const [items, setItems] = useState<ArtikelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [kategoriFilter, setKategoriFilter] = useState<'semua' | KategoriArtikel>('semua');
  const [searchInput, setSearchInput] = useState('');
  const [readingItem, setReadingItem] = useState<ArtikelRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Modal Form Artikel
  const [editingItem, setEditingItem] = useState<Partial<ArtikelRecord> | null>(null);
  const [judul, setJudul] = useState('');
  const [slug, setSlug] = useState('');
  const [kategori, setKategori] = useState<KategoriArtikel>('gizi');
  const [isi, setIsi] = useState('');
  const [terbit, setTerbit] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ items: ArtikelRecord[] }>('/api/artikel');
      setItems(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat artikel penyuluhan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  const filteredItems = useMemo(() => {
    const ql = searchInput.trim().toLowerCase();
    return items.filter((a) => {
      if (kategoriFilter !== 'semua' && a.kategori !== kategoriFilter) return false;
      if (ql && !a.judul.toLowerCase().includes(ql) && !a.isi.toLowerCase().includes(ql)) {
        return false;
      }
      return true;
    });
  }, [items, kategoriFilter, searchInput]);

  const openEditor = (art?: ArtikelRecord) => {
    setPreviewMode(false);
    if (art) {
      setEditingItem(art);
      setJudul(art.judul);
      setSlug(art.slug);
      setKategori(art.kategori);
      setIsi(art.isi);
      setTerbit(art.terbit);
    } else {
      setEditingItem({});
      setJudul('');
      setSlug('');
      setKategori('gizi');
      setIsi('# Judul Materi\n\nTuliskan poin penyuluhan yang mudah dipahami orang tua.\n\n- Poin pertama\n- Poin kedua');
      setTerbit(true);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      if (editingItem?.id) {
        await apiFetch(`/api/artikel/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify({ judul, slug, kategori, isi, terbit }),
        });
        setNoticeMsg('Artikel penyuluhan berhasil diperbarui.');
      } else {
        await apiFetch('/api/artikel', {
          method: 'POST',
          body: JSON.stringify({ judul, slug, kategori, isi, terbit }),
        });
        setNoticeMsg('Artikel penyuluhan baru berhasil ditambahkan.');
      }
      setEditingItem(null);
      await loadArticles();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan artikel.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch(`/api/artikel/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNoticeMsg('Artikel berhasil dihapus.');
      await loadArticles();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus artikel.');
    }
  };

  const handleSeedContoh = async () => {
    setSeeding(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/artikel/seed-contoh', { method: 'POST' });
      setNoticeMsg('5 contoh artikel edukasi Posyandu berhasil dimuat.');
      await loadArticles();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat contoh artikel.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <StaffLayout pageTitle="Artikel Penyuluhan">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Pustaka Artikel Penyuluhan
            </h2>
            <p className="text-base text-slate-600">
              Materi edukasi gizi, ASI, MPASI, dan imunisasi untuk panduan Meja 4 dan Portal Orang
              Tua.
            </p>
          </div>
          {canManage && (
            <Button type="button" size="lg" onClick={() => openEditor()}>
              <Plus className="w-5 h-5" />
              <span>Tulis Artikel Baru</span>
            </Button>
          )}
        </div>

        {!canManage && (
          <AlertBanner
            tone="info"
            message="Anda dapat membaca dan memakai artikel terbit untuk penyuluhan di Meja 4. Pengelolaan isi artikel hanya dilakukan oleh Bidan atau Admin."
          />
        )}

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {noticeMsg && <AlertBanner tone="normal" message={noticeMsg} />}

        <SurfaceCard className="p-4 lg:p-5 space-y-4">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari judul atau isi artikel..."
              className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-50 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setKategoriFilter('semua')}
              className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                kategoriFilter === 'semua'
                  ? 'bg-white text-primary-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Kategori
            </button>
            {KATEGORI_ARTIKEL_VALUES.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKategoriFilter(k)}
                className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  kategoriFilter === k
                    ? 'bg-white text-primary-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {KATEGORI_ARTIKEL_LABELS[k]}
              </button>
            ))}
          </div>
        </SurfaceCard>

        {loading && items.length === 0 ? (
          <SurfaceCard className="p-6 space-y-3">
            <div className="h-8 w-56 rounded-lg bg-primary-50 animate-pulse" />
            <div className="h-24 rounded-xl bg-primary-50/70 animate-pulse" />
          </SurfaceCard>
        ) : items.length === 0 ? (
          <SurfaceCard className="p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto">
              <BookOpen className="w-6 h-6" />
            </div>
            <h3 className="font-display font-bold text-lg text-slate-900">
              Belum Ada Artikel Penyuluhan
            </h3>
            <p className="text-base text-slate-600 max-w-md mx-auto">
              Tambahkan artikel edukasi agar otomatis direkomendasikan di Meja 4 dan tampil di
              portal orang tua.
            </p>
            {canManage && (
              <div className="flex flex-wrap justify-center gap-3">
                <Button type="button" variant="secondary" loading={seeding} onClick={handleSeedContoh}>
                  <FilePlus2 className="w-4 h-4" />
                  <span>Muat 5 Contoh Artikel Awal</span>
                </Button>
                <Button type="button" onClick={() => openEditor()}>
                  <Plus className="w-4 h-4" />
                  <span>Tulis Artikel Sendiri</span>
                </Button>
              </div>
            )}
          </SurfaceCard>
        ) : filteredItems.length === 0 ? (
          <SurfaceCard className="p-8 text-center">
            <p className="text-base text-slate-600">Tidak ada artikel yang sesuai filter pencarian.</p>
          </SurfaceCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredItems.map((art) => (
              <SurfaceCard key={art.id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-primary-700">
                      {KATEGORI_ARTIKEL_LABELS[art.kategori]}
                    </span>
                    <span className="tabular-nums">
                      {art.terbit ? 'Terbit' : 'Draft'} ·{' '}
                      {formatTanggalIndonesia(art.updated_at.slice(0, 10), 'd MMM yyyy')}
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-slate-900">{art.judul}</h3>
                  <p className="text-sm text-slate-600 line-clamp-3">
                    {art.isi.replace(/[#>*_-]/g, '').slice(0, 180)}...
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <Button type="button" variant="outline" onClick={() => setReadingItem(art)}>
                    <Eye className="w-4 h-4" />
                    <span>Baca Materi</span>
                  </Button>

                  {canManage && (
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="outline" onClick={() => openEditor(art)}>
                        <Pencil className="w-4 h-4" />
                        <span>Ubah</span>
                      </Button>
                      {confirmDeleteId === art.id ? (
                        <Button
                          type="button"
                          variant="danger"
                          onClick={() => handleDelete(art.id)}
                        >
                          <span>Konfirmasi Hapus</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setConfirmDeleteId(art.id)}
                        >
                          <Trash2 className="w-4 h-4 text-clinical-danger" />
                          <span>Hapus</span>
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </SurfaceCard>
            ))}
          </div>
        )}
      </div>

      {/* Modal Baca Artikel */}
      {readingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="baca-artikel-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <SurfaceCard className="w-full max-w-2xl p-6 sm:p-8 my-auto max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-primary-700">
                  {KATEGORI_ARTIKEL_LABELS[readingItem.kategori]} ·{' '}
                  {readingItem.terbit ? 'Terbit' : 'Draft'}
                </p>
                <h3 id="baca-artikel-title" className="font-display font-bold text-2xl text-slate-900">
                  {readingItem.judul}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup artikel"
                onClick={() => setReadingItem(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <SimpleMarkdown content={readingItem.isi} />
            <div className="flex justify-end pt-4 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setReadingItem(null)}>
                Tutup
              </Button>
            </div>
          </SurfaceCard>
        </div>
      )}

      {/* Modal Editor Artikel */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-artikel-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <SurfaceCard className="w-full max-w-3xl p-6 sm:p-8 my-auto max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h3 id="edit-artikel-title" className="font-display font-bold text-xl text-slate-900">
                {editingItem.id ? 'Ubah Artikel Penyuluhan' : 'Tulis Artikel Penyuluhan'}
              </h3>
              <button
                type="button"
                aria-label="Tutup editor artikel"
                onClick={() => setEditingItem(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <FormField label="Judul Artikel" htmlFor="art-judul" required>
                <Input
                  id="art-judul"
                  required
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Contoh: MPASI Kaya Protein Hewani untuk Cegah Stunting"
                />
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Kategori" htmlFor="art-kat" required>
                  <select
                    id="art-kat"
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value as KategoriArtikel)}
                    className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    {KATEGORI_ARTIKEL_VALUES.map((k) => (
                      <option key={k} value={k}>
                        {KATEGORI_ARTIKEL_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Slug URL (Opsional)" htmlFor="art-slug" hint="Otomatis dari judul jika dikosongkan">
                  <Input
                    id="art-slug"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="mpasi-protein-hewani"
                  />
                </FormField>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="art-isi" className="text-base font-medium text-slate-800">
                    Isi Artikel (Markdown) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setPreviewMode((v) => !v)}
                    className="text-sm font-semibold text-primary-700 hover:underline cursor-pointer"
                  >
                    {previewMode ? 'Kembali ke Editor' : 'Pratinjau Hasil'}
                  </button>
                </div>

                {previewMode ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 min-h-[220px]">
                    <SimpleMarkdown content={isi} />
                  </div>
                ) : (
                  <textarea
                    id="art-isi"
                    required
                    rows={10}
                    value={isi}
                    onChange={(e) => setIsi(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  />
                )}
              </div>

              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={terbit}
                  onChange={(e) => setTerbit(e.target.checked)}
                  className="w-5 h-5 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                />
                <span className="font-medium text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-clinical-normal" />
                  <span>Terbitkan sekarang (tampil di rekomendasi Meja 4 & Portal Orang Tua)</span>
                </span>
              </label>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                  Batal
                </Button>
                <Button type="submit" size="lg" loading={saving}>
                  <Save className="w-4 h-4" />
                  <span>Simpan Artikel</span>
                </Button>
              </div>
            </form>
          </SurfaceCard>
        </div>
      )}
    </StaffLayout>
  );
}
