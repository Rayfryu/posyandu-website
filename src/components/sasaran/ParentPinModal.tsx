import React, { useState } from 'react';
import { Check, Copy, IdCard, KeyRound, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../lib/auth/context';
import { generateKartuAnakPdf } from '../../lib/pdf/generators';
import type { ParentAccountResult, SasaranRecord } from '../../lib/types';
import { AlertBanner, Button, SurfaceCard } from '../ui/Primitives';

export function ParentPinModal({
  result,
  childRecord,
  onClose,
}: {
  result: ParentAccountResult;
  childRecord?: SasaranRecord | null;
  onClose: () => void;
}) {
  const { settings } = useAuth();
  const [copied, setCopied] = useState(false);
  const [printing, setPrinting] = useState(false);

  const handleCopy = async () => {
    if (!result.pin_awal) return;
    const text = `Akun SIPOSYANDU Orang Tua\nNama: ${result.nama}\nNo HP: ${result.no_hp}\nPIN Awal: ${result.pin_awal}\n(Harap ganti kata sandi saat login pertama)`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard tidak tersedia di konteks tertentu
    }
  };

  const handlePrintCard = async () => {
    if (!childRecord || !settings) return;
    setPrinting(true);
    try {
      await generateKartuAnakPdf({
        child: childRecord,
        settings,
        pinAwal: result.pin_awal,
        parentPhone: result.no_hp,
      });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <SurfaceCard className="w-full max-w-md p-6 sm:p-8 space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-primary-100 text-primary-600 flex items-center justify-center">
          <KeyRound className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h2 id="pin-modal-title" className="font-display font-bold text-xl text-slate-900">
            {result.sudah_ada_sebelumnya
              ? 'Anak Tertaut ke Akun Orang Tua'
              : 'Akun Orang Tua Berhasil Dibuat'}
          </h2>
          <p className="text-base text-slate-600">
            Data balita <strong className="text-slate-900">{result.sasaran_nama}</strong> kini
            terhubung dengan akun orang tua <strong className="text-slate-900">{result.nama}</strong>.
          </p>
        </div>

        <div className="rounded-2xl border border-primary-200 bg-primary-50/70 p-4 space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-slate-600">Nomor HP Login</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {result.no_hp}
            </span>
          </div>

          {result.pin_awal ? (
            <div className="pt-2 border-t border-primary-200/80 text-center space-y-1">
              <p className="text-xs font-semibold text-primary-700">
                PIN Awal 6 Digit (Ditampilkan Sekali)
              </p>
              <p className="font-mono text-3xl font-bold tracking-[0.25em] text-slate-900 tabular-nums">
                {result.pin_awal}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-700 pt-2 border-t border-primary-200/80">
              Nomor HP ini sudah memiliki akun aktif sebelumnya. Orang tua dapat masuk menggunakan
              kata sandi miliknya tanpa perlu PIN baru.
            </p>
          )}
        </div>

        {result.pin_awal && (
          <AlertBanner
            tone="warning"
            message="Catat atau cetak Kartu Anak sekarang sebelum menutup jendela ini. Demi keamanan, PIN ini tidak dapat dilihat lagi setelah ditutup, dan orang tua wajib mengganti kata sandi saat login pertama."
          />
        )}

        <div className="flex flex-col gap-2.5 pt-1">
          {childRecord && settings && (
            <Button
              type="button"
              variant="secondary"
              loading={printing}
              onClick={() => void handlePrintCard()}
            >
              <IdCard className="w-4 h-4" />
              <span>
                {result.pin_awal ? 'Cetak Kartu Anak + PIN (PDF)' : 'Cetak Kartu Anak (PDF)'}
              </span>
            </Button>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            {result.pin_awal && (
              <Button type="button" variant="outline" onClick={handleCopy} className="flex-1">
                {copied ? <Check className="w-4 h-4 text-clinical-normal" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Tersalin' : 'Salin Info Login'}</span>
              </Button>
            )}
            <Button type="button" onClick={onClose} className="flex-1">
              <span>Saya Sudah Mencatat</span>
            </Button>
          </div>
        </div>

        {result.pin_awal && (
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Kartu Anak PDF berisi QR menuju KMS digital & NIK yang sudah dimasking.</span>
          </p>
        )}
      </SurfaceCard>
    </div>
  );
}
