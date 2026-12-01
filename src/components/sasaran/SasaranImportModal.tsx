import React, { useState } from 'react';
import { Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  downloadSasaranTemplate,
  parseSasaranExcel,
  type ParsedSasaranPreviewRow,
} from '../../lib/excel/sasaran-excel';
import { maskNik } from '../../lib/validators/auth';
import { AlertBanner, Button, ClinicalStatusText, SurfaceCard } from '../ui/Primitives';

export function SasaranImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (summary: string) => void;
}) {
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<ParsedSasaranPreviewRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);

  const validRows = previewRows.filter((r) => r.valid && r.data !== null);
  const invalidRows = previewRows.filter((r) => !r.valid);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setParsing(true);
    setFileName(file.name);
    try {
      const rows = await parseSasaranExcel(file);
      if (rows.length === 0) {
        setErrorMsg('File Excel kosong. Isi minimal 1 baris data sasaran.');
        setPreviewRows([]);
      } else {
        setPreviewRows(rows);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
      setPreviewRows([]);
    } finally {
      setParsing(false);
    }
  };

  const handleImportSubmit = async () => {
    if (validRows.length === 0) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        insertedCount: number;
        errors: Array<{ row: number; nik: string; message: string }>;
      }>('/api/sasaran/import', {
        method: 'POST',
        body: JSON.stringify({ rows: validRows.map((r) => r.data) }),
      });

      if (res.errors.length > 0 && res.insertedCount === 0) {
        setErrorMsg(
          `Tidak ada baris yang tersimpan. Contoh kendala: ${res.errors[0].message} (NIK ${maskNik(res.errors[0].nik)}).`
        );
        return;
      }

      const msg =
        res.errors.length > 0
          ? `${res.insertedCount} data sasaran berhasil diimpor, ${res.errors.length} dilewati (NIK sudah terdaftar).`
          : `${res.insertedCount} data sasaran berhasil diimpor ke database.`;
      onImported(msg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengimpor data ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <SurfaceCard className="w-full max-w-4xl p-6 sm:p-8 my-auto max-h-[92vh] overflow-y-auto space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="import-modal-title" className="font-display font-bold text-xl text-slate-900">
              Import Data Sasaran dari Excel
            </h2>
            <p className="text-sm text-slate-600">
              Unduh template resmi, isi data warga, lalu unggah untuk memeriksa validasi NIK sebelum
              disimpan.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Langkah 1 & 2 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl border border-primary-100 bg-primary-50/40 space-y-3">
            <p className="font-semibold text-base text-slate-900">1. Unduh Template Excel</p>
            <p className="text-sm text-slate-600">
              Format kolom sudah disesuaikan dengan kolom sasaran dan petunjuk pengisian.
            </p>
            <Button type="button" variant="outline" onClick={() => void downloadSasaranTemplate()}>
              <Download className="w-4 h-4" />
              <span>Unduh Template (.xlsx)</span>
            </Button>
          </div>

          <div className="p-4 rounded-2xl border border-primary-100 bg-primary-50/40 space-y-3">
            <p className="font-semibold text-base text-slate-900">2. Pilih File untuk Pratinjau</p>
            <p className="text-sm text-slate-600">
              {fileName ? `File dipilih: ${fileName}` : 'Pilih file .xlsx yang sudah diisi.'}
            </p>
            <label className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary-500 text-white hover:bg-primary-600 font-semibold text-base inline-flex items-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>{parsing ? 'Membaca File...' : 'Pilih File Excel'}</span>
              <input
                type="file"
                accept=".xlsx"
                onChange={handleFileSelect}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}

        {/* Pratinjau Baris */}
        {previewRows.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <FileSpreadsheet className="w-4 h-4 text-primary-600" />
                <span>
                  Total dibaca: <strong className="tabular-nums">{previewRows.length}</strong> baris
                  · Valid:{' '}
                  <strong className="text-clinical-normal tabular-nums">{validRows.length}</strong>{' '}
                  · Perlu Perbaikan:{' '}
                  <strong className="text-clinical-danger tabular-nums">
                    {invalidRows.length}
                  </strong>
                </span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-72">
              <table className="w-full text-left text-sm border-collapse">
                <thead className="bg-primary-50/70 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Baris</th>
                    <th className="py-2.5 px-3 font-semibold">Kategori</th>
                    <th className="py-2.5 px-3 font-semibold">NIK</th>
                    <th className="py-2.5 px-3 font-semibold">Nama</th>
                    <th className="py-2.5 px-3 font-semibold">Hasil Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((row) => (
                    <tr key={row.rowNumber} className={row.valid ? 'bg-white' : 'bg-red-50/50'}>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                        {row.rowNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{row.rawKategori || '-'}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800">
                        {row.rawNik ? maskNik(row.rawNik) : '-'}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {row.rawNama || '-'}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.valid ? (
                          <ClinicalStatusText tone="normal" label="Siap diimpor" />
                        ) : (
                          <ClinicalStatusText
                            tone="danger"
                            label={row.errorMessage || 'Data tidak valid'}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {invalidRows.length > 0 && validRows.length > 0 && (
              <AlertBanner
                tone="warning"
                message={`Terdapat ${invalidRows.length} baris yang gagal validasi. Jika Anda melanjutkan sekarang, hanya ${validRows.length} baris valid yang akan disimpan.`}
              />
            )}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
          <Button
            type="button"
            disabled={validRows.length === 0}
            loading={submitting}
            onClick={() => void handleImportSubmit()}
          >
            <span>Simpan {validRows.length} Data Valid</span>
          </Button>
        </div>
      </SurfaceCard>
    </div>
  );
}
