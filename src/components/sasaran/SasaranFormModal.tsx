import React, { useEffect, useState } from 'react';
import { useForm, Controller, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { ParentAccountResult, SasaranRecord } from '../../lib/types';
import {
  KATEGORI_LABELS,
  KATEGORI_SASARAN_VALUES,
  sasaranInputSchema,
  type SasaranInput,
} from '../../lib/validators/sasaran';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../ui/Primitives';

type SasaranFormFields = z.input<typeof sasaranInputSchema>;

const EMPTY_BALITA_DETAIL: NonNullable<SasaranFormFields['balita_detail']> = {
  nama_ibu: '',
  nama_ayah: '',
  no_kk: '',
  anak_ke: null,
  bb_lahir_kg: null,
  pb_lahir_cm: null,
  punya_kms: true,
};

const EMPTY_IBU_DETAIL: NonNullable<SasaranFormFields['ibu_detail']> = {
  hpht: '',
  hpl: '',
  gravida: null,
  para: null,
  tgl_persalinan: '',
  golongan_darah: '',
};

function findFirstErrorMessage(errors: FieldErrors<SasaranFormFields>): string | null {
  for (const value of Object.values(errors)) {
    if (!value) continue;
    if (typeof value === 'object' && 'message' in value && typeof value.message === 'string') {
      return value.message;
    }
    if (typeof value === 'object') {
      const nested = findFirstErrorMessage(value as FieldErrors<SasaranFormFields>);
      if (nested) return nested;
    }
  }
  return null;
}

export function SasaranFormModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: SasaranRecord | null;
  onClose: () => void;
  onSaved: (result: { item: SasaranRecord; parentAccount?: ParentAccountResult | null }) => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<SasaranFormFields, unknown, SasaranInput>({
    resolver: zodResolver(sasaranInputSchema),
    defaultValues: editing
      ? {
          kategori: editing.kategori,
          nik: editing.nik,
          nama: editing.nama,
          jenis_kelamin: editing.jenis_kelamin,
          tgl_lahir: editing.tgl_lahir,
          alamat: editing.alamat,
          rt: editing.rt,
          rw: editing.rw,
          no_hp: editing.no_hp || '',
          status_aktif: editing.status_aktif,
          buat_akun_ortu: false,
          balita_detail:
            editing.kategori === 'balita'
              ? editing.balita_detail
                ? {
                    nama_ibu: editing.balita_detail.nama_ibu,
                    nama_ayah: editing.balita_detail.nama_ayah,
                    no_kk: editing.balita_detail.no_kk,
                    anak_ke: editing.balita_detail.anak_ke,
                    bb_lahir_kg: editing.balita_detail.bb_lahir_kg,
                    pb_lahir_cm: editing.balita_detail.pb_lahir_cm,
                    punya_kms: editing.balita_detail.punya_kms,
                  }
                : { ...EMPTY_BALITA_DETAIL }
              : null,
          ibu_detail:
            editing.kategori === 'ibu_hamil' || editing.kategori === 'ibu_nifas'
              ? editing.ibu_detail
                ? {
                    hpht: editing.kategori === 'ibu_hamil' ? editing.ibu_detail.hpht || '' : '',
                    hpl: editing.kategori === 'ibu_hamil' ? editing.ibu_detail.hpl || '' : '',
                    gravida: editing.ibu_detail.gravida,
                    para: editing.ibu_detail.para,
                    tgl_persalinan:
                      editing.kategori === 'ibu_nifas'
                        ? editing.ibu_detail.tgl_persalinan || ''
                        : '',
                    golongan_darah:
                      (editing.ibu_detail.golongan_darah as '' | 'A' | 'B' | 'AB' | 'O') || '',
                  }
                : { ...EMPTY_IBU_DETAIL }
              : null,
        }
      : {
          kategori: 'balita',
          nik: '',
          nama: '',
          jenis_kelamin: 'L',
          tgl_lahir: '',
          alamat: '',
          rt: '01',
          rw: '01',
          no_hp: '',
          status_aktif: true,
          buat_akun_ortu: true,
          balita_detail: { ...EMPTY_BALITA_DETAIL },
          ibu_detail: null,
        },
  });

  const kategori = form.watch('kategori');

  useEffect(() => {
    setServerError(null);
    if (kategori === 'ibu_hamil' || kategori === 'ibu_nifas') {
      form.setValue('jenis_kelamin', 'P', { shouldValidate: false });
      form.setValue('balita_detail', null, { shouldValidate: false });
      form.setValue('buat_akun_ortu', false, { shouldValidate: false });
      if (!form.getValues('ibu_detail')) {
        form.setValue('ibu_detail', { ...EMPTY_IBU_DETAIL }, { shouldValidate: false });
      } else if (kategori === 'ibu_nifas') {
        form.setValue('ibu_detail.hpht', '', { shouldValidate: false });
        form.setValue('ibu_detail.hpl', '', { shouldValidate: false });
      } else {
        form.setValue('ibu_detail.tgl_persalinan', '', { shouldValidate: false });
      }
      form.clearErrors(['balita_detail', 'jenis_kelamin', 'no_hp', 'ibu_detail']);
    } else if (kategori === 'lansia') {
      form.setValue('balita_detail', null, { shouldValidate: false });
      form.setValue('ibu_detail', null, { shouldValidate: false });
      form.setValue('buat_akun_ortu', false, { shouldValidate: false });
      form.clearErrors(['balita_detail', 'ibu_detail', 'no_hp']);
    } else {
      form.setValue('ibu_detail', null, { shouldValidate: false });
      if (!form.getValues('balita_detail')) {
        form.setValue('balita_detail', { ...EMPTY_BALITA_DETAIL }, { shouldValidate: false });
      }
      form.clearErrors(['ibu_detail']);
    }
  }, [kategori, form]);

  const onInvalid = (errors: FieldErrors<SasaranFormFields>) => {
    const firstMsg = findFirstErrorMessage(errors);
    setServerError(firstMsg || 'Periksa kembali isian formulir yang masih belum lengkap atau tidak valid.');
  };

  const onSubmit = async (values: SasaranInput) => {
    setServerError(null);
    const normalizedIbuDetail =
      (values.kategori === 'ibu_hamil' || values.kategori === 'ibu_nifas') && values.ibu_detail
        ? {
            ...values.ibu_detail,
            hpht: values.kategori === 'ibu_hamil' ? values.ibu_detail.hpht : null,
            hpl: values.kategori === 'ibu_hamil' ? values.ibu_detail.hpl : null,
            tgl_persalinan:
              values.kategori === 'ibu_nifas' ? values.ibu_detail.tgl_persalinan : null,
          }
        : null;

    const payload: SasaranInput = {
      ...values,
      jenis_kelamin:
        values.kategori === 'ibu_hamil' || values.kategori === 'ibu_nifas'
          ? 'P'
          : values.jenis_kelamin,
      balita_detail: values.kategori === 'balita' ? values.balita_detail : null,
      ibu_detail: normalizedIbuDetail,
      buat_akun_ortu: values.kategori === 'balita' ? values.buat_akun_ortu : false,
    };

    try {
      if (editing) {
        const res = await apiFetch<{ item: SasaranRecord }>(`/api/sasaran/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onSaved({ item: res.item });
      } else {
        const res = await apiFetch<{
          item: SasaranRecord;
          parentAccount: ParentAccountResult | null;
        }>('/api/sasaran', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved({ item: res.item, parentAccount: res.parentAccount });
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal menyimpan data sasaran.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sasaran-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <SurfaceCard className="w-full max-w-2xl p-6 sm:p-8 my-auto max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="sasaran-modal-title" className="font-display font-bold text-xl text-slate-900">
              {editing ? `Ubah Data: ${editing.nama}` : 'Daftarkan Sasaran Baru'}
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Lengkapi identitas sesuai KTP atau Kartu Keluarga (NIK 16 digit).
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup form"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-primary-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {serverError && <AlertBanner tone="danger" message={serverError} />}

        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-5">
          {/* Pilihan Kategori */}
          <div className="space-y-1.5">
            <label className="block text-base font-medium text-slate-800">
              Kategori Sasaran <span className="text-clinical-danger">*</span>
            </label>
            <Controller
              control={form.control}
              name="kategori"
              render={({ field }) => (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {KATEGORI_SASARAN_VALUES.map((kat) => (
                    <button
                      key={kat}
                      type="button"
                      disabled={Boolean(editing)}
                      onClick={() => field.onChange(kat)}
                      className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                        field.value === kat
                          ? 'bg-primary-500 border-primary-500 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-primary-50'
                      }`}
                    >
                      {KATEGORI_LABELS[kat]}
                    </button>
                  ))}
                </div>
              )}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="NIK (16 Digit)"
              htmlFor="sas-nik"
              required
              error={form.formState.errors.nik?.message}
            >
              <Input
                id="sas-nik"
                inputMode="numeric"
                maxLength={16}
                placeholder="3201xxxxxxxxxxxx"
                className="font-mono tabular-nums"
                {...form.register('nik')}
                hasError={Boolean(form.formState.errors.nik)}
              />
            </FormField>

            <FormField
              label="Nama Lengkap"
              htmlFor="sas-nama"
              required
              error={form.formState.errors.nama?.message}
            >
              <Input
                id="sas-nama"
                placeholder="Nama lengkap sesuai KK/KTP"
                {...form.register('nama')}
                hasError={Boolean(form.formState.errors.nama)}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="Jenis Kelamin"
              htmlFor="sas-jk"
              required
              error={form.formState.errors.jenis_kelamin?.message}
            >
              <Controller
                control={form.control}
                name="jenis_kelamin"
                render={({ field }) => (
                  <select
                    id="sas-jk"
                    disabled={kategori === 'ibu_hamil' || kategori === 'ibu_nifas'}
                    value={kategori === 'ibu_hamil' || kategori === 'ibu_nifas' ? 'P' : field.value}
                    onChange={(e) => field.onChange(e.target.value as 'L' | 'P')}
                    onBlur={field.onBlur}
                    className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:bg-slate-50"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                )}
              />
            </FormField>

            <FormField
              label="Tanggal Lahir"
              htmlFor="sas-tgl"
              required
              error={form.formState.errors.tgl_lahir?.message}
            >
              <Input
                id="sas-tgl"
                type="date"
                {...form.register('tgl_lahir')}
                hasError={Boolean(form.formState.errors.tgl_lahir)}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <FormField
                label="Alamat"
                htmlFor="sas-alamat"
                required
                error={form.formState.errors.alamat?.message}
              >
                <Input
                  id="sas-alamat"
                  placeholder="Nama jalan / kampung / blok"
                  {...form.register('alamat')}
                  hasError={Boolean(form.formState.errors.alamat)}
                />
              </FormField>
            </div>
            <FormField label="RT" htmlFor="sas-rt" required error={form.formState.errors.rt?.message}>
              <Input
                id="sas-rt"
                placeholder="01"
                maxLength={5}
                {...form.register('rt')}
                hasError={Boolean(form.formState.errors.rt)}
              />
            </FormField>
            <FormField label="RW" htmlFor="sas-rw" required error={form.formState.errors.rw?.message}>
              <Input
                id="sas-rw"
                placeholder="01"
                maxLength={5}
                {...form.register('rw')}
                hasError={Boolean(form.formState.errors.rw)}
              />
            </FormField>
          </div>

          <FormField
            label={kategori === 'balita' ? 'Nomor HP Orang Tua' : 'Nomor HP (Opsional)'}
            htmlFor="sas-hp"
            hint={
              kategori === 'balita'
                ? 'Digunakan untuk login portal orang tua dan pengingat jadwal Posyandu.'
                : undefined
            }
            error={form.formState.errors.no_hp?.message}
          >
            <Input
              id="sas-hp"
              type="tel"
              inputMode="tel"
              placeholder="081234567890"
              {...form.register('no_hp')}
              hasError={Boolean(form.formState.errors.no_hp)}
            />
          </FormField>

          {/* Detail Khusus Balita */}
          {kategori === 'balita' && (
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <h3 className="font-display font-semibold text-base text-slate-900">
                Data Keluarga & Kelahiran Balita
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  label="Nama Ibu Kandung"
                  htmlFor="bal-ibu"
                  required
                  error={form.formState.errors.balita_detail?.nama_ibu?.message}
                >
                  <Input
                    id="bal-ibu"
                    {...form.register('balita_detail.nama_ibu')}
                    hasError={Boolean(form.formState.errors.balita_detail?.nama_ibu)}
                  />
                </FormField>

                <FormField
                  label="Nama Ayah"
                  htmlFor="bal-ayah"
                  error={form.formState.errors.balita_detail?.nama_ayah?.message}
                >
                  <Input id="bal-ayah" {...form.register('balita_detail.nama_ayah')} />
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-2">
                  <FormField
                    label="Nomor KK (Opsional)"
                    htmlFor="bal-kk"
                    error={form.formState.errors.balita_detail?.no_kk?.message}
                  >
                    <Input
                      id="bal-kk"
                      inputMode="numeric"
                      maxLength={16}
                      className="font-mono tabular-nums"
                      {...form.register('balita_detail.no_kk')}
                      hasError={Boolean(form.formState.errors.balita_detail?.no_kk)}
                    />
                  </FormField>
                </div>

                <FormField
                  label="Anak Ke-"
                  htmlFor="bal-ke"
                  error={form.formState.errors.balita_detail?.anak_ke?.message}
                >
                  <Input
                    id="bal-ke"
                    type="number"
                    min={1}
                    {...form.register('balita_detail.anak_ke', { valueAsNumber: true })}
                    hasError={Boolean(form.formState.errors.balita_detail?.anak_ke)}
                  />
                </FormField>

                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer">
                    <input
                      type="checkbox"
                      {...form.register('balita_detail.punya_kms')}
                      className="w-5 h-5 accent-primary-500 rounded cursor-pointer"
                    />
                    <span className="text-sm font-medium text-slate-800">Punya KMS (K)</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  label="Berat Lahir (kg)"
                  htmlFor="bal-bbl"
                  error={form.formState.errors.balita_detail?.bb_lahir_kg?.message}
                >
                  <Input
                    id="bal-bbl"
                    type="number"
                    step="0.05"
                    placeholder="contoh: 3.1"
                    {...form.register('balita_detail.bb_lahir_kg', { valueAsNumber: true })}
                    hasError={Boolean(form.formState.errors.balita_detail?.bb_lahir_kg)}
                  />
                </FormField>
                <FormField
                  label="Panjang Lahir (cm)"
                  htmlFor="bal-pbl"
                  error={form.formState.errors.balita_detail?.pb_lahir_cm?.message}
                >
                  <Input
                    id="bal-pbl"
                    type="number"
                    step="0.1"
                    placeholder="contoh: 49.5"
                    {...form.register('balita_detail.pb_lahir_cm', { valueAsNumber: true })}
                    hasError={Boolean(form.formState.errors.balita_detail?.pb_lahir_cm)}
                  />
                </FormField>
              </div>

              {!editing && (
                <label className="flex items-start gap-3 p-4 rounded-xl border border-primary-200 bg-primary-50/60 cursor-pointer">
                  <input
                    type="checkbox"
                    {...form.register('buat_akun_ortu')}
                    className="mt-0.5 w-5 h-5 accent-primary-500 rounded cursor-pointer"
                  />
                  <span className="text-sm text-slate-800 leading-relaxed">
                    <strong>Sekaligus buat akun login Orang Tua</strong> dengan PIN acak 6 digit
                    (memakai nomor HP di atas). PIN akan tampil satu kali setelah data disimpan.
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Detail Khusus Ibu Hamil / Nifas */}
          {(kategori === 'ibu_hamil' || kategori === 'ibu_nifas') && (
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <h3 className="font-display font-semibold text-base text-slate-900">
                {kategori === 'ibu_nifas'
                  ? 'Data Ibu Nifas & Persalinan'
                  : 'Data Kehamilan (Ibu Hamil)'}
              </h3>

              {kategori === 'ibu_hamil' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <FormField
                    label="HPHT"
                    htmlFor="ibu-hpht"
                    error={form.formState.errors.ibu_detail?.hpht?.message}
                  >
                    <Input
                      id="ibu-hpht"
                      type="date"
                      {...form.register('ibu_detail.hpht')}
                      hasError={Boolean(form.formState.errors.ibu_detail?.hpht)}
                    />
                  </FormField>
                  <FormField
                    label="HPL (Perkiraan Lahir)"
                    htmlFor="ibu-hpl"
                    error={form.formState.errors.ibu_detail?.hpl?.message}
                  >
                    <Input
                      id="ibu-hpl"
                      type="date"
                      {...form.register('ibu_detail.hpl')}
                      hasError={Boolean(form.formState.errors.ibu_detail?.hpl)}
                    />
                  </FormField>
                  <FormField
                    label="Golongan Darah"
                    htmlFor="ibu-goldar"
                    error={form.formState.errors.ibu_detail?.golongan_darah?.message}
                  >
                    <select
                      id="ibu-goldar"
                      {...form.register('ibu_detail.golongan_darah')}
                      className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900"
                    >
                      <option value="">Belum diketahui</option>
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="AB">AB</option>
                      <option value="O">O</option>
                    </select>
                  </FormField>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    label="Tanggal Persalinan"
                    htmlFor="ibu-salin"
                    error={form.formState.errors.ibu_detail?.tgl_persalinan?.message}
                  >
                    <Input
                      id="ibu-salin"
                      type="date"
                      {...form.register('ibu_detail.tgl_persalinan')}
                      hasError={Boolean(form.formState.errors.ibu_detail?.tgl_persalinan)}
                    />
                  </FormField>
                  <FormField
                    label="Golongan Darah"
                    htmlFor="ibu-goldar"
                    error={form.formState.errors.ibu_detail?.golongan_darah?.message}
                  >
                    <select
                      id="ibu-goldar"
                      {...form.register('ibu_detail.golongan_darah')}
                      className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900"
                    >
                      <option value="">Belum diketahui</option>
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="AB">AB</option>
                      <option value="O">O</option>
                    </select>
                  </FormField>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  label="Gravida (G)"
                  htmlFor="ibu-g"
                  error={form.formState.errors.ibu_detail?.gravida?.message}
                >
                  <Input
                    id="ibu-g"
                    type="number"
                    min={1}
                    {...form.register('ibu_detail.gravida', { valueAsNumber: true })}
                    hasError={Boolean(form.formState.errors.ibu_detail?.gravida)}
                  />
                </FormField>
                <FormField
                  label="Para (P)"
                  htmlFor="ibu-p"
                  error={form.formState.errors.ibu_detail?.para?.message}
                >
                  <Input
                    id="ibu-p"
                    type="number"
                    min={0}
                    {...form.register('ibu_detail.para', { valueAsNumber: true })}
                    hasError={Boolean(form.formState.errors.ibu_detail?.para)}
                  />
                </FormField>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
              <Save className="w-4 h-4" />
              <span>{editing ? 'Simpan Perubahan' : 'Simpan Data Sasaran'}</span>
            </Button>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}
