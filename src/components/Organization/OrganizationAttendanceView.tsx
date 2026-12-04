import React, { useState, useMemo } from 'react';
import {
  AttendanceRecord,
  AttendanceStatus,
  Student,
  StudentOrganization,
} from '../../types';
import { getLocalDateStr } from '../../utils/dateUtils';
import { sanitizeDocId } from '../../services/crypto';
import { ExportService } from '../../services/exportService';
import {
  Award,
  Users,
  UserPlus,
  CheckCircle,
  Search,
  Trash2,
  Plus,
  QrCode,
  FileSpreadsheet,
  Calendar,
  Clock,
  CheckSquare,
  Square,
  UserMinus,
} from 'lucide-react';

interface OrganizationAttendanceViewProps {
  organizations: StudentOrganization[];
  students: Student[];
  attendanceRecords: AttendanceRecord[];
  currentUserName: string;
  isSuperAdmin: boolean;
  onSaveOrganization: (org: StudentOrganization) => Promise<void> | void;
  onDeleteOrganization: (orgId: string) => Promise<void> | void;
  onAddAttendance: (record: Omit<AttendanceRecord, 'id'>) => void;
  onBatchAddAttendance: (records: Omit<AttendanceRecord, 'id'>[]) => Promise<void> | void;
  onDeleteAttendanceRecord?: (recordId: string) => void;
}

