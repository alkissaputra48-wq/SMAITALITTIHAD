import { useState, useMemo, useEffect } from 'react';
import { AttendanceCategory, AttendanceRecord, Student } from '../../types';
import {
  Layers,
  ChevronDown,
  ChevronUp,
  HeartPulse,
  Clock,
  Send,
  UserX,
  CheckCircle,
  HelpCircle,
  UserMinus,
  ArrowLeftRight,
  UserCheck,
} from 'lucide-react';

interface ClassOverviewProps {
  students: Student[];
  categories?: AttendanceCategory[];
  attendanceRecords: AttendanceRecord[];
  todayDateStr: string;
  externalCategoryId?: string;
  onSelectClass?: (classId: string) => void;
  onOpenAbsentInput?: (classId: string) => void;
  onQuickMarkAbsent?: (
    student: Student,
    status: 'izin' | 'sakit' | 'alpa',
    categoryId?: string
  ) => void;
  onSendWhatsApp?: (record: AttendanceRecord) => void;
}

export function ClassOverview({
  students,
  categories = [],
  attendanceRecords,
  todayDateStr,
  externalCategoryId,
  onSelectClass,
  onOpenAbsentInput,
  onQuickMarkAbsent,
  onSendWhatsApp,
}: ClassOverviewProps) {
  const classes = useMemo(
    () => Array.from(new Set(students.filter((s) => s.status === 'aktif').map((s) => s.classId))).sort(),
    [students]
  );

  const defaultCat = useMemo(
    () => categories.find((c) => c.code === 'PAGI') || categories.find((c) => c.isActive) || categories[0],
    [categories]
  );

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    externalCategoryId || defaultCat?.id || 'all'
  );
  const [expandedClass, setExpandedClass] = useState<string>(
    classes.includes('XII 1') ? 'XII 1' : classes[0] || ''
  );
  // Toggle between 'hadir' (rekap nama siswa yang hadir) and 'tidak_hadir' (belum absen, izin, sakit, alpa)
  const [listViewMode, setListViewMode] = useState<'hadir' | 'tidak_hadir'>('hadir');

  useEffect(() => {
    if (externalCategoryId) {
      setSelectedCategoryId(externalCategoryId);
    }
  }, [externalCategoryId]);

  const activeCategoryId =
    selectedCategoryId && (selectedCategoryId === 'all' || categories.some((c) => c.id === selectedCategoryId))
      ? selectedCategoryId
      : defaultCat?.id || 'all';

  // Compute per-class breakdown cleanly
  const classBreakdown = useMemo(() => {
    return classes.map((cls) => {
      const classStudents = students
        .filter((s) => s.classId === cls && s.status === 'aktif')
        .sort((a, b) => a.name.localeCompare(b.name));
      const totalInClass = classStudents.length;

      const studentIds = new Set(classStudents.map((s) => s.id));
      const classRecordsToday = attendanceRecords.filter(
        (r) =>
          studentIds.has(r.studentId) &&
          r.date === todayDateStr &&
          (activeCategoryId === 'all' || r.categoryId === activeCategoryId)
      );

      const sakitStudents: { student: Student; record: AttendanceRecord }[] = [];
      const izinStudents: { student: Student; record: AttendanceRecord }[] = [];
      const alpaStudents: { student: Student; record: AttendanceRecord }[] = [];
      const terlambatStudents: { student: Student; record: AttendanceRecord }[] = [];
      const hadirStudents: { student: Student; record: AttendanceRecord }[] = [];
      const presentCombinedStudents: { student: Student; record: AttendanceRecord; allRecords: AttendanceRecord[] }[] = [];
      const belumAbsenStudents: { student: Student }[] = [];

      classStudents.forEach((student) => {
        const studentRecs = classRecordsToday.filter((r) => r.studentId === student.id);
        if (studentRecs.length === 0) {
          belumAbsenStudents.push({ student });
          return;
        }
        const sakitRec = studentRecs.find((r) => r.status === 'sakit');
        const izinRec = studentRecs.find((r) => r.status === 'izin');
        const alpaRec = studentRecs.find((r) => r.status === 'alpa');
        const terlambatRec = studentRecs.find((r) => r.status === 'terlambat');
        const hadirRec = studentRecs.find((r) => r.status === 'hadir');

        if (sakitRec) sakitStudents.push({ student, record: sakitRec });
        if (izinRec) izinStudents.push({ student, record: izinRec });
        if (alpaRec) alpaStudents.push({ student, record: alpaRec });
        if (terlambatRec) terlambatStudents.push({ student, record: terlambatRec });
        if (hadirRec) hadirStudents.push({ student, record: hadirRec });

        const presentRecs = studentRecs.filter(
          (r) => r.status === 'hadir' || r.status === 'terlambat'
        );
        if (presentRecs.length > 0) {
          presentCombinedStudents.push({
            student,
            record: hadirRec || terlambatRec || presentRecs[0],
            allRecords: presentRecs,
          });
        }
      });

      const totalPresent = presentCombinedStudents.length;
      const percentage = totalInClass > 0 ? Math.round((totalPresent / totalInClass) * 100) : 0;

      return {
        cls,
        totalInClass,
        totalPresent,
        presentCombinedStudents,
        belumAbsenStudents,
        sakitStudents,
        izinStudents,
        alpaStudents,
        terlambatStudents,
        percentage,
      };
    });
  }, [classes, students, attendanceRecords, todayDateStr, activeCategoryId]);

  const toggleViewMode = () => {
    setListViewMode((prev) => (prev === 'hadir' ? 'tidak_hadir' : 'hadir'));
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
            Monitoring Rombel
          </span>
          <h3 className="text-base font-bold text-slate-800 mt-1">
            Monitoring Total Hadir &amp; Belum Absen per Kelas
          </h3>
          <p className="text-xs text-slate-500">
            Rekap nama siswa yang hadir dan yang belum absen / kendala hari ini per kelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleViewMode}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
              listViewMode === 'hadir'
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-700 shadow-xs'
                : 'bg-amber-600 hover:bg-amber-700 text-white border-amber-600 shadow-xs'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>
              {listViewMode === 'hadir'
                ? 'Tampilkan: Hadir (Tukar ke Tidak Hadir)'
                : 'Tampilkan: Tidak Hadir (Tukar ke Hadir)'}
            </span>
          </button>

          {categories.length > 0 && (
            <select
              value={activeCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="all">Semua Sesi Hari Ini</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {onOpenAbsentInput && (
            <button
              type="button"
              onClick={() => onOpenAbsentInput('all')}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span>Input Izin / Sakit / Alpa</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Per-Class Monitoring Table */}
      {classBreakdown.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
              <tr>
                <th className="py-2 px-3">Kelas</th>
                <th className="py-2 px-2.5 text-right">Siswa</th>
                <th className="py-2 px-2.5 text-right text-emerald-700">Hadir</th>
                <th className="py-2 px-2.5 text-right text-amber-700">Belum Absen</th>
                <th className="py-2 px-2.5 text-right text-blue-700">Izin</th>
                <th className="py-2 px-2.5 text-right text-purple-700">Sakit</th>
                <th className="py-2 px-2.5 text-right text-rose-700">Alpa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {classBreakdown.map((item) => (
                <tr
                  key={`tbl-${item.cls}`}
                  onClick={() => setExpandedClass(expandedClass === item.cls ? '' : item.cls)}
                  className={`hover:bg-slate-50 cursor-pointer transition ${
                    expandedClass === item.cls ? 'bg-emerald-50/40' : ''
                  }`}
                >
                  <td className="py-2 px-3 font-bold text-slate-900">Kelas {item.cls}</td>
                  <td className="py-2 px-2.5 text-right font-mono text-slate-700">
                    {item.totalInClass}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono font-bold text-emerald-700">
                    {item.totalPresent}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono font-bold text-amber-700">
                    {item.belumAbsenStudents.length}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono text-blue-700">
                    {item.izinStudents.length}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono text-purple-700">
                    {item.sakitStudents.length}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono text-rose-700">
                    {item.alpaStudents.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Expandable Class Detail Cards */}
      <div className="space-y-3">
        {classBreakdown.map((item) => {
          const {
            cls,
            totalInClass,
            totalPresent,
            presentCombinedStudents,
            belumAbsenStudents,
            sakitStudents,
            izinStudents,
            alpaStudents,
            terlambatStudents,
            percentage,
          } = item;

          const isExpanded = expandedClass === cls;
          const totalIssues = sakitStudents.length + izinStudents.length + alpaStudents.length;

          return (
            <div
              key={cls}
              className={`rounded-2xl border transition overflow-hidden ${
                isExpanded
                  ? 'border-emerald-300 bg-emerald-50/15 shadow-xs'
                  : 'border-slate-200/80 bg-slate-50/50'
              }`}
            >
              {/* Header row */}
              <div
                onClick={() => setExpandedClass(isExpanded ? '' : cls)}
                className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-slate-100/60 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs transition shrink-0 ${
                      isExpanded ? 'bg-emerald-700 text-white shadow-sm' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    <Layers className="w-4 h-4" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-slate-900 text-sm">Kelas {cls}</span>
                      <span className="text-[11px] font-mono tabular-nums text-emerald-800 font-bold">
                        {totalPresent}/{totalInClass} Hadir
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] font-mono tabular-nums text-amber-700 font-bold">
                        {belumAbsenStudents.length} Belum Absen
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px] text-slate-600 tabular-nums">
                      {sakitStudents.length > 0 && (
                        <span className="font-semibold text-purple-700">
                          {sakitStudents.length} Sakit
                        </span>
                      )}
                      {izinStudents.length > 0 && (
                        <span className="font-semibold text-blue-700">
                          {izinStudents.length} Izin
                        </span>
                      )}
                      {alpaStudents.length > 0 && (
                        <span className="font-semibold text-rose-700">
                          {alpaStudents.length} Alpa
                        </span>
                      )}
                      {terlambatStudents.length > 0 && (
                        <span className="font-semibold text-amber-700">
                          {terlambatStudents.length} Terlambat
                        </span>
                      )}
                      {totalIssues === 0 && belumAbsenStudents.length === 0 && totalInClass > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle className="w-3 h-3" />
                          <span>Semua siswa sudah hadir</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className={`text-xs font-bold font-mono tabular-nums px-2.5 py-1 rounded-md ${
                      percentage >= 90
                        ? 'bg-emerald-100 text-emerald-800'
                        : percentage >= 75
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {percentage}%
                  </span>

                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </div>

              {/* Expanded Detailed Breakdown */}
              {isExpanded && (
                <div className="p-4 pt-2 border-t border-slate-200/60 bg-white space-y-3">
                  {/* Progress bar */}
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        percentage >= 90
                          ? 'bg-emerald-500'
                          : percentage >= 75
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                      }`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>

                  {/* Per-card Swap Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/80">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                      {listViewMode === 'hadir' ? (
                        <>
                          <UserCheck className="w-4 h-4 text-emerald-600" />
                          <span>
                            Daftar Siswa Hadir Kelas {cls} ({presentCombinedStudents.length} Siswa)
                          </span>
                        </>
                      ) : (
                        <>
                          <UserX className="w-4 h-4 text-amber-600" />
                          <span>
                            Daftar Belum Absen &amp; Izin/Sakit/Alpa Kelas {cls} ({belumAbsenStudents.length + totalIssues} Siswa)
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={toggleViewMode}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>
                        {listViewMode === 'hadir'
                          ? `Tukar ke Tidak Hadir (${belumAbsenStudents.length + totalIssues})`
                          : `Tukar ke Daftar Hadir (${presentCombinedStudents.length})`}
                      </span>
                    </button>
                  </div>

                  {/* MODE 1: Daftar Nama Siswa yang HADIR */}
                  {listViewMode === 'hadir' && (
                    <div className="space-y-1.5">
                      {presentCombinedStudents.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                          Belum ada siswa yang hadir pada sesi ini.
                        </div>
                      ) : (
                        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-emerald-200/80 rounded-xl">
                          {presentCombinedStudents.map(({ student, record, allRecords }, index) => {
                            const isLate = record.status === 'terlambat';
                            const sessionsSummary =
                              activeCategoryId === 'all'
                                ? allRecords.map((r) => r.categoryName).join(', ')
                                : record.categoryName;

                            return (
                              <div
                                key={student.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-emerald-50/40"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                                    {index + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-800 truncate">{student.name}</p>
                                    <p className="text-[10px] text-slate-500 truncate">
                                      NIS: <span className="font-mono">{student.nis}</span> · {sessionsSummary}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] font-mono text-slate-600">
                                    {record.time} WIB
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                      isLate
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    {isLate ? 'Terlambat' : 'Hadir'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* MODE 2: Daftar TIDAK HADIR (Belum Absen + Sakit / Izin / Alpa) */}
                  {listViewMode === 'tidak_hadir' && (
                    <div className="space-y-3">
                      {belumAbsenStudents.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
                              Belum Absen ({belumAbsenStudents.length} Siswa)
                            </p>
                            {onOpenAbsentInput && (
                              <button
                                type="button"
                                onClick={() => onOpenAbsentInput(cls)}
                                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                              >
                                Buka Menu Input Kelas {cls} →
                              </button>
                            )}
                          </div>

                          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                            {belumAbsenStudents.map(({ student }) => (
                              <div
                                key={student.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-800 truncate">{student.name}</p>
                                  <p className="text-[10px] font-mono text-slate-400">NIS: {student.nis}</p>
                                </div>

                                {onQuickMarkAbsent && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onQuickMarkAbsent(
                                          student,
                                          'izin',
                                          activeCategoryId !== 'all' ? activeCategoryId : undefined
                                        )
                                      }
                                      className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white text-[11px] font-bold transition cursor-pointer"
                                    >
                                      Izin
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onQuickMarkAbsent(
                                          student,
                                          'sakit',
                                          activeCategoryId !== 'all' ? activeCategoryId : undefined
                                        )
                                      }
                                      className="px-2 py-1 rounded bg-purple-50 hover:bg-purple-600 text-purple-700 hover:text-white text-[11px] font-bold transition cursor-pointer"
                                    >
                                      Sakit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onQuickMarkAbsent(
                                          student,
                                          'alpa',
                                          activeCategoryId !== 'all' ? activeCategoryId : undefined
                                        )
                                      }
                                      className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white text-[11px] font-bold transition cursor-pointer"
                                    >
                                      Alpa
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {(totalIssues > 0 || terlambatStudents.length > 0) && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                            Tercatat Sakit, Izin, Alpa &amp; Terlambat:
                          </p>

                          {sakitStudents.map(({ student, record }) => (
                            <div
                              key={student.id}
                              className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-200/70 flex items-center justify-between text-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <div className="p-1.5 rounded-lg bg-purple-600 text-white">
                                  <HeartPulse className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                  <p className="font-bold text-slate-900">{student.name}</p>
                                  <p className="text-[11px] text-purple-900 font-medium">
                                    NIS: {student.nis} · <b>SAKIT:</b> {record.notes || 'Surat dokter terlampir'}
                                  </p>
                                </div>
                              </div>

                              {onSendWhatsApp && (
                                <button
                                  type="button"
                                  onClick={() => onSendWhatsApp(record)}
                                  title="Kirim Pesan WhatsApp ke Wali"
                                  className="p-1.5 rounded-lg bg-white hover:bg-purple-100 text-purple-700 border border-purple-200 shadow-xs cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}

                          {izinStudents.map(({ student, record }) => (
                            <div
                              key={student.id}
                              className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/70 flex items-center justify-between text-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <div className="p-1.5 rounded-lg bg-blue-600 text-white">
                                  <HelpCircle className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                  <p className="font-bold text-slate-900">{student.name}</p>
                                  <p className="text-[11px] text-blue-900 font-medium">
                                    NIS: {student.nis} · <b>IZIN:</b> {record.notes || 'Keperluan keluarga'}
                                  </p>
                                </div>
                              </div>

                              {onSendWhatsApp && (
                                <button
                                  type="button"
                                  onClick={() => onSendWhatsApp(record)}
                                  title="Kirim Pesan WhatsApp ke Wali"
                                  className="p-1.5 rounded-lg bg-white hover:bg-blue-100 text-blue-700 border border-blue-200 shadow-xs cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}

                          {alpaStudents.map(({ student, record }) => (
                            <div
                              key={student.id}
                              className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200/70 flex items-center justify-between text-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <div className="p-1.5 rounded-lg bg-rose-600 text-white">
                                  <UserX className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                  <p className="font-bold text-slate-900">{student.name}</p>
                                  <p className="text-[11px] text-rose-900 font-medium">
                                    NIS: {student.nis} · <b>ALPA:</b> {record.notes || 'Tanpa keterangan'}
                                  </p>
                                </div>
                              </div>

                              {onSendWhatsApp && (
                                <button
                                  type="button"
                                  onClick={() => onSendWhatsApp(record)}
                                  title="Kirim Pesan WhatsApp ke Wali"
                                  className="p-1.5 rounded-lg bg-white hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-xs cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}

                          {terlambatStudents.map(({ student, record }) => (
                            <div
                              key={student.id}
                              className="p-2 rounded-xl bg-amber-50/60 border border-amber-200/60 flex items-center justify-between text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <Clock className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                                <div>
                                  <span className="font-bold text-slate-800">{student.name}</span>
                                  <span className="text-[11px] text-amber-800 ml-1.5">
                                    (Tiba {record.time} WIB - {record.notes || 'Terlambat'})
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {belumAbsenStudents.length === 0 && totalIssues === 0 && terlambatStudents.length === 0 && (
                        <div className="p-4 text-center text-xs text-emerald-700 font-semibold bg-emerald-50/50 border border-emerald-200 rounded-xl">
                          Semua siswa di kelas {cls} sudah hadir tepat waktu.
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                    {onOpenAbsentInput && (
                      <button
                        type="button"
                        onClick={() => onOpenAbsentInput(cls)}
                        className="text-xs font-bold text-amber-700 hover:text-amber-800 hover:underline cursor-pointer"
                      >
                        Input Izin / Sakit / Alpa Kelas {cls}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectClass && onSelectClass(cls)}
                      className="text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer ml-auto"
                    >
                      Buka Tabel Presensi Lengkap Kelas {cls} →
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
