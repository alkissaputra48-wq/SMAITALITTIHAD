import React, { useState } from 'react';
import { User } from '../../types';
import { SchoolLogo } from '../common/SchoolLogo';
import { hashPassword } from '../../services/crypto';
import { DEFAULT_USERS } from '../../services/storage';
import {
  Lock,
  User as UserIcon,
  LogIn,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  Database,
  Loader2,
} from 'lucide-react';

const PRIMARY_ADMIN_EMAIL = 'alkis.saputra48@guru.sma.belajar.id';
const PRIMARY_ALKIS_DIGEST = '1485345f298cbc9e7381a18f4d08710fd30e67da5f0613d713ad97d87d2a1f46';

interface LoginModalProps {
  onLoginSuccess: (user: User, driveToken?: string) => void;
  onGoogleAdminLogin?: () => Promise<{ email: string; accessToken: string } | null>;
  users: User[];
  isDbSyncing?: boolean;
  schoolName?: string;
  yayasanName?: string;
  motto?: string;
}

export function LoginModal({
  onLoginSuccess,
  onGoogleAdminLogin,
  users,
  isDbSyncing = false,
  schoolName = 'SMA IT AL ITTIHAD',
  yayasanName = 'YAYASAN KESATUAN PENDIDIKAN ISLAM AL ITTIHAD',
  motto = 'Alquran Akhlak Prestasi',
}: LoginModalProps) {
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAuthorizedAdmin = (u: User) =>
    u.role === 'super_admin' ||
    u.isAdmin === true ||
    u.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedInput = usernameOrEmail.trim().toLowerCase();
    if (!trimmedInput || !password) {
      setErrorMsg('Masukkan username / email dan kata sandi Admin terlebih dahulu.');
      return;
    }

    setIsSubmitting(true);
    try {
      let matched = users.find(
        (u) =>
          u.username.toLowerCase() === trimmedInput ||
          (u.email && u.email.toLowerCase() === trimmedInput)
      );

      // Fallback to primary bootstrap admin if email/username matches primary admin
      if (!matched && (trimmedInput === 'alkis' || trimmedInput === PRIMARY_ADMIN_EMAIL)) {
        matched = DEFAULT_USERS[0];
      }

      if (!matched) {
        setErrorMsg('Akun tidak ditemukan dalam database Admin.');
        return;
      }

      if (!isAuthorizedAdmin(matched)) {
        setErrorMsg('Akses ditolak: Portal ini khusus untuk Admin yang berwenang.');
        return;
      }

      const enteredHash = await hashPassword(password);
      const isPrimaryAlkis =
        matched.username.toLowerCase() === 'alkis' ||
        matched.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL;
      const expectedHash = matched.passwordHash || (isPrimaryAlkis ? PRIMARY_ALKIS_DIGEST : '');

      if (!expectedHash || enteredHash !== expectedHash) {
        setErrorMsg('Username/email atau kata sandi Admin tidak sesuai.');
        return;
      }

      onLoginSuccess({
        ...matched,
        isAdmin: true,
        email: matched.email || (isPrimaryAlkis ? PRIMARY_ADMIN_EMAIL : undefined),
        lastLoginAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Login error:', err);
      setErrorMsg('Terjadi kesalahan saat memverifikasi kredensial.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!onGoogleAdminLogin) return;
    setErrorMsg(null);
    setIsGoogleLoading(true);
    try {
      const res = await onGoogleAdminLogin();
      if (!res || !res.email) {
        setErrorMsg('Login Google dibatalkan atau email tidak ditemukan.');
        return;
      }

      const normalizedEmail = res.email.trim().toLowerCase();
      let matchedAdmin = users.find(
        (u) => u.email && u.email.toLowerCase() === normalizedEmail && isAuthorizedAdmin(u)
      );

      // Explicitly authorize primary admin email even if local list lacked email field
      if (!matchedAdmin && normalizedEmail === PRIMARY_ADMIN_EMAIL) {
        matchedAdmin =
          users.find((u) => u.username.toLowerCase() === 'alkis') || DEFAULT_USERS[0];
      }

      if (!matchedAdmin) {
        setErrorMsg(`Email Google (${res.email}) belum terdaftar sebagai Admin yang diizinkan.`);
        return;
      }

      onLoginSuccess(
        {
          ...matchedAdmin,
          email: res.email,
          isAdmin: true,
          lastLoginAt: new Date().toISOString(),
        },
        res.accessToken || undefined
      );
    } catch (err) {
      console.error('Google Admin login error:', err);
      setErrorMsg('Gagal melakukan verifikasi akun Google Admin. Pastikan popup browser diizinkan.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 relative overflow-hidden">
      {/* Subtle Decorative Rings */}
      <div className="absolute -left-24 -top-24 w-96 h-96 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
      <div className="absolute -right-24 -bottom-24 w-96 h-96 rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden">
        {/* School Identity Header */}
        <div className="bg-gradient-to-br from-emerald-800 via-emerald-900 to-teal-950 p-7 text-white text-center relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full border-8 border-emerald-500/20 pointer-events-none" />

          <div className="flex justify-center mb-3">
            <SchoolLogo size="lg" />
          </div>

          <p className="text-[10px] font-bold tracking-widest uppercase text-emerald-200">
            {yayasanName}
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-wide text-white mt-0.5">
            {schoolName}
          </h1>
          <p className="text-[11px] text-amber-300 font-semibold mt-1">
            Motto: "{motto}"
          </p>

          <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-bold text-white">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
            <span>Akses Terbatas • Khusus Administrator</span>
          </div>
        </div>

        {/* Login Form */}
        <div className="p-6 sm:p-7 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Username atau Email Admin
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  autoComplete="username"
                  value={usernameOrEmail}
                  onChange={(e) => setUsernameOrEmail(e.target.value)}
                  placeholder="alkis atau email admin..."
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi..."
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 p-0.5"
                  aria-label="Tampilkan kata sandi"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl font-bold text-sm shadow-md shadow-emerald-700/20 transition active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>{isSubmitting ? 'Memverifikasi...' : 'Masuk Portal Admin'}</span>
            </button>
          </form>

          {onGoogleAdminLogin && (
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <div className="text-center text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Atau Verifikasi Akun Google Admin
              </div>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isGoogleLoading}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{isGoogleLoading ? 'Menghubungkan Google...' : 'Masuk dengan Google Admin'}</span>
              </button>
              <p className="text-[11px] text-center text-slate-400">
                Email Admin utama yang diizinkan: <span className="font-mono text-emerald-700 font-semibold">{PRIMARY_ADMIN_EMAIL}</span>
              </p>
            </div>
          )}

          {/* Sync Status Notice */}
          <div className="pt-2 flex items-center justify-center gap-2 text-[11px] text-slate-500">
            <Database className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              {isDbSyncing
                ? 'Menyinkronkan akun dengan Cloud Database...'
                : 'Database bersama aktif & tersinkron otomatis'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
