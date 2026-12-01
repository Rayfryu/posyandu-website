import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Save } from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import { ReferensiMedisSection } from '../../components/settings/ReferensiMedisSection';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../../components/ui/Primitives';
import { useAuth } from '../../lib/auth/context';
import { apiFetch } from '../../lib/api';
import { posyanduSettingsSchema, type PosyanduSettingsInput } from '../../lib/validators/posyandu';
import type { PosyanduSettings } from '../../lib/types';

export function SettingsPage() {
  const { settings, updateSettingsState } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const form = useForm<PosyanduSettingsInput>({
    resolver: zodResolver(posyanduSettingsSchema),
    defaultValues: {
      nama_posyandu: settings?.nama_posyandu || '',
      alamat: settings?.alamat || '',
      desa: settings?.desa || '',
      kecamatan: settings?.kecamatan || '',
      puskesmas_pembina: settings?.puskesmas_pembina || '',
    },
  });

  useEffect(() => {
    if (settings) {
      form.reset({
        nama_posyandu: settings.nama_posyandu,
        alamat: settings.alamat,
        desa: settings.desa,
        kecamatan: settings.kecamatan,
        puskesmas_pembina: settings.puskesmas_pembina,
      });
    }
  }, [settings, form]);

  const onSubmit = async (values: PosyanduSettingsInput) => {
    setServerError(null);
    setSavedMessage(null);
    try {
      const res = await apiFetch<{ settings: PosyanduSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(values),
      });
      updateSettingsState(res.settings);
      setSavedMessage('Pengaturan identitas Posyandu berhasil disimpan dan dicatat di log audit.');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    }
  };

  return (
    <StaffLayout pageTitle="Pengaturan Posyandu">
      <div className="max-w-3xl space-y-6">
        <div className="space-y-1">
          <h2 className="font-display font-bold text-2xl text-slate-900">
            Identitas Posyandu
          </h2>
          <p className="text-base text-slate-600">
            Informasi ini tampil pada kop laporan SKDN, kartu anak, dan portal orang tua. Hanya
            Admin yang dapat mengubahnya.
          </p>
        </div>

        {serverError && <AlertBanner tone="danger" message={serverError} />}
        {savedMessage && <AlertBanner tone="normal" message={savedMessage} />}

        <SurfaceCard className="p-6 sm:p-8">
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <FormField
              label="Nama Posyandu"
              htmlFor="set-nama"
              required
              error={form.formState.errors.nama_posyandu?.message}
            >
              <Input
                id="set-nama"
                {...form.register('nama_posyandu')}
                hasError={Boolean(form.formState.errors.nama_posyandu)}
              />
            </FormField>

            <FormField
              label="Alamat Lengkap"
              htmlFor="set-alamat"
              required
              error={form.formState.errors.alamat?.message}
            >
              <Input
                id="set-alamat"
                {...form.register('alamat')}
                hasError={Boolean(form.formState.errors.alamat)}
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label="Desa / Kelurahan"
                htmlFor="set-desa"
                required
                error={form.formState.errors.desa?.message}
              >
                <Input
                  id="set-desa"
                  {...form.register('desa')}
                  hasError={Boolean(form.formState.errors.desa)}
                />
              </FormField>

              <FormField
                label="Kecamatan"
                htmlFor="set-kecamatan"
                required
                error={form.formState.errors.kecamatan?.message}
              >
                <Input
                  id="set-kecamatan"
                  {...form.register('kecamatan')}
                  hasError={Boolean(form.formState.errors.kecamatan)}
                />
              </FormField>
            </div>

            <FormField
              label="Puskesmas Pembina"
              htmlFor="set-puskesmas"
              required
              error={form.formState.errors.puskesmas_pembina?.message}
            >
              <Input
                id="set-puskesmas"
                {...form.register('puskesmas_pembina')}
                hasError={Boolean(form.formState.errors.puskesmas_pembina)}
              />
            </FormField>

            <div className="pt-2">
              <Button
                type="submit"
                size="lg"
                loading={form.formState.isSubmitting}
              >
                <Save className="w-4 h-4" />
                <span>Simpan Pengaturan</span>
              </Button>
            </div>
          </form>
        </SurfaceCard>

        <ReferensiMedisSection />
      </div>
    </StaffLayout>
  );
}
