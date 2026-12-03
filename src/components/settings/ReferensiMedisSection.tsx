import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw, Save, Upload } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  guessContextFromFilename,
  parseWhoLmsGrid,
  readWhoLmsFileToGrid,
  type WhoFallbackContext,
  type WhoImportParseResult,
} from '../../lib/excel/who-lms-import';
import type { KbmRuleRow, ReferensiStatusResponse } from '../../lib/types';
import { AlertBanner, Button, SurfaceCard } from '../ui/Primitives';

export function ReferensiMedisSection() {
  const [status, setStatus] = useState<ReferensiStatusResponse | null>(null);
  const [kbmEdits, setKbmEdits] = useState<KbmRuleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKbm, setSavingKbm] = useState(false);
  const [importingLms, setImportingLms] = useState(false);
  const [syncingOfficial, setSyncingOfficial] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [rawGrid, setRawGrid] = useState<string[][] | null>(null);
  const [selectedFilename, setSelectedFilename] = useState('');
  const [whoContext, setWhoContext] = useState<WhoFallbackContext>({
    indikator: 'bbu',
    jenis_kelamin: 'L',
  });
  const [parsedResult, setParsedResult] = useState<WhoImportParseResult | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ReferensiStatusResponse>('/api/referensi/status');
      setStatus(res);
      setKbmEdits(res.kbmRules);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat referensi medis.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleDownloadCsvGuide = () => {
    const headerOnly = 'indikator,jenis_kelamin,acuan,nilai_acuan,L,M,S\n';
    const blob = new Blob([headerOnly], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template_who_lms_resmi.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!file) return;

    try {
      const grid = await readWhoLmsFileToGrid(file);
      const guessed = guessContextFromFilename(file.name);
      const nextCtx: WhoFallbackContext = {
        indikator: guessed.indikator ?? whoContext.indikator,
        jenis_kelamin: guessed.jenis_kelamin ?? whoContext.jenis_kelamin,
      };
      setRawGrid(grid);
      setSelectedFilename(file.name);
      setWhoContext(nextCtx);
      setParsedResult(parseWhoLmsGrid(grid, nextCtx, file.name));
    } catch {
      setRawGrid(null);
      setParsedResult(null);
      setErrorMsg('Gagal membaca file. Pastikan file berformat .xlsx atau .csv yang valid.');
    } finally {
      e.target.value = '';
    }
  };

  const handleContextChange = (patch: Partial<WhoFallbackContext>) => {
    const nextCtx = { ...whoContext, ...patch };
    setWhoContext(nextCtx);
    if (rawGrid) {
      setParsedResult(parseWhoLmsGrid(rawGrid, nextCtx, selectedFilename));
    }
  };

  const handleImportWhoLms = async () => {
    if (!parsedResult || parsedResult.rows.length === 0) return;
    setImportingLms(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ importedCount: number; recalculatedCount?: number }>(
        '/api/referensi/who-lms/import',
        {
          method: 'POST',
          body: JSON.stringify({ rows: parsedResult.rows }),
        }
      );
      setRawGrid(null);
      setSelectedFilename('');
      setParsedResult(null);
      const recalcText =
        res.recalculatedCount && res.recalculatedCount > 0
          ? ` (${res.recalculatedCount} riwayat penimbangan balita otomatis dihitung ulang).`
          : '.';
      setSuccessMsg(`${res.importedCount} baris data WHO LMS berhasil diimpor ke database${recalcText}`);
      await loadStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengimpor data WHO LMS.');
    } finally {
      setImportingLms(false);
    }
  };

  const handleSyncOfficialWho = async () => {
    setSyncingOfficial(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ importedCount: number; recalculatedCount?: number }>(
        '/api/referensi/who-lms/sync-official',
        { method: 'POST' }
      );
      const recalcText =
        res.recalculatedCount && res.recalculatedCount > 0
          ? ` (${res.recalculatedCount} riwayat penimbangan balita otomatis dihitung ulang).`
          : '.';
      setSuccessMsg(
        `Berhasil mengambil & menyimpan ${res.importedCount} titik standar WHO resmi (BB/U, TB/U, BB/TB Laki-laki & Perempuan 0–60 bulan)${recalcText}`
      );
      await loadStatus();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil data standar resmi WHO. Anda tetap dapat mengunggah file .xlsx/.csv secara manual.'
      );
    } finally {
      setSyncingOfficial(false);
    }
  };

  const handleSaveKbm = async () => {
    setSavingKbm(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ kbmRules: KbmRuleRow[] }>('/api/referensi/kbm-rules', {
        method: 'PUT',
        body: JSON.stringify({ rules: kbmEdits }),
      });
      setKbmEdits(res.kbmRules);
      setSuccessMsg('Aturan KBM (Kenaikan Berat Badan Minimal) berhasil diperbarui.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan aturan KBM.');
    } finally {
      setSavingKbm(false);
    }
  };

  return (
    <div className="space-y-6 pt-4 border-t border-primary-100">
      <div className="space-y-1">
        <h2 className="font-display font-bold text-2xl text-slate-900">
          Referensi Medis (WHO LMS &amp; KBM)
        </h2>
        <p className="text-base text-slate-600">
          Kelola tabel acuan z-score WHO Child Growth Standards dan aturan Kenaikan Berat Badan
          Minimal (KBM). <strong>VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata.</strong>
        </p>
      </div>

      {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
      {successMsg && <AlertBanner tone="normal" message={successMsg} />}

      {/* Impor WHO LMS Resmi */}
      <SurfaceCard className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg text-slate-900">
              Dataset WHO LMS (BB/U, TB/U, BB/TB)
            </h3>
            <p className="text-sm text-slate-600 tabular-nums">
              Status saat ini:{' '}
              <strong>{loading ? '...' : `${status?.whoLmsCount ?? 0} baris`}</strong> tersimpan di
              tabel <code className="font-mono text-xs">who_lms</code>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              loading={syncingOfficial}
              onClick={handleSyncOfficialWho}
            >
              <RefreshCw className="w-4 h-4" />
              <span>Ambil Otomatis dari WHO (Lengkap 0–60 Bln)</span>
            </Button>
            <Button type="button" variant="outline" onClick={handleDownloadCsvGuide}>
              <Download className="w-4 h-4" />
              <span>Unduh Header CSV</span>
            </Button>
          </div>
        </div>

        {status?.whoLmsBreakdown && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { label: 'BB/U (Laki-laki)', count: status.whoLmsBreakdown.bbu_L },
              { label: 'BB/U (Perempuan)', count: status.whoLmsBreakdown.bbu_P },
              { label: 'TB/U (Laki-laki)', count: status.whoLmsBreakdown.tbu_L },
              { label: 'TB/U (Perempuan)', count: status.whoLmsBreakdown.tbu_P },
              { label: 'BB/TB (Laki-laki)', count: status.whoLmsBreakdown.bbtb_L },
              { label: 'BB/TB (Perempuan)', count: status.whoLmsBreakdown.bbtb_P },
            ].map((slot) => (
              <div
                key={slot.label}
                className={`rounded-xl border px-3 py-2 text-xs tabular-nums ${
                  slot.count > 0
                    ? 'border-clinical-normal-border bg-clinical-normal-bg/50 text-slate-800'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <p className="font-semibold truncate">{slot.label}</p>
                <p className="mt-0.5 font-mono">
                  {slot.count > 0 ? `${slot.count} titik` : 'Belum ada'}
                </p>
              </div>
            ))}
          </div>
        )}

        <p className="text-sm text-slate-600 leading-relaxed">
          Anda dapat mengimpor langsung file <strong>Excel (.xlsx) resmi dari situs WHO</strong>{' '}
          (<em>Weight-for-age</em>, <em>Length/height-for-age</em>,{' '}
          <em>Weight-for-length/height</em> yang memuat kolom Month/Day/Length/Height, L, M, S)
          maupun file <strong>CSV</strong> berkolom{' '}
          <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
            indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S
          </code>
          . (File PDF tidak didukung langsung karena rawan pergeseran angka desimal).
        </p>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-primary-200 bg-primary-50/70 text-primary-700 font-semibold text-sm hover:bg-primary-100 cursor-pointer">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Pilih File Excel WHO (.xlsx) / CSV</span>
            <input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={handleFileChange}
            />
          </label>

          {parsedResult && parsedResult.rows.length > 0 && (
            <Button type="button" loading={importingLms} onClick={handleImportWhoLms}>
              <Upload className="w-4 h-4" />
              <span>Impor {parsedResult.rows.length} Baris ke Database</span>
            </Button>
          )}
        </div>

        {selectedFilename && (
          <p className="text-xs text-slate-500">
            File dipilih: <strong className="text-slate-700">{selectedFilename}</strong>
          </p>
        )}

        {parsedResult?.needsContextSelection && (
          <div className="rounded-xl border border-primary-200 bg-primary-50/50 p-4 space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              Format tabel WHO terdeteksi — pastikan Indikator dan Jenis Kelamin sesuai isi file:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span className="block font-medium text-slate-700">Indikator Pertumbuhan</span>
                <select
                  value={whoContext.indikator}
                  onChange={(e) =>
                    handleContextChange({
                      indikator: e.target.value as WhoFallbackContext['indikator'],
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="bbu">BB/U (Weight-for-age)</option>
                  <option value="tbu">TB/U atau PB/U (Length/Height-for-age)</option>
                  <option value="bbtb">BB/TB atau BB/PB (Weight-for-length/height)</option>
                </select>
              </label>

              <label className="space-y-1 text-sm">
                <span className="block font-medium text-slate-700">Jenis Kelamin</span>
                <select
                  value={whoContext.jenis_kelamin}
                  onChange={(e) =>
                    handleContextChange({
                      jenis_kelamin: e.target.value as WhoFallbackContext['jenis_kelamin'],
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="L">Laki-laki (Boys)</option>
                  <option value="P">Perempuan (Girls)</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {parsedResult && parsedResult.errors.length > 0 && (
          <div className="rounded-xl border border-clinical-warning-border bg-clinical-warning-bg p-3.5 text-sm text-amber-950 space-y-1">
            <p className="font-semibold">Ditemukan {parsedResult.errors.length} baris tidak valid:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {parsedResult.errors.slice(0, 5).map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </SurfaceCard>

      {/* Tabel Aturan KBM */}
      <SurfaceCard className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg text-slate-900">
              Aturan Kenaikan Berat Badan Minimal (KBM)
            </h3>
            <p className="text-sm text-slate-600">
              Satuan dalam gram per bulan umur anak (0–60 bulan).{' '}
              <span className="font-medium">VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata.</span>
            </p>
          </div>
          <Button type="button" loading={savingKbm} onClick={handleSaveKbm}>
            <Save className="w-4 h-4" />
            <span>Simpan Aturan KBM</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 max-h-[360px] overflow-y-auto pr-1">
          {kbmEdits.map((row) => (
            <label
              key={row.umur_bulan}
              className="p-3 rounded-xl border border-slate-200 bg-white space-y-1 text-sm"
            >
              <span className="block text-xs font-semibold text-slate-600">
                Umur {row.umur_bulan} bln
              </span>
              <input
                type="number"
                min={0}
                max={3000}
                step={50}
                value={row.kbm_gram}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setKbmEdits((prev) =>
                    prev.map((item) =>
                      item.umur_bulan === row.umur_bulan ? { ...item, kbm_gram: val } : item
                    )
                  );
                }}
                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 font-mono text-sm tabular-nums text-slate-900"
              />
            </label>
          ))}
        </div>
      </SurfaceCard>
    </div>
  );
}
