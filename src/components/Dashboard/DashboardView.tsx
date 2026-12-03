import { useState, useMemo, useEffect } from 'react';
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
  CheckSquare,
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

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories]
  );

  const defaultCat = useMemo(
    () => activeCategories.find((c) => c.code === 'PAGI') || activeCategories[0] || categories[0],
    [activeCategories, categories]
  );

  const [selectedSessionId, setSelectedSessionId] = useState<string>(defaultCat?.id || '');

  useEffect(() => {
    if (!selectedSessionId && defaultCat?.id) {
      setSelectedSessionId(defaultCat.id);
    }
  }, [defaultCat, selectedSessionId]);

  const activeMonitoringCat =
    categories.find((c) => c.id === selectedSessionId) || defaultCat;

  const activeStudents = useMemo(() => students.filter((s) => s.status === 'aktif'), [students]);
  const totalStudents = activeStudents.length;

  const todayRecords = useMemo(() => {
    return attendanceRecords.filter((r) => r.date === todayStr);
  }, [attendanceRecords, todayStr]);

  // Metrics strictly scoped to the selected monitoring session (1 session = 1 mandatory check-in per student)
  const metrics = useMemo(() => {
    const targetRecs = activeMonitoringCat
      ? todayRecords.filter((r) => r.categoryId === activeMonitoringCat.id)
      : todayRecords;

    const byStudent = new Map<string, AttendanceRecord>();
    targetRecs.forEach((r) => {
      if (!byStudent.has(r.studentId)) byStudent.set(r.studentId, r);
    });

    let hadir = 0;
    let terlambat = 0;
    let izin = 0;
    let sakit = 0;
    let alpa = 0;

    byStudent.forEach((r) => {
      if (r.status === 'hadir') hadir++;
      else if (r.status === 'terlambat') terlambat++;
      else if (r.status === 'izin') izin++;
      else if (r.status === 'sakit') sakit++;
      else if (r.status === 'alpa') alpa++;
    });

    const belumAbsen = Math.max(0, totalStudents - byStudent.size);

    return {
      hadirTotal: hadir + terlambat,
      hadir,
      terlambat,
      izinSakit: izin + sakit,
      alpa,
      belumAbsen,
    };
  }, [activeMonitoringCat, todayRecords, totalStudents]);

  // Per-session progress summary across all active sessions today
  const perSessionSummary = useMemo(() => {
    return activeCategories.map((cat) => {
      const catRecs = todayRecords.filter((r) => r.categoryId === cat.id);
      const uniqueIds = new Set(catRecs.map((r) => r.studentId));
      const hadirCount = catRecs.filter(
        (r) => r.status === 'hadir' || r.status === 'terlambat'
      ).length;
      const absentMarkedCount = catRecs.filter(
        (r) => r.status === 'izin' || r.status === 'sakit' || r.status === 'alpa'
      ).length;
      const belumAbsenCount = Math.max(0, totalStudents - uniqueIds.size);
      return {
        category: cat,
        hadirCount,
        absentMarkedCount,
        belumAbsenCount,
        percent: totalStudents > 0 ? Math.round((uniqueIds.size / totalStudents) * 100) : 0,
      };
    });
  }, [activeCategories, todayRecords, totalStudents]);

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
              Setiap sesi wajib absen masing-masing per siswa. Pantau jumlah Hadir dan Belum Absen per sesi dan per kelas, serta input siswa Izin, Sakit, atau Alpa secara langsung.
            </p>

            <div className="flex items-center gap-2 pt-1 text-xs text-emerald-300 font-medium">
              <Calendar className="w-4 h-4 text-amber-300" />
              <span>{todayFormatted}</span>
            </div>
          </div>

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
              className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-xs sm:text-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <UserMinus className="w-4 h-4 text-amber-300" />
              <span>Input Izin / Sakit / Alpa</span>
            </button>

            <button
              type="button"
              onClick={onManualAttendance}
              className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs sm:text-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-emerald-300" />
              <span>Absen Manual</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('rekap')}
              className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs sm:text-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-amber-300" />
              <span>Rekap Bulanan</span>
            </button>
          </div>
        </div>
      </div>

      {/* Per-Session Mandatory Monitoring Selector */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Monitoring Kehadiran Per Sesi (1 Sesi Wajib Absen)
            </h2>
          </div>

          <select
            value={activeMonitoringCat?.id || ''}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.startTime} - {c.endTime})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {perSessionSummary.map(({ category, hadirCount, belumAbsenCount, absentMarkedCount }) => {
            const isSelected = activeMonitoringCat?.id === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setSelectedSessionId(category.id)}
                className={`p-3 rounded-xl border text-left transition cursor-pointer tabular-nums ${
                  isSelected
                    ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-400'
                    : 'bg-slate-50/70 hover:bg-slate-100 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-slate-900 truncate">
                    {category.code || category.name}
                  </span>
                  {category.isRequired && (
                    <span className="text-[10px] font-bold text-emerald-700 shrink-0">Wajib</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{category.name}</p>
                <div className="mt-2 flex items-center justify-between text-[11px] font-mono">
                  <span className="font-bold text-emerald-700">{hadirCount} Hadir</span>
                  <span className="font-bold text-amber-700">{belumAbsenCount} Belum</span>
                </div>
                {absentMarkedCount > 0 && (
                  <p className="text-[10px] text-slate-500 mt-0.5 font-mono">
                    {absentMarkedCount} Izin/Sakit/Alpa
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Key Stats Grid (reflecting selected session) */}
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
          title={`Hadir (${activeMonitoringCat?.code || 'Sesi'})`}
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
          title={`Belum Absen (${activeMonitoringCat?.code || 'Sesi'})`}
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
            externalCategoryId={activeMonitoringCat?.id}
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
