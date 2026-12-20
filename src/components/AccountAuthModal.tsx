import { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cloud,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type { VerifiedAccountProfile } from '../services/accountService';
import { VexXLogo } from './VexXLogo';

interface AccountAuthModalProps {
  open: boolean;
  onClose: () => void;
  account: VerifiedAccountProfile | null;
  localAvatarUrl: string | null;
  authLoading: boolean;
  syncing: boolean;
  localGuestCount: number;
  onGoogleLogin: () => Promise<{ ok: boolean; message?: string }>;
  onEmailLogin: (email: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  onEmailRegister: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onForgotPassword: (email: string) => Promise<{ ok: boolean; message?: string }>;
  onUpdateDisplayName: (newName: string) => Promise<{ ok: boolean; message?: string }>;
  onUploadAvatar: (file: File) => Promise<{ ok: boolean; message?: string }>;
  onRemoveLocalAvatar: () => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onDeleteAccount: (currentPassword?: string) => Promise<{ ok: boolean; message?: string }>;
  onLogout: () => Promise<void>;
  onSyncLocalChats: () => Promise<{ ok: boolean; message?: string }>;
  onResendVerification?: () => Promise<{ ok: boolean; message?: string }>;
}

/**
 * Official Google 4-color "G" mark per Google Sign-In branding guidelines.
 */
export function GoogleBrandMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AccountAuthModal({
  open,
  onClose,
  account,
  localAvatarUrl,
  authLoading,
  syncing,
  localGuestCount,
  onGoogleLogin,
  onEmailLogin,
  onEmailRegister,
  onForgotPassword,
  onUpdateDisplayName,
  onUploadAvatar,
  onRemoveLocalAvatar,
  onChangePassword,
  onDeleteAccount,
  onLogout,
  onSyncLocalChats,
  onResendVerification,
}: AccountAuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [profileSection, setProfileSection] = useState<'overview' | 'edit' | 'password' | 'delete'>('overview');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [editName, setEditName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const effectiveAvatar = localAvatarUrl || account?.photoURL || null;

  const handleGoogle = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await onGoogleLogin();
    setBusy(false);
    if (res.ok) {
      setFeedback({ tone: 'ok', text: res.message || 'Berhasil masuk dengan akun Google.' });
    } else if (res.message) {
      setFeedback({ tone: 'err', text: res.message });
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (mode === 'forgot') {
      if (!email.trim()) {
        setFeedback({ tone: 'err', text: 'Masukkan email akun Anda untuk menerima tautan reset.' });
        return;
      }
      setBusy(true);
      const res = await onForgotPassword(email);
      setBusy(false);
      setFeedback({
        tone: res.ok ? 'ok' : 'err',
        text: res.message || (res.ok ? 'Tautan reset kata sandi telah dikirim ke email Anda.' : 'Gagal mengirim reset kata sandi.'),
      });
      return;
    }

    if (!email.trim() || !password) {
      setFeedback({ tone: 'err', text: 'Masukkan email dan kata sandi terlebih dahulu.' });
      return;
    }
    setBusy(true);
    const res =
      mode === 'login'
        ? await onEmailLogin(email, password)
        : await onEmailRegister(name, email, password);
    setBusy(false);
    if (res.ok) {
      setPassword('');
      setFeedback({ tone: 'ok', text: res.message || 'Berhasil.' });
    } else if (res.message) {
      setFeedback({ tone: 'err', text: res.message });
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      setFeedback({ tone: 'err', text: 'Nama pengguna tidak boleh kosong.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onUpdateDisplayName(editName);
    setBusy(false);
    setFeedback({ tone: res.ok ? 'ok' : 'err', text: res.message || (res.ok ? 'Nama berhasil diperbarui.' : 'Gagal memperbarui nama.') });
    if (res.ok) setProfileSection('overview');
  };

  const handleAvatarSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback({ tone: 'err', text: 'Pilih file foto berformat JPG, PNG, atau WebP.' });
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setFeedback({ tone: 'err', text: 'Ukuran foto profil maksimal 6 MB.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onUploadAvatar(file);
    setBusy(false);
    setFeedback({ tone: res.ok ? 'ok' : 'err', text: res.message || (res.ok ? 'Foto profil diperbarui di perangkat ini.' : 'Gagal memproses foto.') });
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 6) {
      setFeedback({ tone: 'err', text: 'Masukkan kata sandi lama dan kata sandi baru minimal 6 karakter.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onChangePassword(currentPassword, newPassword);
    setBusy(false);
    setFeedback({ tone: res.ok ? 'ok' : 'err', text: res.message || (res.ok ? 'Kata sandi berhasil diperbarui.' : 'Gagal mengganti kata sandi.') });
    if (res.ok) {
      setCurrentPassword('');
      setNewPassword('');
      setProfileSection('overview');
    }
  };

  const handleDeleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await onDeleteAccount(deletePassword || undefined);
    setBusy(false);
    if (res.ok) {
      setDeletePassword('');
      setProfileSection('overview');
      setFeedback(null);
      onClose();
    } else {
      setFeedback({ tone: 'err', text: res.message || 'Gagal menghapus akun.' });
    }
  };

  const handleSync = async () => {
    setFeedback(null);
    const res = await onSyncLocalChats();
    if (res.ok) {
      setFeedback({ tone: 'ok', text: res.message || 'Riwayat lokal berhasil disinkronkan.' });
    } else if (res.message) {
      setFeedback({ tone: 'err', text: res.message });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="VexX Account"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="vx-glass-strong vx-border-strong relative my-auto w-full max-w-md overflow-hidden rounded-3xl border p-6 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup jendela akun"
          className="vx-text-muted hover:vx-text absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-xl transition-colors hover:bg-white/10"
        >
          <X className="h-4.5 w-4.5" />
        </button>

        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <div className="vx-border flex h-11 w-11 items-center justify-center rounded-2xl border bg-black/25 dark:bg-white/[0.06]">
            <VexXLogo size={26} className="vx-text" />
          </div>
          <div>
            <h2 className="font-display vx-text text-xl font-semibold tracking-tight">
              VexX Account
            </h2>
            <p className="vx-text-muted text-xs">
              {account ? 'Profil, keamanan akun & sinkronisasi chat' : 'Masuk untuk sinkronisasi riwayat lintas perangkat'}
            </p>
          </div>
        </div>

        {/* Signed-in view */}
        {account ? (
          <div className="mt-5 space-y-4">
            {/* Compact avatar + identity header */}
            <div className="vx-border flex items-center gap-3.5 rounded-2xl border bg-black/[0.04] p-4 dark:bg-white/[0.04]">
              <div className="relative shrink-0">
                {effectiveAvatar ? (
                  <img
                    src={effectiveAvatar}
                    alt={account.displayName}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 rounded-full object-cover ring-1 ring-white/25"
                  />
                ) : (
                  <div className="vx-border flex h-14 w-14 items-center justify-center rounded-full border bg-white/10">
                    <UserRound className="vx-text h-6 w-6" />
                  </div>
                )}
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleAvatarSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  aria-label="Upload foto profil"
                  title="Upload foto profil"
                  className="vx-primary-btn absolute -right-1 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full shadow-md"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display vx-text truncate text-base font-semibold">
                  {account.displayName}
                </p>
                <p className="vx-text-muted truncate text-xs">{account.email}</p>
                <p className="vx-text-subtle mt-1 flex items-center gap-1.5 text-[11px]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {account.provider === 'google.com' ? 'Google Account' : 'Email Account'}
                    {account.backendVerified ? ' · Token terverifikasi' : ''}
                  </span>
                </p>
              </div>
            </div>

            {localAvatarUrl && (
              <div className="flex items-center justify-between px-1 text-[11px]">
                <span className="vx-text-subtle">Foto profil kustom tersimpan di perangkat ini.</span>
                <button
                  type="button"
                  onClick={() => void onRemoveLocalAvatar()}
                  className="vx-text-muted hover:vx-text underline underline-offset-4"
                >
                  Reset foto
                </button>
              </div>
            )}

            {/* Profile Action Tabs */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setProfileSection(profileSection === 'edit' ? 'overview' : 'edit');
                  setEditName(account.displayName);
                  setFeedback(null);
                }}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                  profileSection === 'edit'
                    ? 'vx-primary-btn border-transparent'
                    : 'vx-border vx-text-muted hover:vx-text'
                }`}
              >
                <Pencil className="h-3 w-3" />
                <span>Edit Profil</span>
              </button>

              {account.provider === 'password' && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileSection(profileSection === 'password' ? 'overview' : 'password');
                    setFeedback(null);
                  }}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                    profileSection === 'password'
                      ? 'vx-primary-btn border-transparent'
                      : 'vx-border vx-text-muted hover:vx-text'
                  }`}
                >
                  <KeyRound className="h-3 w-3" />
                  <span>Ganti Password</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setProfileSection(profileSection === 'delete' ? 'overview' : 'delete');
                  setFeedback(null);
                }}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                  profileSection === 'delete'
                    ? 'border-rose-500/40 bg-rose-500/20 text-rose-700 dark:text-rose-200'
                    : 'vx-border vx-text-muted hover:text-rose-500'
                }`}
              >
                <Trash2 className="h-3 w-3" />
                <span>Hapus Akun</span>
              </button>
            </div>

            {profileSection === 'edit' && (
              <form onSubmit={(e) => void handleSaveName(e)} className="vx-border space-y-2.5 rounded-2xl border p-3.5">
                <label htmlFor="vx-edit-username" className="vx-text-muted block text-xs">
                  Username / Nama Tampilan
                </label>
                <input
                  id="vx-edit-username"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={100}
                  className="vx-surface-card vx-border vx-text min-h-[40px] w-full rounded-xl border px-3 text-sm focus:border-silver/60 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setProfileSection('overview')}
                    className="vx-text-muted hover:vx-text px-3 text-xs"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="vx-primary-btn min-h-[36px] rounded-xl px-4 text-xs font-semibold disabled:opacity-60"
                  >
                    {busy ? 'Menyimpan...' : 'Simpan Nama'}
                  </button>
                </div>
              </form>
            )}

            {profileSection === 'password' && (
              <form onSubmit={(e) => void handlePasswordChangeSubmit(e)} className="vx-border space-y-2.5 rounded-2xl border p-3.5">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Kata sandi saat ini"
                  autoComplete="current-password"
                  className="vx-surface-card vx-border vx-text min-h-[40px] w-full rounded-xl border px-3 text-sm focus:border-silver/60 focus:outline-none"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Kata sandi baru (minimal 6 karakter)"
                  autoComplete="new-password"
                  className="vx-surface-card vx-border vx-text min-h-[40px] w-full rounded-xl border px-3 text-sm focus:border-silver/60 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setProfileSection('overview')}
                    className="vx-text-muted hover:vx-text px-3 text-xs"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="vx-primary-btn min-h-[36px] rounded-xl px-4 text-xs font-semibold disabled:opacity-60"
                  >
                    {busy ? 'Memperbarui...' : 'Perbarui Password'}
                  </button>
                </div>
              </form>
            )}

            {profileSection === 'delete' && (
              <form
                onSubmit={(e) => void handleDeleteSubmit(e)}
                className="space-y-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/[0.08] p-3.5 text-xs"
              >
                <p className="font-medium text-rose-700 dark:text-rose-200">
                  Menghapus akun akan menghapus profil serta riwayat percakapan cloud akun ini secara permanen.
                </p>
                {account.provider === 'password' && (
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Konfirmasi kata sandi saat ini"
                    autoComplete="current-password"
                    className="vx-surface-card vx-border vx-text min-h-[38px] w-full rounded-xl border px-3 text-xs focus:outline-none"
                  />
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setProfileSection('overview')}
                    className="vx-text-muted hover:vx-text px-3 text-xs"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[36px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                  >
                    {busy ? 'Menghapus...' : 'Ya, Hapus Akun'}
                  </button>
                </div>
              </form>
            )}

            {profileSection === 'overview' && account.googleAccountId && (
              <div className="vx-border rounded-xl border bg-black/[0.02] px-3.5 py-2.5 text-xs dark:bg-white/[0.02]">
                <span className="vx-text-subtle">Google ID: </span>
                <span className="font-mono vx-text-muted break-all">{account.googleAccountId}</span>
              </div>
            )}

            {!account.emailVerified && onResendVerification && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                <p>
                  Email belum terverifikasi. Verifikasi email Anda untuk mengaktifkan sinkronisasi cloud lintas perangkat.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void onResendVerification().then((r) =>
                      setFeedback({
                        tone: r.ok ? 'ok' : 'err',
                        text: r.message || 'Email verifikasi dikirim.',
                      })
                    )
                  }
                  className="mt-2 font-semibold underline underline-offset-4"
                >
                  Kirim ulang email verifikasi
                </button>
              </div>
            )}

            {account.emailVerified && localGuestCount > 0 && (
              <div className="vx-border flex items-center justify-between gap-3 rounded-2xl border bg-black/[0.03] px-4 py-3 text-xs dark:bg-white/[0.04]">
                <div className="flex items-center gap-2">
                  <Cloud className="vx-text-muted h-4 w-4 shrink-0" />
                  <span className="vx-text-muted">
                    {localGuestCount} chat lokal siap disinkronkan.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSync()}
                  disabled={syncing}
                  className="vx-primary-btn inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-60"
                >
                  {syncing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Sinkronkan</span>
                </button>
              </div>
            )}

            {feedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  feedback.tone === 'ok'
                    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                    : 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                }`}
              >
                {feedback.tone === 'ok' && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="vx-border vx-text-muted hover:vx-text min-h-[42px] rounded-xl border px-4 text-xs font-medium"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => void onLogout().then(() => setFeedback(null))}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-500/20 dark:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        ) : (
          /* Signed-out login / register / forgot view */
          <div className="mt-5 space-y-4">
            {mode !== 'forgot' && (
              <>
                <button
                  type="button"
                  onClick={() => void handleGoogle()}
                  disabled={busy || authLoading}
                  className="flex min-h-[46px] w-full items-center justify-center gap-3 rounded-xl border border-black/10 bg-white px-4 text-sm font-semibold text-[#1F1F1F] shadow-sm transition-all hover:bg-[#F3F4F6] active:scale-[0.99] disabled:opacity-60"
                >
                  {busy ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin text-[#4285F4]" />
                  ) : (
                    <GoogleBrandMark size={18} />
                  )}
                  <span>Continue with Google</span>
                </button>

                <div className="flex items-center gap-3">
                  <div className="vx-border h-px flex-1 border-t" />
                  <span className="vx-text-subtle text-[11px] font-medium">atau dengan email</span>
                  <div className="vx-border h-px flex-1 border-t" />
                </div>
              </>
            )}

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
              {mode === 'register' && (
                <div>
                  <label htmlFor="vx-auth-name" className="vx-text-muted mb-1 block text-xs">
                    Nama Lengkap
                  </label>
                  <input
                    id="vx-auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama Anda"
                    autoComplete="name"
                    className="vx-surface-card vx-border vx-text placeholder:vx-text-subtle min-h-[42px] w-full rounded-xl border px-3.5 text-sm focus:border-silver/60 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="vx-auth-email" className="vx-text-muted mb-1 block text-xs">
                  Email
                </label>
                <input
                  id="vx-auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  autoComplete="email"
                  className="vx-surface-card vx-border vx-text placeholder:vx-text-subtle min-h-[42px] w-full rounded-xl border px-3.5 text-sm focus:border-silver/60 focus:outline-none"
                />
              </div>

              {mode !== 'forgot' && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor="vx-auth-pass" className="vx-text-muted text-xs">
                      Kata Sandi
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setFeedback(null);
                        }}
                        className="vx-text-subtle hover:vx-text text-[11px] underline-offset-4 hover:underline"
                      >
                        Lupa password?
                      </button>
                    )}
                  </div>
                  <input
                    id="vx-auth-pass"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="vx-surface-card vx-border vx-text placeholder:vx-text-subtle min-h-[42px] w-full rounded-xl border px-3.5 text-sm focus:border-silver/60 focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="vx-primary-btn inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
                <span>
                  {mode === 'login'
                    ? 'Masuk dengan Email'
                    : mode === 'register'
                      ? 'Daftar Akun Baru'
                      : 'Kirim Tautan Reset Password'}
                </span>
              </button>
            </form>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setFeedback(null);
                }}
                className="vx-text-muted hover:vx-text underline-offset-4 hover:underline"
              >
                {mode === 'login'
                  ? 'Belum punya akun? Daftar'
                  : 'Kembali ke Masuk'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="vx-text-muted hover:vx-text font-medium"
              >
                Lanjutkan sebagai Tamu
              </button>
            </div>

            {feedback && (
              <div
                role="alert"
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                  feedback.tone === 'ok'
                    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                    : 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        )}

        <p className="vx-text-subtle mt-5 text-center text-[11px] leading-relaxed">
          Login VexX Account digunakan untuk autentikasi &amp; sinkronisasi chat — terpisah dari Gemini API Key Manager Anda.
        </p>
      </div>
    </div>
  );
}