export function OrganizationAttendanceView({
  organizations,
  students,
  attendanceRecords,
  currentUserName,
  isSuperAdmin,
  onSaveOrganization,
  onDeleteOrganization,
  onAddAttendance,
  onBatchAddAttendance,
  onDeleteAttendanceRecord,
}: OrganizationAttendanceViewProps) {
  const localToday = getLocalDateStr();
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    organizations[0]?.id || 'org-osis'
  );
  const [activeSubTab, setActiveSubTab] = useState<'absensi' | 'anggota'>('absensi');
  const [selectedDate, setSelectedDate] = useState<string>(localToday);
  const [scanInput, setScanInput] = useState<string>('');
  const [scanNotice, setScanNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add Organization modal/inline form
  const [isNewOrgOpen, setIsNewOrgOpen] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgDesc, setNewOrgDesc] = useState('');

  // Member picker state
  const [pickerClassFilter, setPickerClassFilter] = useState<string>('all');
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [pendingSelectIds, setPendingSelectIds] = useState<Set<string>>(new Set());

  const activeOrg = useMemo(() => {
    return (
      organizations.find((o) => o.id === selectedOrgId) ||
      organizations[0] || {
        id: 'org-osis',
        name: 'OSIS',
        description: 'Organisasi Siswa Intra Sekolah SMA IT AL ITTIHAD',
        memberStudentIds: [],
        createdAt: localToday,
      }
    );
  }, [organizations, selectedOrgId, localToday]);

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'aktif'),
    [students]
  );

  const classes = useMemo(
    () => Array.from(new Set(activeStudents.map((s) => s.classId))).sort(),
    [activeStudents]
  );

  const memberIdSet = useMemo(
    () => new Set(activeOrg.memberStudentIds || []),
    [activeOrg.memberStudentIds]
  );

  const memberStudents = useMemo(
    () =>
      activeStudents
        .filter((s) => memberIdSet.has(s.id))
        .sort((a, b) => a.classId.localeCompare(b.classId) || a.name.localeCompare(b.name)),
    [activeStudents, memberIdSet]
  );

  const nonMemberFilteredStudents = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return activeStudents.filter((s) => {
      if (memberIdSet.has(s.id)) return false;
      if (pickerClassFilter !== 'all' && s.classId !== pickerClassFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.classId.toLowerCase().includes(q)
      );
    });
  }, [activeStudents, memberIdSet, pickerClassFilter, pickerSearch]);

  const orgRecordsOnDate = useMemo(() => {
    return attendanceRecords.filter(
      (r) => r.date === selectedDate && r.categoryId === activeOrg.id
    );
  }, [attendanceRecords, selectedDate, activeOrg.id]);

  const recordByStudentId = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    orgRecordsOnDate.forEach((r) => {
      if (!map.has(r.studentId)) map.set(r.studentId, r);
    });
    return map;
  }, [orgRecordsOnDate]);

  const stats = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let izin = 0;
    let sakit = 0;
    let alpa = 0;
    memberStudents.forEach((s) => {
      const rec = recordByStudentId.get(s.id);
      if (!rec) return;
      if (rec.status === 'hadir') hadir++;
      else if (rec.status === 'terlambat') terlambat++;
      else if (rec.status === 'izin') izin++;
      else if (rec.status === 'sakit') sakit++;
      else if (rec.status === 'alpa') alpa++;
    });
    const recorded = hadir + terlambat + izin + sakit + alpa;
    return {
      totalMembers: memberStudents.length,
      hadir,
      terlambat,
      izin,
      sakit,
      alpa,
      belum: Math.max(0, memberStudents.length - recorded),
    };
  }, [memberStudents, recordByStudentId]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setScanNotice({ type, text });
    setTimeout(() => setScanNotice(null), 4000);
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    const newOrg: StudentOrganization = {
      id: sanitizeDocId(`${newOrgName.trim()}-${Date.now()}`, 'org'),
      name: newOrgName.trim(),
      description: newOrgDesc.trim() || undefined,
      memberStudentIds: [],
      createdAt: localToday,
    };
    await onSaveOrganization(newOrg);
    setSelectedOrgId(newOrg.id);
    setNewOrgName('');
    setNewOrgDesc('');
    setIsNewOrgOpen(false);
    showToast('ok', `Organisasi "${newOrg.name}" berhasil dibuat.`);
  };

  const handleAddSelectedMembers = async () => {
    if (pendingSelectIds.size === 0) return;
    const merged = Array.from(new Set([...(activeOrg.memberStudentIds || []), ...pendingSelectIds]));
    await onSaveOrganization({
      ...activeOrg,
      memberStudentIds: merged,
    });
    const addedCount = pendingSelectIds.size;
    setPendingSelectIds(new Set());
    showToast('ok', `${addedCount} siswa berhasil ditambahkan ke ${activeOrg.name}.`);
  };

  const handleAddSingleMember = async (studentId: string) => {
    const merged = Array.from(new Set([...(activeOrg.memberStudentIds || []), studentId]));
    await onSaveOrganization({
      ...activeOrg,
      memberStudentIds: merged,
    });
  };

  const handleRemoveMember = async (studentId: string) => {
    const nextIds = (activeOrg.memberStudentIds || []).filter((id) => id !== studentId);
    await onSaveOrganization({
      ...activeOrg,
      memberStudentIds: nextIds,
    });
  };

  const handleMarkStatus = (student: Student, status: AttendanceStatus) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    onAddAttendance({
      studentId: student.id,
      studentNis: student.nis,
      studentName: student.name,
      classId: student.classId,
      categoryId: activeOrg.id,
      categoryName: `Organisasi: ${activeOrg.name}`,
      date: selectedDate,
      time: timeStr,
      status,
      notes: `Absensi ${activeOrg.name}`,
      method: 'manual',
      verifiedBy: currentUserName,
      notifiedParent: false,
    });
  };

  const handleQuickOrgScan = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanInput.trim().toLowerCase();
    if (!q) return;

    const student = activeStudents.find(
      (s) =>
        s.qrCodeData.toLowerCase() === q ||
        s.nis.toLowerCase() === q ||
        s.nisn.toLowerCase() === q ||
        s.name.toLowerCase().includes(q)
    );

    if (!student) {
      showToast('err', `Siswa dengan kode/NIS "${scanInput}" tidak ditemukan.`);
      setScanInput('');
      return;
    }

    if (!memberIdSet.has(student.id)) {
      showToast('err', `${student.name} (${student.classId}) belum terdaftar sebagai anggota ${activeOrg.name}.`);
      setScanInput('');
      return;
    }

    const existing = recordByStudentId.get(student.id);
    if (existing) {
      showToast('ok', `${student.name} sudah melakukan presensi ${activeOrg.name} (${existing.time} WIB).`);
      setScanInput('');
      return;
    }

    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    onAddAttendance({
      studentId: student.id,
      studentNis: student.nis,
      studentName: student.name,
      classId: student.classId,
      categoryId: activeOrg.id,
      categoryName: `Organisasi: ${activeOrg.name}`,
      date: selectedDate,
      time: timeStr,
      status: 'hadir',
      notes: `Scan QR ${activeOrg.name}`,
      method: 'qr_scan',
      verifiedBy: currentUserName,
      notifiedParent: false,
    });
    showToast('ok', `Berhasil mencatat hadir ${student.name} (${student.classId}) di ${activeOrg.name}.`);
    setScanInput('');
  };

  const handleMarkAllRemainingHadir = async () => {
    const remaining = memberStudents.filter((s) => !recordByStudentId.has(s.id));
    if (remaining.length === 0) return;
    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    await onBatchAddAttendance(
      remaining.map((s) => ({
        studentId: s.id,
        studentNis: s.nis,
        studentName: s.name,
        classId: s.classId,
        categoryId: activeOrg.id,
        categoryName: `Organisasi: ${activeOrg.name}`,
        date: selectedDate,
        time: timeStr,
        status: 'hadir',
        notes: `Presensi massal ${activeOrg.name}`,
        method: 'manual',
        verifiedBy: currentUserName,
        notifiedParent: false,
      }))
    );
    showToast('ok', `${remaining.length} anggota ${activeOrg.name} ditandai Hadir.`);
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase font-extrabold tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md">
            Presensi Khusus Organisasi Siswa
          </span>
          <h2 className="text-xl font-bold text-slate-900 mt-1 flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" />
            <span>Absensi Organisasi: {activeOrg.name}</span>
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Pilih siswa dari berbagai kelas ke dalam daftar anggota {activeOrg.name} dan catat kehadiran kegiatan organisasi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeOrg.id}
            onChange={(e) => setSelectedOrgId(e.target.value)}
            className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name} ({org.memberStudentIds.length} Anggota)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setIsNewOrgOpen(!isNewOrgOpen)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Organisasi</span>
          </button>

          {isSuperAdmin && organizations.length > 1 && activeOrg.id !== 'org-osis' && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Hapus organisasi "${activeOrg.name}"?`)) {
                  onDeleteOrganization(activeOrg.id);
                  setSelectedOrgId('org-osis');
                }
              }}
              className="p-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl transition cursor-pointer"
              title="Hapus Organisasi"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* New Organization Form */}
      {isNewOrgOpen && (
        <form
          onSubmit={handleCreateOrg}
          className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 flex flex-col sm:flex-row items-end gap-3"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nama Organisasi *
            </label>
            <input
              type="text"
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="Contoh: MPK, Rohis, Pramuka Inti, Paskibra..."
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
              required
            />
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Keterangan Singkat
            </label>
            <input
              type="text"
              value={newOrgDesc}
              onChange={(e) => setNewOrgDesc(e.target.value)}
              placeholder="Deskripsi atau jadwal rapat rutin..."
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              Simpan
            </button>
            <button
              type="button"
              onClick={() => setIsNewOrgOpen(false)}
              className="px-3 py-2 bg-white border border-slate-200 text-slate-600 text-xs font-medium rounded-xl cursor-pointer"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Feedback Banner */}
      {scanNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            scanNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{scanNotice.text}</span>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveSubTab('absensi')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'absensi'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Absensi Kegiatan {activeOrg.name}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('anggota')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'anggota'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Pilih &amp; Kelola Anggota ({memberStudents.length})</span>
          </button>
        </div>

        {/* Summary Counters */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700">
            Anggota: {stats.totalMembers}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-700">
            Hadir: {stats.hadir + stats.terlambat}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-bold text-amber-700">
            Belum: {stats.belum}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 font-bold text-purple-700">
            I/S/A: {stats.izin + stats.sakit + stats.alpa}
          </span>
        </div>
      </div>

      {/* TAB 1: ABSENSI ORGANISASI */}
      {activeSubTab === 'absensi' && (
        <div className="space-y-4">
          {/* Toolbar: Date, Quick QR Scan Input, Batch Actions */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-700" />
                <span className="text-xs font-bold text-slate-700">Tanggal Kegiatan:</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || localToday)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {memberStudents.length > 0 && stats.belum > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRemainingHadir}
                    className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    Tandai Semua Hadir ({stats.belum})
                  </button>
                )}

                <button
                  type="button"
                  disabled={orgRecordsOnDate.length === 0}
                  onClick={() =>
                    ExportService.exportAttendanceToExcel(
                      orgRecordsOnDate,
                      `Absensi_${activeOrg.name.replace(/\s+/g, '_')}`
                    )
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Ekspor Excel</span>
                </button>
              </div>
            </div>

            {/* Quick QR / NIS Scan for Organization Members */}
            <form onSubmit={handleQuickOrgScan} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <QrCode className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder={`Scan kartu QR atau ketik NIS / Nama anggota ${activeOrg.name}...`}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Catat Hadir
              </button>
            </form>
          </div>

          {/* Member Attendance Table */}
          {memberStudents.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center space-y-3">
              <Users className="w-10 h-10 mx-auto text-slate-300" />
              <h3 className="text-sm font-bold text-slate-800">
                Belum Ada Siswa Terdaftar di {activeOrg.name}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Tambahkan siswa pilihan dari kelas mana saja untuk dimasukkan ke dalam organisasi {activeOrg.name}.
              </p>
              <button
                type="button"
                onClick={() => setActiveSubTab('anggota')}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Pilih Siswa dari Kelas Sekarang</span>
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="py-2.5 px-4">No</th>
                      <th className="py-2.5 px-3">Siswa &amp; NIS</th>
                      <th className="py-2.5 px-3">Asal Kelas</th>
                      <th className="py-2.5 px-3">Status Hari Ini</th>
                      <th className="py-2.5 px-4 text-right">Ubah / Catat Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {memberStudents.map((student, idx) => {
                      const rec = recordByStudentId.get(student.id);
                      return (
                        <tr key={student.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <p className="font-bold text-slate-900">{student.name}</p>
                            <p className="text-[10px] font-mono text-slate-400">NIS: {student.nis}</p>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[11px]">
                              {student.classId}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            {rec ? (
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                                    rec.status === 'hadir'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : rec.status === 'terlambat'
                                      ? 'bg-amber-100 text-amber-800'
                                      : rec.status === 'izin'
                                      ? 'bg-blue-100 text-blue-800'
                                      : rec.status === 'sakit'
                                      ? 'bg-purple-100 text-purple-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {rec.status}
                                </span>
                                <span className="text-[10px] font-mono text-slate-400">
                                  {rec.time}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">Belum absen</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1">
                              {(['hadir', 'terlambat', 'izin', 'sakit', 'alpa'] as AttendanceStatus[]).map(
                                (st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => handleMarkStatus(student, st)}
                                    className={`px-2 py-1 rounded text-[11px] font-bold capitalize transition cursor-pointer ${
                                      rec?.status === st
                                        ? 'bg-emerald-700 text-white shadow-xs'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                )
                              )}
                              {rec && onDeleteAttendanceRecord && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteAttendanceRecord(rec.id)}
                                  title="Reset status"
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PILIH & KELOLA ANGGOTA ORGANISASI */}
      {activeSubTab === 'anggota' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Picker from Any Class */}
          <div className="lg:col-span-7 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Tambahkan Siswa Pilihan dari Kelas
                </h3>
                <p className="text-xs text-slate-500">
                  Filter kelas lalu ceklis atau klik Tambah untuk memasukkan ke {activeOrg.name}.
                </p>
              </div>
              {pendingSelectIds.size > 0 && (
                <button
                  type="button"
                  onClick={handleAddSelectedMembers}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambahkan {pendingSelectIds.size} Terpilih</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={pickerClassFilter}
                onChange={(e) => setPickerClassFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              >
                <option value="all">Semua Kelas ({activeStudents.length} Siswa)</option>
                {classes.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
              </select>

              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Cari nama atau NIS siswa..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {nonMemberFilteredStudents.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Tidak ada siswa tersedia untuk filter ini (atau sudah terdaftar semua).
                </div>
              ) : (
                nonMemberFilteredStudents.map((student) => {
                  const checked = pendingSelectIds.has(student.id);
                  return (
                    <div
                      key={student.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const next = new Set(pendingSelectIds);
                          if (next.has(student.id)) next.delete(student.id);
                          else next.add(student.id);
                          setPendingSelectIds(next);
                        }}
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-300 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 truncate">{student.name}</p>
                          <p className="text-[10px] font-mono text-slate-400">
                            NIS: {student.nis} · Kelas {student.classId}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAddSingleMember(student.id)}
                        className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-700 text-emerald-800 hover:text-white rounded-lg text-[11px] font-bold transition cursor-pointer shrink-0"
                      >
                        + {activeOrg.name}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Current Members List */}
          <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Anggota Terdaftar {activeOrg.name} ({memberStudents.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Daftar siswa dari berbagai kelas yang tergabung.
                </p>
              </div>
            </div>

            <div className="max-h-[470px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {memberStudents.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Belum ada anggota terpilih di {activeOrg.name}.
                </div>
              ) : (
                memberStudents.map((student, idx) => (
                  <div
                    key={student.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 truncate">{student.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">
                          Kelas {student.classId} · NIS: {student.nis}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveMember(student.id)}
                      title="Keluarkan dari organisasi"
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer shrink-0"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
