import React, { useState, useEffect, useCallback, useRef } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  Student,
  AttendanceRecord,
  AttendanceCategory,
  LetterheadConfig,
} from '../../types';
import {
  GoogleDriveService,
  DriveFileItem,
  DriveAboutInfo,
} from '../../services/googleDriveService';
import { ExportService } from '../../services/exportService';
import { GoogleSignInButton } from '../common/GoogleSignInButton';
import {
  FolderOpen,
  FileText,
  FileSpreadsheet,
  FileJson,
  File as FileIcon,
  Upload,
  RefreshCw,
  Search,
  Trash2,
  Download,
  ExternalLink,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
  LogOut,
  X,
  FolderCheck,
} from 'lucide-react';

interface GoogleDriveViewProps {
  driveUser: FirebaseUser | null;
  accessToken: string | null;
  isLoggingIn: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  students: Student[];
  records: AttendanceRecord[];
  categories: AttendanceCategory[];
  letterhead: LetterheadConfig;
}

type PendingMutation =
  | { type: 'delete'; file: DriveFileItem }
  | { type: 'rename'; file: DriveFileItem; newName: string }
  | null;

export function GoogleDriveView({
  driveUser,
  accessToken,
  isLoggingIn,
  onSignIn,
  onSignOut,
  students,
  records,
  categories,
  letterhead,
}: GoogleDriveViewProps) {
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [schoolFolder, setSchoolFolder] = useState<DriveFileItem | null>(null);
  const [aboutInfo, setAboutInfo] = useState<DriveAboutInfo | null>(null);
  const [scopeMode, setScopeMode] = useState<'school_folder' | 'all_drive'>('school_folder');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [pendingMutation, setPendingMutation] = useState<PendingMutation>(null);
  const [isMutating, setIsMutating] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const loadDriveWorkspace = useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    setFeedback(null);

    try {
      const [about, folder] = await Promise.all([
        GoogleDriveService.getAboutInfo(accessToken),
        GoogleDriveService.ensureSchoolFolder(accessToken),
      ]);
      setAboutInfo(about);
      setSchoolFolder(folder);

      const fileList = await GoogleDriveService.listFiles(accessToken, {
        folderId: scopeMode === 'school_folder' ? folder.id : 'all',
        searchQuery,
      });
      setFiles(fileList);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat data Google Drive.';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, scopeMode, searchQuery]);

  useEffect(() => {
    if (accessToken) {
      loadDriveWorkspace();
    }
  }, [accessToken, loadDriveWorkspace]);

  const handleUploadPdfReport = async () => {
    if (!accessToken) return;
    setIsUploading(true);
    setFeedback(null);
    try {
      const folder = schoolFolder || (await GoogleDriveService.ensureSchoolFolder(accessToken));
      const { blob, fileName } = ExportService.createMonthlyRecapPdfBlob(
        students,
        records,
        currentYear,
        currentMonth,
        'Semua Kelas',
        'Semua Sesi',
        letterhead
      );
      const uploaded = await GoogleDriveService.uploadFile(accessToken, {
        fileName,
        mimeType: 'application/pdf',
        blob,
        parentFolderId: folder.id,
      });
      setFeedback({
        type: 'success',
        message: `Laporan PDF "${uploaded.name}" berhasil disimpan ke Google Drive.`,
      });
      await loadDriveWorkspace();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah PDF ke Google Drive.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadExcelReport = async () => {
    if (!accessToken) return;
    setIsUploading(true);
    setFeedback(null);
    try {
      const folder = schoolFolder || (await GoogleDriveService.ensureSchoolFolder(accessToken));
      const { blob, fileName } = ExportService.createMonthlyMatrixExcelBlob(
        students,
        records,
        currentYear,
        currentMonth,
        'all',
        'Semua Sesi',
        letterhead
      );
      const uploaded = await GoogleDriveService.uploadFile(accessToken, {
        fileName,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        blob,
        parentFolderId: folder.id,
      });
      setFeedback({
        type: 'success',
        message: `Rekap Excel "${uploaded.name}" berhasil disimpan ke Google Drive.`,
      });
      await loadDriveWorkspace();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah Excel ke Google Drive.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadJsonBackup = async () => {
    if (!accessToken) return;
    setIsUploading(true);
    setFeedback(null);
    try {
      const folder = schoolFolder || (await GoogleDriveService.ensureSchoolFolder(accessToken));
      const backupPayload = {
        school: letterhead.schoolName,
        yayasan: letterhead.yayasanName,
        motto: letterhead.motto,
        exportedAt: new Date().toISOString(),
        students,
        categories,
        attendanceRecords: records,
        letterhead,
      };
      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
        type: 'application/json',
      });
      const fileName = `Backup_Presensi_${letterhead.schoolName.replace(/\s+/g, '_')}_${
        new Date().toISOString().split('T')[0]
      }.json`;

      const uploaded = await GoogleDriveService.uploadFile(accessToken, {
        fileName,
        mimeType: 'application/json',
        blob,
        parentFolderId: folder.id,
      });
      setFeedback({
        type: 'success',
        message: `Cadangan database "${uploaded.name}" berhasil tersimpan di Google Drive.`,
      });
      await loadDriveWorkspace();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mencadangkan data ke Google Drive.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !accessToken) return;

    setIsUploading(true);
    setFeedback(null);
    try {
      const folder = schoolFolder || (await GoogleDriveService.ensureSchoolFolder(accessToken));
      const uploaded = await GoogleDriveService.uploadFile(accessToken, {
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        blob: file,
        parentFolderId: folder.id,
      });
      setFeedback({
        type: 'success',
        message: `File "${uploaded.name}" berhasil diunggah ke Google Drive.`,
      });
      await loadDriveWorkspace();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah file lokal ke Google Drive.',
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmMutation = async () => {
    if (!accessToken || !pendingMutation) return;
    setIsMutating(true);
    setFeedback(null);

    try {
      if (pendingMutation.type === 'delete') {
        await GoogleDriveService.deleteFile(accessToken, pendingMutation.file.id);
        setFeedback({
          type: 'success',
          message: `File "${pendingMutation.file.name}" telah dihapus dari Google Drive.`,
        });
      } else if (pendingMutation.type === 'rename') {
        const trimmed = pendingMutation.newName.trim();
        if (!trimmed) {
          setIsMutating(false);
          return;
        }
        await GoogleDriveService.renameFile(accessToken, pendingMutation.file.id, trimmed);
        setFeedback({
          type: 'success',
          message: `File "${pendingMutation.file.name}" berhasil diubah namanya menjadi "${trimmed}".`,
        });
      }
      setPendingMutation(null);
      await loadDriveWorkspace();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Operasi pada Google Drive gagal.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const formatFileSize = (sizeStr?: string) => {
    if (!sizeStr) return '-';
    const bytes = Number(sizeStr);
    if (Number.isNaN(bytes)) return '-';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const getFileIcon = (mimeType: string) => {
    if (mimeType === 'application/vnd.google-apps.folder') {
      return <FolderOpen className="w-5 h-5 text-amber-500" />;
    }
    if (mimeType === 'application/pdf') {
      return <FileText className="w-5 h-5 text-rose-600" />;
    }
    if (
      mimeType.includes('spreadsheet') ||
      mimeType.includes('excel') ||
      mimeType === 'application/vnd.google-apps.spreadsheet'
    ) {
      return <FileSpreadsheet className="w-5 h-5 text-emerald-600" />;
    }
    if (mimeType === 'application/json') {
      return <FileJson className="w-5 h-5 text-blue-600" />;
    }
    return <FileIcon className="w-5 h-5 text-slate-500" />;
  };

  // Unauthenticated View -> Official Sign in with Google button
  if (!accessToken) {
    return (
      <div className="space-y-6">
        <div className="bg-white p-8 rounded-3xl border border-slate-200/90 shadow-sm max-w-2xl mx-auto text-center space-y-5 mt-6">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <HardDrive className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="text-xs uppercase font-extrabold tracking-wider text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
              Integrasi Google Drive Sekolah
            </span>
            <h2 className="text-2xl font-extrabold text-slate-900">
              Hubungkan Google Drive {letterhead.schoolName}
            </h2>
            <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
              Dengan izin Anda, sistem dapat menyimpan laporan presensi bulanan (PDF & Excel),
              cadangan database siswa, serta mengelola arsip dokumen sekolah langsung di folder{' '}
              <b>"{`Arsip Presensi SMA IT AL ITTIHAD`}"</b> di Google Drive.
            </p>
          </div>

          <div className="pt-2 flex flex-col items-center gap-3">
            <GoogleSignInButton onClick={onSignIn} isLoading={isLoggingIn} />
            <p className="text-[11px] text-slate-400">
              Akses bersifat aman dan token hanya disimpan di memori sesi aktif browser.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const usedBytes = Number(aboutInfo?.storageQuota?.usage || 0);
  const limitBytes = Number(aboutInfo?.storageQuota?.limit || 0);
  const usedPercent = limitBytes > 0 ? Math.min(100, Math.round((usedBytes / limitBytes) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Header & Account Status */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase font-extrabold tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md flex items-center gap-1.5">
              <FolderCheck className="w-3.5 h-3.5" />
              <span>Google Drive Terhubung</span>
            </span>
            {aboutInfo?.user?.emailAddress && (
              <span className="text-xs font-mono text-slate-500">
                {aboutInfo.user.emailAddress}
              </span>
            )}
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1.5">
            Arsip & Cadangan Google Drive
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Kelola arsip laporan presensi PDF, rekap Excel, dan cadangan data santri di Google Drive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {limitBytes > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="flex items-center justify-between gap-4 mb-1">
                <span className="font-semibold text-slate-600">Penyimpanan Drive</span>
                <span className="font-mono font-bold text-slate-800">{usedPercent}%</span>
              </div>
              <div className="w-32 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full"
                  style={{ width: `${usedPercent}%` }}
                />
              </div>
            </div>
          )}

          <button
            onClick={loadDriveWorkspace}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-700 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>

          <button
            onClick={onSignOut}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs rounded-xl border border-rose-200 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Putuskan</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick Archive Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          onClick={handleUploadPdfReport}
          disabled={isUploading}
          className="p-4 rounded-2xl bg-white hover:bg-rose-50/50 border border-slate-200 hover:border-rose-300 shadow-xs text-left transition flex items-start gap-3 disabled:opacity-50 cursor-pointer"
        >
          <div className="p-2.5 rounded-xl bg-rose-100 text-rose-700">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="font-bold text-slate-900 text-xs">Arsipkan Rekap PDF</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Unggah PDF Kop Resmi bulan ini ke Drive
            </p>
          </div>
        </button>

        <button
          onClick={handleUploadExcelReport}
          disabled={isUploading}
          className="p-4 rounded-2xl bg-white hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 shadow-xs text-left transition flex items-start gap-3 disabled:opacity-50 cursor-pointer"
        >
          <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <p className="font-bold text-slate-900 text-xs">Arsipkan Excel (.XLSX)</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Unggah matriks kehadiran bulan ini
            </p>
          </div>
        </button>

        <button
          onClick={handleUploadJsonBackup}
          disabled={isUploading}
          className="p-4 rounded-2xl bg-white hover:bg-blue-50/50 border border-slate-200 hover:border-blue-300 shadow-xs text-left transition flex items-start gap-3 disabled:opacity-50 cursor-pointer"
        >
          <div className="p-2.5 rounded-xl bg-blue-100 text-blue-700">
            <FileJson className="w-5 h-5" />
          </div>
          <div>
            <p className="font-bold text-slate-900 text-xs">Backup Database JSON</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Simpan cadangan siswa & riwayat presensi
            </p>
          </div>
        </button>

        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="p-4 rounded-2xl bg-white hover:bg-amber-50/50 border border-slate-200 hover:border-amber-300 shadow-xs text-left transition flex items-start gap-3 disabled:opacity-50 cursor-pointer"
        >
          <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <p className="font-bold text-slate-900 text-xs">Unggah Dokumen Lain</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Surat izin/dokter atau berkas dari komputer
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleLocalFileChange}
            className="hidden"
          />
        </button>
      </div>

      {/* Filter & Drive Browser */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setScopeMode('school_folder')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                scopeMode === 'school_folder'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Folder Arsip Sekolah
            </button>
            <button
              onClick={() => setScopeMode('all_drive')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                scopeMode === 'all_drive'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Semua File Google Drive
            </button>

            {schoolFolder?.webViewLink && scopeMode === 'school_folder' && (
              <a
                href={schoolFolder.webViewLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition"
              >
                <span>Buka Folder di Drive</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama file di Drive..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* File Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Nama Berkas</th>
                <th className="py-3 px-4">Ukuran</th>
                <th className="py-3 px-4">Terakhir Diubah</th>
                <th className="py-3 px-4 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {files.map((file) => (
                <tr key={file.id} className="hover:bg-slate-50/80 transition">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-slate-100 flex-shrink-0">
                        {getFileIcon(file.mimeType)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate max-w-xs sm:max-w-md">
                          {file.name}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400 truncate max-w-xs">
                          {file.mimeType}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600">
                    {formatFileSize(file.size)}
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {file.modifiedTime
                      ? new Date(file.modifiedTime).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '-'}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      {file.webViewLink && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          title="Buka di Google Drive"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      {file.mimeType !== 'application/vnd.google-apps.folder' && (
                        <button
                          onClick={() =>
                            GoogleDriveService.downloadFile(accessToken, file.id, file.name)
                          }
                          title="Unduh File"
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        onClick={() =>
                          setPendingMutation({
                            type: 'rename',
                            file,
                            newName: file.name,
                          })
                        }
                        title="Ubah Nama File"
                        className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 transition cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => setPendingMutation({ type: 'delete', file })}
                        title="Hapus dari Google Drive"
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!isLoading && files.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <FolderOpen className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-sm text-slate-600">
                      Belum ada berkas di tampilan ini.
                    </p>
                    <p className="text-xs mt-1">
                      Gunakan tombol di atas untuk mengarsipkan laporan PDF, Excel, atau backup JSON ke Google Drive.
                    </p>
                  </td>
                </tr>
              )}

              {isLoading && (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 mx-auto mb-2 text-emerald-600 animate-spin" />
                    <p className="text-xs font-medium">Memuat daftar berkas Google Drive...</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Explicit Confirmation Modal for Mutating/Destructive Google Drive Operations */}
      {pendingMutation && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2.5 rounded-xl flex-shrink-0 ${
                  pendingMutation.type === 'delete'
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                {pendingMutation.type === 'delete' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <Edit3 className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {pendingMutation.type === 'delete'
                    ? 'Konfirmasi Hapus Berkas Google Drive'
                    : 'Konfirmasi Ubah Nama Berkas'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pendingMutation.type === 'delete' ? (
                    <>
                      Apakah Anda yakin ingin menghapus permanen berkas{' '}
                      <b className="text-slate-900">"{pendingMutation.file.name}"</b> dari Google
                      Drive? Tindakan ini tidak dapat dibatalkan.
                    </>
                  ) : (
                    <>
                      Ubah nama berkas{' '}
                      <b className="text-slate-900">"{pendingMutation.file.name}"</b> di Google
                      Drive:
                    </>
                  )}
                </p>
              </div>
            </div>

            {pendingMutation.type === 'rename' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Nama Baru
                </label>
                <input
                  type="text"
                  value={pendingMutation.newName}
                  onChange={(e) =>
                    setPendingMutation({
                      ...pendingMutation,
                      newName: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                disabled={isMutating}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmMutation}
                disabled={isMutating}
                className={`px-4 py-2 rounded-xl text-white font-bold text-xs shadow-sm transition cursor-pointer disabled:opacity-50 ${
                  pendingMutation.type === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {isMutating
                  ? 'Memproses...'
                  : pendingMutation.type === 'delete'
                  ? 'Ya, Hapus Permanen'
                  : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
