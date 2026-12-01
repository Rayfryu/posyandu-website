import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { StaffLayout } from '../../components/layout/StaffLayout';
import {
  AlertBanner,
  Button,
  ClinicalStatusText,
  FormField,
  Input,
  SurfaceCard,
} from '../../components/ui/Primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth/context';
import type { ManagedUserRecord, UserRole } from '../../lib/types';
import { ROLE_LABELS } from '../../lib/utils';

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'kader', label: 'Kader Posyandu' },
  { value: 'bidan', label: 'Bidan Desa' },
  { value: 'admin', label: 'Admin Posyandu' },
  { value: 'orang_tua', label: 'Orang Tua' },
];

export function PenggunaPage() {
  const { user: currentUser } = useAuth();
  const [items, setItems] = useState<ManagedUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [roleFilter, setRoleFilter] = useState<'semua' | UserRole>('semua');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal tambah pengguna
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [nama, setNama] = useState('');
  const [role, setRole] = useState<UserRole>('kader');
  const [email, setEmail] = useState('');
  const [noHp, setNoHp] = useState('');
  const [password, setPassword] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [savingCreate, setSavingCreate] = useState(false);

  // Modal kredensial sekali tampil
  const [credentialModal, setCredentialModal] = useState<{
    nama: string;
    role: UserRole;
    identifier: string;
    secret: string;
    mode: 'create' | 'reset';
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Modal reset password
  const [resetTarget, setResetTarget] = useState<ManagedUserRecord | null>(null);
  const [customResetSecret, setCustomResetSecret] = useState('');
  const [savingReset, setSavingReset] = useState(false);

  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ items: ManagedUserRecord[] }>('/api/pengguna');
      setItems(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (roleFilter !== 'semua' && item.role !== roleFilter) return false;
      if (q) {
        const childrenStr = (item.linked_children ?? []).map((c) => c.nama).join(' ');
        const hay = `${item.nama} ${item.email ?? ''} ${item.no_hp ?? ''} ${childrenStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, roleFilter, searchQuery]);

  const stats = useMemo(
    () => ({
      total: items.length,
      aktif: items.filter((i) => i.aktif).length,
      staf: items.filter((i) => i.role !== 'orang_tua').length,
      orangTua: items.filter((i) => i.role === 'orang_tua').length,
    }),
    [items]
  );

  const resetCreateForm = () => {
    setNama('');
    setRole('kader');
    setEmail('');
    setNoHp('');
    setPassword('');
    setMustChangePassword(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreate(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiFetch<{
        user: ManagedUserRecord;
        temporarySecret: string | null;
      }>('/api/pengguna', {
        method: 'POST',
        body: JSON.stringify({
          nama,
          role,
          email: role === 'orang_tua' ? '' : email,
          no_hp: noHp,
          password: password.trim() || '',
          must_change_password: mustChangePassword,
        }),
      });

      setShowCreateModal(false);
      const identifier =
        role === 'orang_tua' ? noHp : res.user.email || email;
      if (res.temporarySecret) {
        setCopiedSecret(false);
        setCredentialModal({
          nama: res.user.nama,
          role: res.user.role,
          identifier,
          secret: res.temporarySecret,
          mode: 'create',
        });
      } else {
        setNoticeMsg(`Akun ${res.user.nama} (${ROLE_LABELS[res.user.role]}) berhasil dibuat.`);
      }
      resetCreateForm();
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun pengguna.');
    } finally {
      setSavingCreate(false);
    }
  };

  const handleToggleStatus = async (target: ManagedUserRecord) => {
    setTogglingId(target.id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await apiFetch(`/api/pengguna/${target.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ aktif: !target.aktif }),
      });
      setNoticeMsg(
        `Akun ${target.nama} berhasil ${!target.aktif ? 'diaktifkan kembali' : 'dinonaktifkan'}.`
      );
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah status akun.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSavingReset(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiFetch<{
        user: ManagedUserRecord;
        temporarySecret: string;
      }>(`/api/pengguna/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({
          newPassword: customResetSecret.trim() || '',
        }),
      });

      const identifier =
        resetTarget.role === 'orang_tua'
          ? resetTarget.no_hp || '-'
          : resetTarget.email || '-';
      setResetTarget(null);
      setCustomResetSecret('');
      setCopiedSecret(false);
      setCredentialModal({
        nama: res.user.nama,
        role: res.user.role,
        identifier,
        secret: res.temporarySecret,
        mode: 'reset',
      });
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mereset kata sandi pengguna.');
    } finally {
      setSavingReset(false);
    }
  };

  const handleCopySecret = async () => {
    if (!credentialModal) return;
    try {
      await navigator.clipboard.writeText(credentialModal.secret);
      setCopiedSecret(true);
    } catch {
      setCopiedSecret(false);
    }
  };

  return (
    <StaffLayout pageTitle="Manajemen Pengguna">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Manajemen Akun Pengguna
            </h2>
            <p className="text-base text-slate-600">
              Kelola akun Admin, Bidan, Kader, dan Orang Tua. Reset kata sandi mewajibkan pengguna mengganti sandi saat masuk kembali.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              resetCreateForm();
              setShowCreateModal(true);
            }}
          >
            <UserPlus className="w-5 h-5" />
            <span>Tambah Pengguna</span>
          </Button>
        </div>

        {errorMsg && <AlertBanner tone="danger" message={errorMsg} />}
        {noticeMsg && <AlertBanner tone="normal" message={noticeMsg} />}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Total Akun</p>
            <p className="font-display font-bold text-2xl text-slate-900 tabular-nums">
              {stats.total}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Akun Aktif</p>
            <p className="font-display font-bold text-2xl text-clinical-normal tabular-nums">
              {stats.aktif}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Staf (Admin/Bidan/Kader)</p>
            <p className="font-display font-bold text-2xl text-primary-700 tabular-nums">
              {stats.staf}
            </p>
          </SurfaceCard>
          <SurfaceCard className="p-4 lg:p-5 space-y-1">
            <p className="text-sm text-slate-500">Akun Orang Tua</p>
            <p className="font-display font-bold text-2xl text-slate-900 tabular-nums">
              {stats.orangTua}
            </p>
          </SurfaceCard>
        </div>

        {/* Filter & Search */}
        <SurfaceCard className="p-4 lg:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'semua', label: 'Semua Peran' },
                  { id: 'admin', label: 'Admin' },
                  { id: 'bidan', label: 'Bidan' },
                  { id: 'kader', label: 'Kader' },
                  { id: 'orang_tua', label: 'Orang Tua' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    roleFilter === tab.id
                      ? 'bg-primary-500 text-white'
                      : 'bg-primary-50 text-slate-700 hover:bg-primary-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 lg:max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, email, HP, atau nama anak..."
                className="pl-10 min-h-[44px]"
              />
            </div>
          </div>
        </SurfaceCard>

        {/* Daftar Pengguna */}
        {loading ? (
          <SurfaceCard className="p-8 text-center text-slate-500">
            Memuat daftar pengguna...
          </SurfaceCard>
        ) : filteredItems.length === 0 ? (
          <SurfaceCard className="p-8 text-center text-slate-500">
            Tidak ada pengguna yang cocok dengan pencarian atau filter.
          </SurfaceCard>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const isSelf = currentUser?.id === item.id;
              return (
                <SurfaceCard
                  key={item.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-primary-700">
                        {ROLE_LABELS[item.role]}
                      </span>
                      <span className="text-slate-300">·</span>
                      {item.aktif ? (
                        <ClinicalStatusText tone="normal" label="Aktif" />
                      ) : (
                        <ClinicalStatusText tone="danger" label="Nonaktif" />
                      )}
                      {item.must_change_password && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-clinical-warning font-medium">
                            Wajib Ganti Sandi/PIN
                          </span>
                        </>
                      )}
                      {isSelf && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500 font-medium">Akun Anda</span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display font-bold text-lg text-slate-900">
                      {item.nama}
                    </h3>

                    <p className="text-sm text-slate-600">
                      {item.role === 'orang_tua' ? (
                        <>No. HP: {item.no_hp || '-'}</>
                      ) : (
                        <>
                          Email: {item.email || '-'}
                          {item.no_hp ? ` · HP: ${item.no_hp}` : ''}
                        </>
                      )}
                    </p>

                    {item.role === 'orang_tua' && (
                      <p className="text-sm text-slate-600">
                        Anak terhubung:{' '}
                        {item.linked_children && item.linked_children.length > 0
                          ? item.linked_children.map((c) => c.nama).join(' · ')
                          : 'Belum terhubung dengan data balita'}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setResetTarget(item);
                        setCustomResetSecret('');
                      }}
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>Reset Sandi</span>
                    </Button>

                    <Button
                      type="button"
                      variant={item.aktif ? 'outline' : 'secondary'}
                      disabled={isSelf && item.aktif}
                      loading={togglingId === item.id}
                      onClick={() => void handleToggleStatus(item)}
                      title={
                        isSelf && item.aktif
                          ? 'Anda tidak dapat menonaktifkan akun sendiri'
                          : undefined
                      }
                    >
                      {item.aktif ? (
                        <>
                          <UserX className="w-4 h-4" />
                          <span>Nonaktifkan</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-4 h-4" />
                          <span>Aktifkan</span>
                        </>
                      )}
                    </Button>
                  </div>
                </SurfaceCard>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Tambah Pengguna */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-create-user"
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <SurfaceCard className="w-full max-w-lg p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="modal-create-user" className="font-display font-bold text-xl text-slate-900">
                  Tambah Pengguna Baru
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Akun staf masuk memakai email & sandi; akun Orang Tua memakai No. HP & PIN 6 digit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateUser(e)} className="space-y-4">
              <FormField label="Peran Akun" htmlFor="user-role" required>
                <select
                  id="user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-base text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Nama Lengkap" htmlFor="user-nama" required>
                <Input
                  id="user-nama"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Bidan Siti Rahmawati"
                />
              </FormField>

              {role !== 'orang_tua' ? (
                <FormField label="Email Login Staf" htmlFor="user-email" required>
                  <Input
                    id="user-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staf@posyandu.id"
                  />
                </FormField>
              ) : null}

              <FormField
                label={role === 'orang_tua' ? 'Nomor HP (Login Orang Tua)' : 'Nomor HP (Opsional)'}
                htmlFor="user-hp"
                required={role === 'orang_tua'}
              >
                <Input
                  id="user-hp"
                  required={role === 'orang_tua'}
                  value={noHp}
                  onChange={(e) => setNoHp(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                />
              </FormField>

              <FormField
                label={
                  role === 'orang_tua'
                    ? 'PIN Awal (Kosongkan untuk acak 6 digit)'
                    : 'Kata Sandi Awal (Kosongkan untuk acak otomatis)'
                }
                htmlFor="user-pass"
                hint="Minimal 6 karakter jika diisi manual. Jika dikosongkan, sistem akan membuatkan kredensial acak sekali tampil."
              >
                <Input
                  id="user-pass"
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kosongkan agar dibuatkan otomatis"
                />
              </FormField>

              <label className="flex items-center gap-3 min-h-[44px] cursor-pointer text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="w-5 h-5 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                />
                <span>Wajibkan ganti sandi/PIN saat login pertama kali</span>
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateModal(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" loading={savingCreate}>
                  <Plus className="w-4 h-4" />
                  <span>Buat Akun</span>
                </Button>
              </div>
            </form>
          </SurfaceCard>
        </div>
      )}

      {/* Modal Reset Kata Sandi */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-reset-pass"
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <SurfaceCard className="w-full max-w-md p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="modal-reset-pass" className="font-display font-bold text-xl text-slate-900">
                  Reset Kata Sandi / PIN
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {resetTarget.nama} · {ROLE_LABELS[resetTarget.role]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleResetPassword(e)} className="space-y-4">
              <FormField
                label="Sandi / PIN Baru (Opsional)"
                htmlFor="reset-secret"
                hint="Kosongkan untuk membuat sandi/PIN acak baru. Pengguna otomatis diwajibkan menggantinya setelah login."
              >
                <Input
                  id="reset-secret"
                  value={customResetSecret}
                  onChange={(e) => setCustomResetSecret(e.target.value)}
                  placeholder="Minimal 6 karakter atau kosongkan"
                />
              </FormField>

              <div className="flex justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setResetTarget(null)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" loading={savingReset}>
                  <KeyRound className="w-4 h-4" />
                  <span>Reset Sekarang</span>
                </Button>
              </div>
            </form>
          </SurfaceCard>
        </div>
      )}

      {/* Modal Kredensial Sekali Tampil */}
      {credentialModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-secret-once"
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <SurfaceCard className="w-full max-w-md p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 id="modal-secret-once" className="font-display font-bold text-xl text-slate-900">
                  {credentialModal.mode === 'create'
                    ? 'Akun Berhasil Dibuat'
                    : 'Kata Sandi / PIN Direset'}
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Catat dan serahkan kredensial ini kepada pengguna. Sandi sementara hanya ditampilkan satu kali.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-primary-50/70 border border-primary-200 p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Nama</span>
                <span className="font-semibold text-slate-900">{credentialModal.nama}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">Peran</span>
                <span className="font-semibold text-slate-900">
                  {ROLE_LABELS[credentialModal.role]}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">
                  {credentialModal.role === 'orang_tua' ? 'No. HP Login' : 'Email Login'}
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {credentialModal.identifier}
                </span>
              </div>
              <div className="pt-2 border-t border-primary-200/80 flex items-center justify-between gap-2">
                <span className="text-slate-600">Sandi / PIN Sementara</span>
                <span className="font-mono font-bold text-lg text-primary-700 select-all">
                  {credentialModal.secret}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" onClick={() => void handleCopySecret()}>
                {copiedSecret ? (
                  <>
                    <Check className="w-4 h-4 text-clinical-normal" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Salin Sandi</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => setCredentialModal(null)}
              >
                Selesai
              </Button>
            </div>
          </SurfaceCard>
        </div>
      )}
    </StaffLayout>
  );
}
