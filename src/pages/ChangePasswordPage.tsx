import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, LogOut } from 'lucide-react';
import { useAuth } from '../lib/auth/context';
import { changePasswordSchema, type ChangePasswordInput } from '../lib/validators/auth';
import { getDefaultRouteForRole } from '../lib/utils';
import { AlertBanner, Button, FormField, Input, SurfaceCard } from '../components/ui/Primitives';

export function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  if (!user) return null;

  const onSubmit = async (values: ChangePasswordInput) => {
    setServerError(null);
    try {
      const updated = await changePassword(
        values.currentPassword,
        values.newPassword,
        values.confirmPassword
      );
      navigate(getDefaultRouteForRole(updated.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-primary-50/40 flex items-center justify-center p-4">
      <SurfaceCard className="w-full max-w-lg p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-primary-100 text-primary-600 flex items-center justify-center">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1 className="font-display font-bold text-2xl text-slate-900">
            Ganti Kata Sandi Awal
          </h1>
          <p className="text-base text-slate-600">
            Halo <strong className="text-slate-900">{user.nama}</strong>, demi keamanan data
            kesehatan keluarga Anda, silakan ganti PIN/kata sandi awal sebelum melanjutkan.
          </p>
        </div>

        {serverError && <AlertBanner tone="danger" message={serverError} />}

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormField
            label="PIN / Kata Sandi Saat Ini"
            htmlFor="cp-current"
            required
            error={form.formState.errors.currentPassword?.message}
          >
            <Input
              id="cp-current"
              type="password"
              autoComplete="current-password"
              {...form.register('currentPassword')}
              hasError={Boolean(form.formState.errors.currentPassword)}
            />
          </FormField>

          <FormField
            label="Kata Sandi Baru"
            htmlFor="cp-new"
            required
            hint="Minimal 8 karakter, mudah Anda ingat tapi sulit ditebak orang lain."
            error={form.formState.errors.newPassword?.message}
          >
            <Input
              id="cp-new"
              type="password"
              autoComplete="new-password"
              {...form.register('newPassword')}
              hasError={Boolean(form.formState.errors.newPassword)}
            />
          </FormField>

          <FormField
            label="Ulangi Kata Sandi Baru"
            htmlFor="cp-confirm"
            required
            error={form.formState.errors.confirmPassword?.message}
          >
            <Input
              id="cp-confirm"
              type="password"
              autoComplete="new-password"
              {...form.register('confirmPassword')}
              hasError={Boolean(form.formState.errors.confirmPassword)}
            />
          </FormField>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Button
              type="submit"
              size="lg"
              className="flex-1"
              loading={form.formState.isSubmitting}
            >
              Simpan Kata Sandi Baru
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={handleLogout}>
              <LogOut className="w-4 h-4" />
              <span>Keluar</span>
            </Button>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}
