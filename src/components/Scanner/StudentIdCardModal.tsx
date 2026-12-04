import { useRef, useState } from 'react';
import { LetterheadConfig, Student } from '../../types';
import { ExportService } from '../../services/exportService';
import { QrCodeView } from '../common/QrCodeView';
import { SchoolLogo } from '../common/SchoolLogo';
import { X, Printer, Download, Sparkles, Loader2 } from 'lucide-react';

interface StudentIdCardModalProps {
  student: Student | null;
  letterhead?: LetterheadConfig;
  onClose: () => void;
}

export function StudentIdCardModal({ student, letterhead, onClose }: StudentIdCardModalProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  if (!student) return null;

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    try {
      await ExportService.exportStudentCardsPdf([student], letterhead);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in print:static print:bg-white print:p-0">
      <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden print:shadow-none print:border-0">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-slate-800 text-lg">Kartu Presensi Siswa (QR Card)</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Card Canvas */}
        <div className="p-6 flex flex-col items-center justify-center bg-slate-100/70 print:bg-white print:p-0">
          <div
            ref={cardRef}
            id="printable-student-card"
            className="w-[340px] h-[520px] rounded-2xl bg-gradient-to-b from-emerald-800 via-emerald-900 to-teal-950 text-white p-5 shadow-2xl relative overflow-hidden flex flex-col justify-between border-2 border-amber-400/50 print:shadow-none"
          >
            {/* Background Islamic Geometric Watermark */}
            <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full border-[20px] border-emerald-600/20 pointer-events-none" />
            <div className="absolute -left-16 -bottom-16 w-56 h-56 rounded-full border-[20px] border-emerald-500/15 pointer-events-none" />

            {/* Top School Header */}
            <div className="text-center relative z-10 border-b border-emerald-700/60 pb-3">
              <div className="flex items-center justify-center gap-2 mb-1">
                <SchoolLogo size="sm" />
                <div className="text-left">
                  <h4 className="text-xs uppercase font-extrabold tracking-wider text-amber-300">
                    {letterhead?.schoolName || 'SMA IT AL ITTIHAD'}
                  </h4>
                  <p className="text-[10px] text-emerald-200 font-medium">PEKANBARU - RIAU</p>
                </div>
              </div>
              <p className="text-[9px] text-emerald-300/90 font-mono tracking-widest mt-1">
                KARTU TANDA SISWA &amp; PRESENSI DIGITAL
              </p>
            </div>

            {/* Photo & Student Details */}
            <div className="flex flex-col items-center relative z-10 my-auto text-center">
              <div className="relative mb-3">
                <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-amber-400 to-emerald-400 shadow-lg">
                  <div className="w-full h-full rounded-full bg-emerald-950 overflow-hidden flex items-center justify-center text-emerald-300 font-bold text-2xl">
                    {student.photoUrl ? (
                      <img src={student.photoUrl} alt={student.name} className="w-full h-full object-cover" />
                    ) : (
                      <span>{student.name.charAt(0)}</span>
                    )}
                  </div>
                </div>
                <span className="absolute bottom-0 right-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500 text-emerald-950 uppercase shadow">
                  {student.classId}
                </span>
              </div>

              <h2 className="text-base font-bold text-white px-2 leading-tight drop-shadow-sm line-clamp-2">
                {student.name}
              </h2>

              <div className="flex items-center gap-2 mt-1.5 text-xs text-emerald-200">
                <span className="font-mono">NIS: {student.nis}</span>
                <span>•</span>
                <span className="font-mono">NISN: {student.nisn}</span>
              </div>
            </div>

            {/* QR Code Container */}
            <div className="relative z-10 flex flex-col items-center bg-white/95 rounded-xl p-3 text-slate-800 shadow-md">
              <QrCodeView value={student.qrCodeData} size={110} darkColor="#064e3b" />
              <p className="text-[10px] font-mono text-emerald-900 font-semibold tracking-wider mt-1">
                {student.qrCodeData}
              </p>
              <p className="text-[8px] text-slate-500 mt-0.5">
                Scan saat kedatangan, sholat berjamaah &amp; kepulangan
              </p>
            </div>

            {/* Footer motto */}
            <div className="text-center text-[9px] text-emerald-300/80 pt-2 border-t border-emerald-800/80">
              <p>Motto: {letterhead?.motto || 'Alquran Akhlak Prestasi'}</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="p-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-xs text-slate-500">
            Unduh PDF ukuran rapi A4 atau cetak langsung.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-all shadow-sm shadow-emerald-700/20 active:scale-95 cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Download PDF (A4)</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-medium transition-colors cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
