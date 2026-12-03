import React, { useState } from 'react';
import { User, UserRole } from '../../types';
import { hashPassword, sanitizeDocId } from '../../services/crypto';
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  Key,
  RotateCcw,
  User as UserIcon,
  Lock,
  CheckCircle,
  Cloud,
} from 'lucide-react';

interface UserManagementProps {
  users: User[];
  currentUser: User;
  onAddUser: (u: User) => Promise<void> | void;
  onUpdateUser: (id: string, u: Partial<User>) => Promise<void> | void;
  onDeleteUser: (id: string) => Promise<void> | void;
  onResetSystemData: () => void;
  onClearAttendance?: () => void;
}

export function UserManagement({
  users,
  currentUser,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  onResetSystemData,
  onClearAttendance,
}: UserManagementProps) {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('super_admin');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [allowAdminLogin, setAllowAdminLogin] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [passwordEditUserId, setPasswordEditUserId] = useState<string | null>(null);
  const [updatedPassword, setUpdatedPassword] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newName.trim() || !newPassword.trim()) return;

    const cleanUsername = newUsername.trim().toLowerCase();
    if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      alert(`Username "@${cleanUsername}" sudah digunakan. Gunakan username lain.`);
      return;
    }

    setIsSaving(true);
    try {
      const passwordHash = await hashPassword(newPassword);
      const userObj: User = {
        id: sanitizeDocId(`${cleanUsername}-${Date.now()}`, 'usr'),
        username: cleanUsername,
        name: newName.trim(),
        role: newRole,
        isAdmin: newRole === 'super_admin' ? true : allowAdminLogin,
        passwordHash,
        email: newEmail.trim() || undefined,
        createdAt: new Date().toISOString().split('T')[0],
      };

      await onAddUser(userObj);
      setNewUsername('');
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('super_admin');
      setAllowAdminLogin(true);
      setIsAddOpen(false);
      showNotice(`Akun @${cleanUsername} berhasil ditambahkan dan disinkronkan ke Cloud Database.`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveNewPassword = async (userId: string) => {
    if (!updatedPassword.trim()) return;
    setIsSaving(true);
    try {
      const passwordHash = await hashPassword(updatedPassword);
      await onUpdateUser(userId, { passwordHash });
      setPasswordEditUserId(null);
      setUpdatedPassword('');
      showNotice('Kata sandi admin berhasil diperbarui di database bersama.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleAdminLogin = async (u: User) => {
    if (u.id === currentUser.id) return;
    const nextAdmin = !(u.isAdmin === true || u.role === 'super_admin');
    await onUpdateUser(u.id, {
      isAdmin: nextAdmin,
      role: nextAdmin && u.role !== 'super_admin' ? u.role : u.role,
    });
    showNotice(
      nextAdmin
        ? `Akses login Admin untuk @${u.username} diaktifkan.`
        : `Akses login Admin untuk @${u.username} dinonaktifkan.`
    );
  };

  const adminCount = users.filter((u) => u.role === 'super_admin' || u.isAdmin).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase font-extrabold tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md">
            Hak Akses Admin & Database Akun
          </span>
          <h2 className="text-xl font-bold text-slate-900 mt-1">Manajemen Akun Admin</h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Login portal dikhususkan untuk akun Admin aktif ({adminCount} admin terdaftar). Semua perubahan akun langsung tersinkron bersama.
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(!isAddOpen)}
          className="flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Tambah Admin / Petugas</span>
        </button>
      </div>

      {feedbackMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Add User Form Drawer */}
      {isAddOpen && (
        <div className="bg-emerald-50/60 p-5 rounded-2xl border border-emerald-200 shadow-inner animate-fade-in">
          <h3 className="font-bold text-emerald-950 text-sm mb-3">
            Form Tambah Akun Baru (Tersinkron ke Database)
          </h3>
          <form onSubmit={handleAddSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap & Gelar *
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Ust. Ridwan, S.Pd.I"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Username Login *
              </label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="admin_tu"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kata Sandi Login *
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter..."
                minLength={4}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email (Opsional untuk Login Google Admin)
              </label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="admin@alittihad.sch.id"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Peran / Level
              </label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
              >
                <option value="super_admin">Super Admin (Akses Penuh)</option>
                <option value="staf_tu">Admin Staf Tata Usaha (TU)</option>
                <option value="guru">Admin Guru Piket / Wali Kelas</option>
              </select>
            </div>

            <div className="flex flex-col justify-end gap-2">
              {newRole !== 'super_admin' && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowAdminLogin}
                    onChange={(e) => setAllowAdminLogin(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span>Izinkan Login Portal Admin</span>
                </label>
              )}

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-sm transition active:scale-95"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan ke Database'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-3 py-2 border border-slate-200 bg-white text-slate-600 rounded-xl text-xs font-medium"
                >
                  Batal
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Role explanation cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
          <div className="flex items-center gap-2 mb-1.5 font-bold text-amber-900">
            <ShieldCheck className="w-4 h-4 text-amber-600" />
            <span>Super Admin</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            Akses penuh login portal, kelola database (tambah, upload, kurangi/hapus), dan kelola akun admin lain.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
          <div className="flex items-center gap-2 mb-1.5 font-bold text-emerald-900">
            <UserIcon className="w-4 h-4 text-emerald-600" />
            <span>Status Izin Login Admin</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            Hanya akun dengan status <b>Admin Aktif</b> yang dapat masuk melalui gerbang login portal presensi.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs">
          <div className="flex items-center gap-2 mb-1.5 font-bold text-blue-900">
            <Cloud className="w-4 h-4 text-blue-600" />
            <span>Sinkronisasi Cloud Real-Time</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            Penambahan admin, pembaruan kata sandi, serta pengurangan akun otomatis sinkron di semua perangkat admin.
          </p>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 text-sm">Daftar Akun Terdaftar di Database ({users.length})</h3>
          <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" />
            Kredensial Terenkripsi SHA-256
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {users.map((u) => {
            const isSelf = u.id === currentUser.id;
            const hasAdminAccess = u.role === 'super_admin' || u.isAdmin === true;

            return (
              <div
                key={u.id}
                className="p-4 space-y-3 hover:bg-slate-50 transition"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-sm">
                      {u.name.charAt(0)}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-bold text-slate-900 text-sm">{u.name}</h4>
                        {isSelf && (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                            Sedang Aktif
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            hasAdminAccess
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border border-slate-200'
                          }`}
                        >
                          {hasAdminAccess ? 'Login Admin: Diizinkan' : 'Login Admin: Terkunci'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 font-mono">
                        @{u.username} • {u.email || 'tanpa email'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                        u.role === 'super_admin'
                          ? 'bg-amber-100 text-amber-800'
                          : u.role === 'guru'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {u.role.replace('_', ' ')}
                    </span>

                    {!isSelf && u.role !== 'super_admin' && (
                      <button
                        onClick={() => handleToggleAdminLogin(u)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                          hasAdminAccess
                            ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {hasAdminAccess ? 'Cabut Izin Login' : 'Izinkan Login Admin'}
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setPasswordEditUserId(passwordEditUserId === u.id ? null : u.id);
                        setUpdatedPassword('');
                      }}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition flex items-center gap-1 cursor-pointer"
                    >
                      <Key className="w-3.5 h-3.5" />
                      <span>Ubah Sandi</span>
                    </button>

                    {users.length > 1 && !isSelf && (
                      <button
                        onClick={() => {
                          if (window.confirm(`Hapus akun ${u.name} dari database?`)) {
                            onDeleteUser(u.id);
                          }
                        }}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                        title="Hapus Akun dari Database"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {passwordEditUserId === u.id && (
                  <div className="pl-13 flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="password"
                      value={updatedPassword}
                      onChange={(e) => setUpdatedPassword(e.target.value)}
                      placeholder="Masukkan kata sandi baru..."
                      className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveNewPassword(u.id)}
                      disabled={isSaving || !updatedPassword.trim()}
                      className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition cursor-pointer"
                    >
                      Simpan Sandi
                    </button>
                    <button
                      type="button"
                      onClick={() => setPasswordEditUserId(null)}
                      className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-700"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Clean Slate & Reset Section */}
      <div className="space-y-3">
        {onClearAttendance && (
          <div className="p-5 rounded-2xl bg-rose-50/50 border border-rose-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800 flex items-center gap-1.5">
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Kosongkan Riwayat Presensi (Data Dummy Bersih)</span>
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Hapus seluruh data presensi di cloud database sehingga sistem bersih. Master data santri dan kategori tetap aman.
              </p>
            </div>

            <button
              onClick={() => {
                if (window.confirm('Kosongkan semua riwayat presensi di Cloud Database? Master data siswa tetap ada.')) {
                  onClearAttendance();
                  showNotice('Seluruh riwayat presensi di Cloud Database telah dikosongkan.');
                }
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              Kosongkan Log Presensi
            </button>
          </div>
        )}

        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4 text-amber-600" />
              <span>Pulihkan Database Awal (29 Santri XII 1)</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Kembalikan master santri XII 1 SMA IT AL ITTIHAD dan kategori jadwal standar ke Cloud Database (log presensi tetap kosong).
            </p>
          </div>

          <button
            onClick={() => {
              if (window.confirm('Pulihkan database ke data awal SMA IT AL ITTIHAD? Data upload/tambahan sebelumnya akan diganti data awal.')) {
                onResetSystemData();
              }
            }}
            className="px-4 py-2 bg-slate-200 hover:bg-rose-600 hover:text-white text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
          >
            Pulihkan Data Awal
          </button>
        </div>
      </div>
    </div>
  );
}
