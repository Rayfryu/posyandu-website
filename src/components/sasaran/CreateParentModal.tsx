import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { UserPlus, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { ParentAccountResult, SasaranRecord } from '../../lib/types';
import {
  createParentAccountSchema,
  type CreateParentAccountInput,
} from '../../lib/validators/sasaran';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../ui/Primitives';

export function CreateParentModal({
  sasaran,
  onClose,
  onSuccess,
}: {
  sasaran: SasaranRecord;
  onClose: () => void;
  onSuccess: (result: ParentAccountResult) => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<CreateParentAccountInput>({
    resolver: zodResolver(createParentAccountSchema),
    defaultValues: {
      sasaran_id: sasaran.id,
      nama_orang_tua: sasaran.balita_detail?.nama_ibu || `Orang Tua ${sasaran.nama}`,
      no_hp: sasaran.no_hp || '',
    },
  });

  const onSubmit = async (values: CreateParentAccountInput) => {
    setServerError(null);
    try {
      const result = await apiFetch<ParentAccountResult>('/api/ortu/buat-akun', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      onSuccess(result);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal membuat akun orang tua.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-parent-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <SurfaceCard className="w-full max-w-lg p-6 sm:p-8 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="create-parent-title" className="font-display font-bold text-xl text-slate-900">
              Buat Akun Portal Orang Tua
            </h2>
            <p className="text-sm text-slate-600">
              Untuk balita <strong className="text-slate-900">{sasaran.nama}</strong>. Sistem akan
              membuat PIN acak 6 digit yang ditampilkan satu kali.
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

        {serverError && <AlertBanner tone="danger" message={serverError} />}

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <input type="hidden" {...form.register('sasaran_id')} />

          <FormField
            label="Nama Ibu / Orang Tua"
            htmlFor="parent-nama"
            required
            error={form.formState.errors.nama_orang_tua?.message}
          >
            <Input
              id="parent-nama"
              {...form.register('nama_orang_tua')}
              hasError={Boolean(form.formState.errors.nama_orang_tua)}
            />
          </FormField>

          <FormField
            label="Nomor HP Orang Tua (untuk Login)"
            htmlFor="parent-hp"
            required
            hint="Jika nomor HP sudah pernah dibuatkan akun untuk kakaknya, anak ini otomatis ditautkan ke akun yang sama."
            error={form.formState.errors.no_hp?.message}
          >
            <Input
              id="parent-hp"
              type="tel"
              inputMode="tel"
              placeholder="081234567890"
              {...form.register('no_hp')}
              hasError={Boolean(form.formState.errors.no_hp)}
            />
          </FormField>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              <UserPlus className="w-4 h-4" />
              <span>Buat & Tampilkan PIN</span>
            </Button>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}
