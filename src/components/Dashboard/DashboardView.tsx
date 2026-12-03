import { useMemo } from 'react';
import { AttendanceCategory, AttendanceRecord, Student, User } from '../../types';
import { StatCard } from './StatCard';
import { PrayerTracker } from './PrayerTracker';
import { ClassOverview } from './ClassOverview';
import { LiveFeed } from './LiveFeed';
import {
  Users,
  CheckCircle,
  Clock,
  HeartPulse,
  AlertTriangle,
  QrCode,
  FileSpreadsheet,
  Sparkles,
  Calendar,
  UserMinus,
  Hourglass,
} from 'lucide-react';

interface DashboardViewProps {
  students: Student[];
  categories: AttendanceCategory[];
  attendanceRecords: AttendanceRecord[];
  currentUser: User;
  onNavigate: (tab: string) => void;
  onQuickScan: () => void;
  onManualAttendance: () => void;
  onOpenAbsentInput?: (classId?: string) => void;
  onQuickMarkAbsent?: (
    student: Student,
    status: 'izin' | 'sakit' | 'alpa',
    categoryId?: string
  ) => void;
  onSyncApi: () => void;
  onSendWhatsApp: (record: AttendanceRecord) => void;
  onSelectClassFilter?: (className: string) => void;
}

export function DashboardView({
  students,
  categories,
  attendanceRecords,
  currentUser,
  onNavigate,
  onQuickScan,
  onManualAttendance,
  onOpenAbsentInput,
  onQuickMarkAbsent,
  onSendWhatsApp,
  onSelectClassFilter,
}: DashboardViewProps) {
  const todayStr = new Date().toISOString().split('T')[0];

  const activeStudents = useMemo(() => students.filter((s) => s.status === 'aktif'), [students]);
  const totalStudents = activeStudents.length;

  const todayRecords = useMemo(() => {
    return attendanceRecords.filter((r) => r.date === todayStr);
  }, [attendanceRecords, todayStr]);

  // Aggregate unique students attendance today (primary morning check-in or latest primary)
  const metrics = useMemo(() => {
    const morningCat = categories.find((c) => c.code === 'PAGI') || categories[0];
    const morningRecs = morningCat
      ? todayRecords.filter((r) => r.categoryId === morningCat.id)
      : todayRecords;

    const hadir = morningRecs.filter((r) => r.status === 'hadir').length;
    const terlambat = morningRecs.filter((r) => r.status === 'terlambat').length;
    const izin = morningRecs.filter((r) => r.status === 'izin').length;
    const sakit = morningRecs.filter((r) => r.status === 'sakit').length;
    const alpa = morningRecs.filter((r) => r.status === 'alpa').length;

    const recordedStudentIds = new Set(morningRecs.map((r) => r.studentId));
    const belumAbsen = Math.max(0, totalStudents - recordedStudentIds.size);

    return {
      hadirTotal: hadir + terlambat,
      hadir,
      terlambat,
      izinSakit: izin + sakit,
      alpa,
      belumAbsen,
    };
  }, [categories, todayRecords, totalStudents]);

  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const classCount = useMemo(
    () => new Set(activeStudents.map((s) => s.classId)).size,
    [activeStudents]
  );

  return (
    <div className="space-y-6">
      {/* Top Welcome & Quick Actions Bar */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-800 via-emerald-900 to-teal-950 p-6 md:p-8 text-white shadow-xl border border-emerald-700/60">
        <div className="absolute -right-10 -bottom-10 w-64 h-64 rounded-full border-[24px] border-emerald-500/10 pointer-events-none" />
        <div className="absolute right-40 top-0 w-32 h-32 rounded-full bg-amber-400/10 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Portal Presensi Digital SMA IT AL ITTIHAD</span>
              <span>·</span>
              <span className="text-amber-300 font-mono">Alquran Akhlak Prestasi</span>
            </div>

            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              Ahlan Wa Sahlan, {currentUser.name.split(',')[0]}!
            </h1>

            <p className="text-emerald-100 text-xs md:text-sm max-w-2xl leading-relaxed">
              Pantau jumlah siswa yang hadir dan belum absen per kelas secara real-time, serta catat siswa yang Izin, Sakit, atau Alpa langsung ke database bersama.
            </p>

            <div className="flex items-center gap-2 pt-1 text-xs text-emerald-300 font-medium">
              <Calendar className="w-4 h-4 text-amber-300" />
              <span>{todayFormatted}</span>
            </div>
          </div>

          {/* Quick Command Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onQuickScan}
              className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-emerald-950 font-bold text-xs sm:text-sm shadow-lg shadow-amber-400/20 transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <QrCode className="w-4 h-4 text-emerald-950" />
              <span>Scan QR Code</span>
            </button>

            <button
              type="button"
              onClick={() => (onOpenAbsentInput ? onOpenAbsentInput('all') : onNavigate('izin_sakit_alpa'))}
              className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-xs sm:text-sm backdrop-blur-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <UserMinus className="w-4 h-4 text-amber-300" />
              <span>Input Izin / Sakit / Alpa</span>
            </button>

            <button
              type="button"
              onClick={onManualAttendance}
              className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs sm:text-sm backdrop-blur-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-emerald-300" />
              <span>Absen Manual</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('rekap')}
              className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs sm:text-sm backdrop-blur-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-amber-300" />
              <span>Rekap Bulanan</span>
            </button>
          </div>
        </div>
      </div>

      {/* Primary Key Stats Grid (includes Total Hadir & Belum Absen) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          title="Total Siswa Aktif"
          count={totalStudents}
          icon={<Users className="w-5 h-5" />}
          colorClass="text-emerald-700"
          bgLightClass="bg-emerald-50"
          borderClass="border-emerald-200"
          subtext={`Terdaftar di ${classCount} Rombel Kelas`}
          onClick={() => onNavigate('siswa')}
        />

        <StatCard
          title="Total Hadir"
          count={metrics.hadirTotal}
          total={totalStudents}
          icon={<CheckCircle className="w-5 h-5" />}
          colorClass="text-emerald-600"
          bgLightClass="bg-emerald-50"
          borderClass="border-emerald-200"
          subtext={`${metrics.hadir} tepat waktu · ${metrics.terlambat} telat`}
          onClick={() => onNavigate('presensi')}
        />

        <StatCard
          title="Belum Absen"
          count={metrics.belumAbsen}
          total={totalStudents}
          icon={<Hourglass className="w-5 h-5" />}
          colorClass="text-amber-700"
          bgLightClass="bg-amber-50"
          borderClass="border-amber-200"
          subtext="Klik untuk input Izin/Sakit/Alpa"
          onClick={() => (onOpenAbsentInput ? onOpenAbsentInput('all') : onNavigate('izin_sakit_alpa'))}
        />

        <StatCard
          title="Terlambat"
          count={metrics.terlambat}
          total={totalStudents}
          icon={<Clock className="w-5 h-5" />}
          colorClass="text-amber-600"
          bgLightClass="bg-amber-50"
          borderClass="border-amber-200"
          subtext="Lewat toleransi kedatangan"
          onClick={() => onNavigate('presensi')}
        />

        <StatCard
          title="Izin & Sakit"
          count={metrics.izinSakit}
          total={totalStudents}
          icon={<HeartPulse className="w-5 h-5" />}
          colorClass="text-purple-600"
          bgLightClass="bg-purple-50"
          borderClass="border-purple-200"
          subtext="Dengan surat / konfirmasi wali"
          onClick={() => (onOpenAbsentInput ? onOpenAbsentInput('all') : onNavigate('izin_sakit_alpa'))}
        />

        <StatCard
          title="Alpa / Tanpa Ket."
          count={metrics.alpa}
          total={totalStudents}
          icon={<AlertTriangle className="w-5 h-5" />}
          colorClass="text-rose-600"
          bgLightClass="bg-rose-50"
          borderClass="border-rose-200"
          subtext="Perlu notifikasi WA ke Wali"
          onClick={() => onNavigate('notifikasi')}
        />
      </div>

      {/* Middle Row: Prayer Tracker & Class Distribution Monitoring */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5">
          <PrayerTracker
            students={students}
            categories={categories}
            attendanceRecords={attendanceRecords}
            todayDateStr={todayStr}
          />
        </div>

        <div className="lg:col-span-7">
          <ClassOverview
            students={students}
            categories={categories}
            attendanceRecords={attendanceRecords}
            todayDateStr={todayStr}
            onSelectClass={(cls) => {
              if (onSelectClassFilter) onSelectClassFilter(cls);
              onNavigate('presensi');
            }}
            onOpenAbsentInput={onOpenAbsentInput}
            onQuickMarkAbsent={onQuickMarkAbsent}
            onSendWhatsApp={onSendWhatsApp}
          />
        </div>
      </div>

      {/* Bottom Row: Live Scanner Feed */}
      <div>
        <LiveFeed
          records={attendanceRecords}
          students={students}
          onSendWhatsApp={onSendWhatsApp}
        />
      </div>
    </div>
  );
}
