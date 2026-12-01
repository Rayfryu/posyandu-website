import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Megaphone,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import type { JenisPengumuman, PengumumanRecord } from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';
import {
  JENIS_PENGUMUMAN_LABELS,
  JENIS_PENGUMUMAN_VALUES,
} from '../../lib/validators/fase7';

export function PengumumanPage() {
  const [items, setItems] = useState<PengumumanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [jenisFilter, setJenisFilter] = useState<'semua' | JenisPengumuman>('semua');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modal Form Pengumuman
  const [editingItem, setEditingItem] = useState<Partial<PengumumanRecord> | null>(null);
  const [judul, setJudul] = useState('');
  const [isi, setIsi] = useState('');
  const [jenis, setJenis] = useState<JenisPengumuman>('kegiatan');
  const [tanggalKegiatan, setTanggalKegiatan] = useState('');
  const [tampilSampai, setTampilSampai] = useState('');
  const [saving, setSaving] = useState(false);

  const loadPengumuman = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ items: PengumumanRecord[] }>('/api/pengumuman');
      setItems(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat pengumuman & jadwal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPengumuman();
  }, [loadPengumuman]);

  const filteredItems = useMemo(
    () => items.filter((p) => jenisFilter === 'semua' || p.jenis === jenisFilter),
    [items, jenisFilter]
  );

  const openEditor = (row?: PengumumanRecord) => {
    if (row) {
      setEditingItem(row);
      setJudul(row.judul);
      setIsi(row.isi);
      setJenis(row.jenis);
      setTanggalKegiatan(row.tanggal_kegiatan ?? '');
      setTampilSampai(row.tampil_sampai ?? '');
    } else {
      setEditingItem({});
      setJudul('');
      setIsi('');
      setJenis('kegiatan');
      setTanggalKegiatan(new Date().toISOString().slice(0, 10));
      setTampilSampai('');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const payload = {
        judul,
        isi,
        jenis,
        tanggal_kegiatan: tanggalKegiatan || null,
        tampil_sampai: tampilSampai || null,
      };
      if (editingItem?.id) {
        await apiFetch(`/api/pengumuman/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNoticeMsg('Pengumuman / jadwal berhasil diperbarui.');
      } else {
        await apiFetch('/api/pengumuman', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNoticeMsg('Pengumuman / jadwal baru berhasil diterbitkan.');
      }
      setEditingItem(null);
      await loadPengumuman();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch(`/api/pengumuman/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNoticeMsg('Pengumuman berhasil dihapus.');
      await loadPengumuman();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus pengumuman.');
    }
  };

  return (
    <StaffLayout pageTitle="Jadwal & Pengumuman">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Jadwal Posyandu & Pengumuman
            </h2>
            <p className="text-base text-slate-600">
              Atur jadwal kegiatan Posyandu berikutnya, jadwal PMT, dan informasi untuk orang tua.
            </p>
          </div>
          <Button type="button" size="lg" onClick={() => openEditor()}>
            <Plus className="w-5 h-5" />
            <span>Buat Pengumuman</span>
          </Button>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {noticeMsg && <AlertBanner tone="normal" message={noticeMsg} />}

        <SurfaceCard className="p-3 lg:p-4">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-50 rounded-xl border border-slate-200 w-fit">
            <button
              type="button"
              onClick={() => setJenisFilter('semua')}
              className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                jenisFilter === 'semua'
                  ? 'bg-white text-primary-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({items.length})
            </button>
            {JENIS_PENGUMUMAN_VALUES.map((j) => (
              <button
                key={j}
                type="button"
                onClick={() => setJenisFilter(j)}
                className={`min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  jenisFilter === j
                    ? 'bg-white text-primary-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {JENIS_PENGUMUMAN_LABELS[j]}
              </button>
            ))}
          </div>
        </SurfaceCard>

        {loading && items.length === 0 ? (
          <SurfaceCard className="p-6 space-y-3">
            <div className="h-8 w-56 rounded-lg bg-primary-50 animate-pulse" />
            <div className="h-24 rounded-xl bg-primary-50/70 animate-pulse" />
          </SurfaceCard>
        ) : filteredItems.length === 0 ? (
          <SurfaceCard className="p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto">
              <Megaphone className="w-6 h-6" />
            </div>
            <h3 className="font-display font-bold text-lg text-slate-900">
              Belum Ada Pengumuman atau Jadwal
            </h3>
            <p className="text-base text-slate-600 max-w-md mx-auto">
              Buat pengumuman jadwal Posyandu berikutnya agar langsung tampil di halaman Orang Tua.
            </p>
            <div>
              <Button type="button" onClick={() => openEditor()}>
                <Plus className="w-4 h-4" />
                <span>Buat Pengumuman Pertama</span>
              </Button>
            </div>
          </SurfaceCard>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((p) => (
              <SurfaceCard key={p.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                    <span className="font-semibold text-primary-700">
                      {JENIS_PENGUMUMAN_LABELS[p.jenis]}
                    </span>
                    {p.tanggal_kegiatan && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <CalendarDays className="w-3.5 h-3.5 text-primary-600" />
                          <span>
                            Kegiatan: {formatTanggalIndonesia(p.tanggal_kegiatan, 'EEEE, d MMM yyyy')}
                          </span>
                        </span>
                      </>
                    )}
                    {p.tampil_sampai && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Tampil s.d. {formatTanggalIndonesia(p.tampil_sampai, 'd MMM yyyy')}
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="font-display font-bold text-lg text-slate-900">{p.judul}</h3>
                  <p className="text-base text-slate-700 leading-relaxed whitespace-pre-line">
                    {p.isi}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button type="button" variant="outline" onClick={() => openEditor(p)}>
                    <Pencil className="w-4 h-4" />
                    <span>Ubah</span>
                  </Button>
                  {confirmDeleteId === p.id ? (
                    <Button type="button" variant="danger" onClick={() => handleDelete(p.id)}>
                      <span>Konfirmasi</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setConfirmDeleteId(p.id)}
                    >
                      <Trash2 className="w-4 h-4 text-clinical-danger" />
                      <span>Hapus</span>
                    </Button>
                  )}
                </div>
              </SurfaceCard>
            ))}
          </div>
        )}
      </div>

      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-pengumuman-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <SurfaceCard className="w-full max-w-xl p-6 sm:p-8 my-auto space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h3 id="edit-pengumuman-title" className="font-display font-bold text-xl text-slate-900">
                {editingItem.id ? 'Ubah Pengumuman / Jadwal' : 'Buat Pengumuman / Jadwal'}
              </h3>
              <button
                type="button"
                aria-label="Tutup form pengumuman"
                onClick={() => setEditingItem(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <FormField label="Jenis Pengumuman" htmlFor="pg-jenis" required>
                <select
                  id="pg-jenis"
                  value={jenis}
                  onChange={(e) => setJenis(e.target.value as JenisPengumuman)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  {JENIS_PENGUMUMAN_VALUES.map((j) => (
                    <option key={j} value={j}>
                      {JENIS_PENGUMUMAN_LABELS[j]}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Judul" htmlFor="pg-judul" required>
                <Input
                  id="pg-judul"
                  required
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Contoh: Jadwal Posyandu Bulan Desember 2026"
                />
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Tanggal Kegiatan (Opsional)" htmlFor="pg-tgl">
                  <Input
                    id="pg-tgl"
                    type="date"
                    value={tanggalKegiatan}
                    onChange={(e) => setTanggalKegiatan(e.target.value)}
                  />
                </FormField>
                <FormField label="Tampil Sampai Tanggal (Opsional)" htmlFor="pg-sampai">
                  <Input
                    id="pg-sampai"
                    type="date"
                    value={tampilSampai}
                    onChange={(e) => setTampilSampai(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Isi Pengumuman" htmlFor="pg-isi" required>
                <textarea
                  id="pg-isi"
                  required
                  rows={4}
                  value={isi}
                  onChange={(e) => setIsi(e.target.value)}
                  placeholder="Tuliskan waktu, tempat, perlengkapan yang dibawa, atau menu PMT..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                />
              </FormField>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                  Batal
                </Button>
                <Button type="submit" size="lg" loading={saving}>
                  <Save className="w-4 h-4" />
                  <span>Simpan Pengumuman</span>
                </Button>
              </div>
            </form>
          </SurfaceCard>
        </div>
      )}
    </StaffLayout>
  );
}
