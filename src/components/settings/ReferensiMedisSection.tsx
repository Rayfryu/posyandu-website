import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Save, Upload } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { KbmRuleRow, ReferensiStatusResponse } from '../../lib/types';
import { AlertBanner, Button, SurfaceCard } from '../ui/Primitives';

interface ParsedLmsRow {
  indikator: 'bbu' | 'tbu' | 'bbtb';
  jenis_kelamin: 'L' | 'P';
  acuan: 'umur_bulan' | 'tinggi_cm';
  nilai_acuan: number;
  L: number;
  M: number;
  S: number;
}

function parseWhoLmsCsv(text: string): { rows: ParsedLmsRow[]; errors: string[] } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { rows: [], errors: ['File CSV kosong atau tidak memiliki baris data.'] };
  }

  const header = lines[0].split(/[,;]/).map((h) => h.trim().toLowerCase());
  const idxOf = (name: string) => header.indexOf(name.toLowerCase());

  const iIndikator = idxOf('indikator');
  const iJk = idxOf('jenis_kelamin');
  const iAcuan = idxOf('acuan');
  const iNilai = idxOf('nilai_acuan');
  const iL = idxOf('l');
  const iM = idxOf('m');
  const iS = idxOf('s');

  if ([iIndikator, iJk, iAcuan, iNilai, iL, iM, iS].some((i) => i === -1)) {
    return {
      rows: [],
      errors: [
        'Header CSV wajib memuat kolom: indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S',
      ],
    };
  }

  const rows: ParsedLmsRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(/[,;]/).map((c) => c.trim());
    const indikator = cols[iIndikator] as ParsedLmsRow['indikator'];
    const jenis_kelamin = cols[iJk]?.toUpperCase() as ParsedLmsRow['jenis_kelamin'];
    const acuan = cols[iAcuan] as ParsedLmsRow['acuan'];
    const nilai_acuan = Number(cols[iNilai]);
    const L = Number(cols[iL]);
    const M = Number(cols[iM]);
    const S = Number(cols[iS]);

    if (!['bbu', 'tbu', 'bbtb'].includes(indikator)) {
      errors.push(`Baris ${i + 1}: indikator "${cols[iIndikator]}" harus bbu, tbu, atau bbtb.`);
      continue;
    }
    if (!['L', 'P'].includes(jenis_kelamin)) {
      errors.push(`Baris ${i + 1}: jenis_kelamin "${cols[iJk]}" harus L atau P.`);
      continue;
    }
    if (!['umur_bulan', 'tinggi_cm'].includes(acuan)) {
      errors.push(`Baris ${i + 1}: acuan "${cols[iAcuan]}" harus umur_bulan atau tinggi_cm.`);
      continue;
    }
    if (![nilai_acuan, L, M, S].every((n) => Number.isFinite(n)) || M <= 0 || S <= 0) {
      errors.push(`Baris ${i + 1}: angka nilai_acuan/L/M/S tidak valid.`);
      continue;
    }

    rows.push({ indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S });
  }

  return { rows, errors };
}

export function ReferensiMedisSection() {
  const [status, setStatus] = useState<ReferensiStatusResponse | null>(null);
  const [kbmEdits, setKbmEdits] = useState<KbmRuleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKbm, setSavingKbm] = useState(false);
  const [importingLms, setImportingLms] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [parsedCsv, setParsedCsv] = useState<{ rows: ParsedLmsRow[]; errors: string[] } | null>(
    null
  );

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
    const text = await file.text();
    setParsedCsv(parseWhoLmsCsv(text));
  };

  const handleImportWhoLms = async () => {
    if (!parsedCsv || parsedCsv.rows.length === 0) return;
    setImportingLms(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ importedCount: number }>('/api/referensi/who-lms/import', {
        method: 'POST',
        body: JSON.stringify({ rows: parsedCsv.rows }),
      });
      setParsedCsv(null);
      setSuccessMsg(`${res.importedCount} baris data WHO LMS berhasil diimpor ke database.`);
      await loadStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengimpor data WHO LMS.');
    } finally {
      setImportingLms(false);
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
          Referensi Medis (WHO LMS & KBM)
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
          <Button type="button" variant="outline" onClick={handleDownloadCsvGuide}>
            <Download className="w-4 h-4" />
            <span>Unduh Header CSV</span>
          </Button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          Gunakan dataset resmi <em>WHO Child Growth Standards</em> (0–60 bulan & 45–120 cm) dalam
          format CSV dengan kolom:{' '}
          <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
            indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S
          </code>
          .
        </p>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-primary-200 bg-primary-50/70 text-primary-700 font-semibold text-sm hover:bg-primary-100 cursor-pointer">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Pilih File CSV WHO LMS</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={handleFileChange} />
          </label>

          {parsedCsv && parsedCsv.rows.length > 0 && (
            <Button type="button" loading={importingLms} onClick={handleImportWhoLms}>
              <Upload className="w-4 h-4" />
              <span>Impor {parsedCsv.rows.length} Baris ke Database</span>
            </Button>
          )}
        </div>

        {parsedCsv && parsedCsv.errors.length > 0 && (
          <div className="rounded-xl border border-clinical-warning-border bg-clinical-warning-bg p-3.5 text-sm text-amber-950 space-y-1">
            <p className="font-semibold">Ditemukan {parsedCsv.errors.length} baris tidak valid:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {parsedCsv.errors.slice(0, 5).map((err, idx) => (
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
            <span>Simpan Perubahan KBM</span>
          </Button>
        </div>

        {loading ? (
          <div className="h-32 rounded-xl bg-primary-50/50 animate-pulse" />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-80 overflow-y-auto pr-1">
            {kbmEdits.map((rule, idx) => (
              <div
                key={rule.umur_bulan}
                className="rounded-xl border border-slate-200 p-2.5 bg-slate-50/50 space-y-1"
              >
                <label
                  htmlFor={`kbm-${rule.umur_bulan}`}
                  className="block text-xs font-semibold text-slate-600 tabular-nums"
                >
                  Umur {rule.umur_bulan} bln
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id={`kbm-${rule.umur_bulan}`}
                    type="number"
                    min={0}
                    max={3000}
                    step={50}
                    value={rule.kbm_gram}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(3000, Number(e.target.value) || 0));
                      setKbmEdits((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, kbm_gram: val } : item))
                      );
                    }}
                    className="w-full min-h-[38px] px-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold tabular-nums text-slate-900"
                  />
                  <span className="text-xs text-slate-500">g</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
