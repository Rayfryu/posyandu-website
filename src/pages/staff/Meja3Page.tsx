import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Baby, LineChart, Search } from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { AlertBanner, SurfaceCard } from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { formatUmurLengkap } from '../../lib/health';
import type { SasaranRecord } from '../../lib/types';
import { maskNik } from '../../lib/validators/auth';

export function Meja3Page() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [items, setItems] = useState<SasaranRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput), 220);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadBalita = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        kategori: 'balita',
        status: 'aktif',
        q: debouncedQuery,
      });
      const res = await apiFetch<{ items: SasaranRecord[] }>(`/api/sasaran?${params.toString()}`);
      setItems(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar balita untuk KMS.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery]);

  useEffect(() => {
    void loadBalita();
  }, [loadBalita]);

  return (
    <StaffLayout pageTitle="Meja 3 · KMS Digital">
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="font-display font-bold text-2xl text-slate-900">
            Meja 3 · Pencatatan & Grafik KMS Digital
          </h2>
          <p className="text-base text-slate-600">
            Pilih nama balita untuk melihat grafik kurva pertumbuhan KMS, status N/T, dan riwayat
            penimbangan lengkap.
          </p>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        <SurfaceCard className="p-4">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama balita, nama ibu, atau NIK..."
              className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            />
          </div>
        </SurfaceCard>

        {loading ? (
          <SurfaceCard className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-primary-50/60 animate-pulse" />
            ))}
          </SurfaceCard>
        ) : items.length === 0 ? (
          <SurfaceCard className="p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-primary-50 text-primary-600 flex items-center justify-center mx-auto">
              <Baby className="w-6 h-6" />
            </div>
            <p className="font-semibold text-base text-slate-900">Belum ada balita yang cocok</p>
            <p className="text-sm text-slate-600">
              Coba ubah kata kunci pencarian atau tambahkan sasaran balita di Data Sasaran.
            </p>
          </SurfaceCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {items.map((child) => (
              <SurfaceCard key={child.id} className="p-5 flex items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <p className="font-display font-bold text-lg text-slate-900 truncate">
                    {child.nama}
                  </p>
                  <p className="text-sm text-slate-600">
                    {child.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'} · Umur{' '}
                    {formatUmurLengkap(child.tgl_lahir)} · RT {child.rt}/RW {child.rw}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    NIK {maskNik(child.nik)}
                    {child.balita_detail?.nama_ibu ? ` · Ibu: ${child.balita_detail.nama_ibu}` : ''}
                  </p>
                </div>

                <Link
                  to={`/kms/${child.id}`}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-primary-500 text-white font-semibold text-sm hover:bg-primary-600 transition-colors whitespace-nowrap shrink-0"
                >
                  <LineChart className="w-4 h-4" />
                  <span>Lihat KMS</span>
                </Link>
              </SurfaceCard>
            ))}
          </div>
        )}
      </div>
    </StaffLayout>
  );
}
