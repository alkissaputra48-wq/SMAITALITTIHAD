import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { AttendanceRecord, Student, LetterheadConfig, ExportCustomOptions } from '../types';

export const ExportService = {
  /**
   * Export daily/filtered attendance records to Excel with customizable columns
   */
  exportAttendanceToExcel(
    records: AttendanceRecord[],
    title: string = 'Rekap_Presensi_SMA_IT_AL_ITTIHAD',
    options?: Partial<ExportCustomOptions>
  ) {
    const data = records.map((r, index) => {
      const row: Record<string, string | number> = {
        No: index + 1,
        Tanggal: r.date,
        Waktu: r.time,
      };

      if (options?.includeNis !== false) row['NIS'] = r.studentNis;
      row['Nama Siswa'] = r.studentName;
      if (options?.includeClass !== false) row['Kelas'] = r.classId;
      row['Kategori Sesi'] = r.categoryName;
      row['Status'] = r.status.toUpperCase();
      row['Metode Absensi'] = r.method === 'qr_scan' ? 'Scan QR Code' : 'Input Manual';
      if (options?.includeNotes !== false) row['Keterangan'] = r.notes || '-';
      row['Petugas'] = r.verifiedBy;

      return row;
    });

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Presensi');
    XLSX.writeFile(workbook, `${title}_${new Date().toISOString().split('T')[0]}.xlsx`);
  },

  /**
   * Generate Monthly Attendance Matrix (Dates 1-31 x Students) Excel Blob
   */
  createMonthlyMatrixExcelBlob(
    students: Student[],
    records: AttendanceRecord[],
    year: number,
    month: number,
    className?: string,
    _categoryName?: string,
    letterhead?: LetterheadConfig
  ): { blob: Blob; fileName: string } {
    const daysInMonth = new Date(year, month, 0).getDate();
    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];

    const filteredStudents = className && className !== 'all' && className !== 'Semua Kelas'
      ? students.filter(s => s.classId === className)
      : students;

    const rows: Record<string, string | number>[] = [];

    filteredStudents.forEach((student, index) => {
      const studentRecords = records.filter(
        r => r.studentId === student.id &&
             new Date(r.date).getFullYear() === year &&
             new Date(r.date).getMonth() + 1 === month
      );

      let hadirCount = 0;
      let terlambatCount = 0;
      let izinCount = 0;
      let sakitCount = 0;
      let alpaCount = 0;

      const rowObj: Record<string, string | number> = {
        No: index + 1,
        NIS: student.nis,
        'Nama Siswa': student.name,
        Kelas: student.classId,
      };

      for (let day = 1; day <= daysInMonth; day++) {
        const dayStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const dayRecord = studentRecords.find(r => r.date === dayStr);

        let code = '-';
        if (dayRecord) {
          switch (dayRecord.status) {
            case 'hadir':
              code = 'H';
              hadirCount++;
              break;
            case 'terlambat':
              code = 'T';
              terlambatCount++;
              break;
            case 'izin':
              code = 'I';
              izinCount++;
              break;
            case 'sakit':
              code = 'S';
              sakitCount++;
              break;
            case 'alpa':
              code = 'A';
              alpaCount++;
              break;
          }
        }
        rowObj[`Tgl ${day}`] = code;
      }

      const totalRecorded = hadirCount + terlambatCount + izinCount + sakitCount + alpaCount;
      const effectivePresent = hadirCount + terlambatCount;
      const percentage = totalRecorded > 0 ? Math.round((effectivePresent / totalRecorded) * 100) : 0;

      rowObj['Hadir (H)'] = hadirCount;
      rowObj['Terlambat (T)'] = terlambatCount;
      rowObj['Izin (I)'] = izinCount;
      rowObj['Sakit (S)'] = sakitCount;
      rowObj['Alpa (A)'] = alpaCount;
      rowObj['% Kehadiran'] = `${percentage}%`;

      rows.push(rowObj);
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `Rekap ${monthNames[month - 1]}`);

    const fileName = `Rekap_${(letterhead?.schoolName || 'SMAIT').replace(/\s+/g, '_')}_${monthNames[month - 1]}_${year}_${className || 'Semua'}.xlsx`;
    const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([arrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    return { blob, fileName };
  },

  /**
   * Export Monthly Attendance Matrix (Dates 1-31 x Students) to Excel
   */
  exportMonthlyMatrixToExcel(
    students: Student[],
    records: AttendanceRecord[],
    year: number,
    month: number,
    className?: string,
    categoryName?: string,
    letterhead?: LetterheadConfig
  ) {
    const { blob, fileName } = this.createMonthlyMatrixExcelBlob(
      students,
      records,
      year,
      month,
      className,
      categoryName,
      letterhead
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  /**
   * Export Single Student Academic Year Attendance Transcript to Excel
   */
  exportSingleStudentYearToExcel(
    student: Student,
    monthlyBreakdown: { monthName: string; monthNumber: number; hadir: number; terlambat: number; izin: number; sakit: number; alpa: number; totalDays: number; percent: number }[],
    academicYear: string,
    letterhead?: LetterheadConfig
  ) {
    const data = monthlyBreakdown.map((m, idx) => ({
      No: idx + 1,
      Bulan: m.monthName,
      'Hadir (H)': m.hadir,
      'Terlambat (T)': m.terlambat,
      'Izin (I)': m.izin,
      'Sakit (S)': m.sakit,
      'Alpa (A)': m.alpa,
      'Total Hari': m.totalDays,
      '% Kehadiran': `${m.percent}%`,
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, `Transkrip ${student.nis}`);
    XLSX.writeFile(workbook, `Transkrip_Presensi_Tahunan_${student.name.replace(/\s+/g, '_')}_${academicYear}.xlsx`);
  },

  /**
   * Export Master Student List to Excel
   */
  exportStudentsToExcel(students: Student[]) {
    const data = students.map((s, idx) => ({
      No: idx + 1,
      NIS: s.nis,
      NISN: s.nisn,
      'Nama Lengkap': s.name,
      'Jenis Kelamin': s.gender === 'L' ? 'Laki-laki' : 'Perempuan',
      Kelas: s.classId,
      'Nama Orang Tua / Wali': s.parentName,
      'No. WhatsApp Wali': s.parentPhone,
      Alamat: s.address || '-',
      'Kode QR': s.qrCodeData,
      Status: s.status.toUpperCase(),
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Siswa');
    XLSX.writeFile(workbook, `Data_Siswa_SMA_IT_AL_ITTIHAD_${new Date().toISOString().split('T')[0]}.xlsx`);
  },

  /**
   * Generate Blank Sample Excel for Bulk Import
   */
  downloadBulkImportTemplate() {
    const sampleData = [
      {
        NIS: '242510119',
        NISN: '0071234599',
        'Nama Siswa': 'Fathan Robbani',
        'Jenis Kelamin (L/P)': 'L',
        Kelas: 'XII 1',
        'Nama Orang Tua': 'H. Robbani',
        'No WhatsApp Ortu': '081234567890',
        Alamat: 'Pekanbaru, Riau',
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Siswa');
    XLSX.writeFile(workbook, 'Template_Import_Siswa_SMAIT_AlIttihad.xlsx');
  },

  /**
   * Generate Official PDF Attendance Recap Blob with Dynamic Kop & Customizable Fields
   */
  createMonthlyRecapPdfBlob(
    students: Student[],
    records: AttendanceRecord[],
    year: number,
    month: number,
    className: string = 'Semua Kelas',
    categoryName: string = 'Semua Sesi',
    letterhead?: LetterheadConfig,
    options?: Partial<ExportCustomOptions>
  ): { blob: Blob; fileName: string } {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const monthLabel = monthNames[month - 1];

    const yayasan = letterhead?.yayasanName || 'YAYASAN KESATUAN PENDIDIKAN ISLAM AL ITTIHAD';
    const school = letterhead?.schoolName || 'SMA IT AL ITTIHAD';
    const motto = letterhead?.motto || 'Alquran Akhlak Prestasi';
    const npsn = letterhead?.npsn || '10404435';
    const nss = letterhead?.nss || '304096008035';
    const accreditation = letterhead?.accreditation || 'A (Unggul)';
    const address = letterhead?.address || 'Kompleks Chevron Rumbai, Lembah Damai, Rumbai Pesisir, Pekanbaru, Riau 28265';
    const phone = letterhead?.phone || '(0761) 51522';
    const email = letterhead?.email || 'info@alittihad.sch.id';
    const website = letterhead?.website || 'www.smaitalittihad.sch.id';

    // --- KOP SURAT DINAMIS ---
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(6, 95, 70); // Emerald 800
    doc.text(yayasan.toUpperCase(), 148, 13, { align: 'center' });

    doc.setFontSize(17);
    doc.setTextColor(4, 120, 87); // Emerald 700
    doc.text(school.toUpperCase(), 148, 20, { align: 'center' });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(180, 83, 9); // Amber 700
    doc.text(`Motto: "${motto}"`, 148, 25, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105); // Slate 600
    doc.text(`Akreditasi: "${accreditation}" | NSS: ${nss} | NPSN: ${npsn}`, 148, 29, { align: 'center' });
    doc.text(address, 148, 33, { align: 'center' });
    doc.text(`Website: ${website} | Email: ${email} | Telp: ${phone}`, 148, 37, { align: 'center' });

    // Decorative double horizontal header bar
    doc.setDrawColor(4, 120, 87);
    doc.setLineWidth(1.2);
    doc.line(14, 40, 283, 40);
    doc.setDrawColor(217, 119, 6); // Amber
    doc.setLineWidth(0.4);
    doc.line(14, 41.5, 283, 41.5);

    // Document Title & Subtitle
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 41, 59);
    doc.text(options?.reportTitle || 'LAPORAN REKAPITULASI KEHADIRAN SISWA BULANAN', 148, 48, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Periode: ${monthLabel} ${year}   |   Rombel: ${className}   |   Sesi: ${categoryName}`, 148, 52.5, { align: 'center' });

    // Filter students
    const filteredStudents = className && className !== 'Semua Kelas' && className !== 'all'
      ? students.filter(s => s.classId === className)
      : students;

    // Build dynamic table columns based on options
    const tableColumns: { header: string; dataKey: string }[] = [{ header: 'No', dataKey: 'no' }];

    if (options?.includeNis !== false) tableColumns.push({ header: 'NIS', dataKey: 'nis' });
    tableColumns.push({ header: 'Nama Siswa', dataKey: 'name' });
    if (options?.includeClass !== false) tableColumns.push({ header: 'Kelas', dataKey: 'kelas' });

    if (options?.includeHadir !== false) tableColumns.push({ header: 'Hadir (H)', dataKey: 'hadir' });
    if (options?.includeTerlambat !== false) tableColumns.push({ header: 'Terlambat (T)', dataKey: 'terlambat' });
    if (options?.includeIzin !== false) tableColumns.push({ header: 'Izin (I)', dataKey: 'izin' });
    if (options?.includeSakit !== false) tableColumns.push({ header: 'Sakit (S)', dataKey: 'sakit' });
    if (options?.includeAlpa !== false) tableColumns.push({ header: 'Alpa (A)', dataKey: 'alpa' });

    tableColumns.push({ header: 'Total Hadir', dataKey: 'totalHadir' });
    if (options?.includePercentage !== false) tableColumns.push({ header: '% Hadir', dataKey: 'persen' });

    const tableRows = filteredStudents.map((s, idx) => {
      const studentRecords = records.filter(
        r => r.studentId === s.id &&
             new Date(r.date).getFullYear() === year &&
             new Date(r.date).getMonth() + 1 === month
      );

      const hadir = studentRecords.filter(r => r.status === 'hadir').length;
      const terlambat = studentRecords.filter(r => r.status === 'terlambat').length;
      const izin = studentRecords.filter(r => r.status === 'izin').length;
      const sakit = studentRecords.filter(r => r.status === 'sakit').length;
      const alpa = studentRecords.filter(r => r.status === 'alpa').length;

      const totalRecorded = hadir + terlambat + izin + sakit + alpa;
      const effective = hadir + terlambat;
      const percent = totalRecorded > 0 ? Math.round((effective / totalRecorded) * 100) : 0;

      return {
        no: idx + 1,
        nis: s.nis,
        name: s.name,
        kelas: s.classId,
        hadir,
        terlambat,
        izin,
        sakit,
        alpa,
        totalHadir: effective,
        persen: `${percent}%`,
      };
    });

    autoTable(doc, {
      startY: 56,
      columns: tableColumns,
      body: tableRows,
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [6, 95, 70],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      margin: { left: 14, right: 14 },
    });

    // Signature Footer
    const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

    if (finalY + 35 > 195) {
      doc.addPage();
    }

    const sigY = finalY + 35 > 195 ? 20 : finalY;
    const todayFormatted = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);

    // Left Signature
    doc.text('Mengetahui,', 40, sigY);
    doc.text('Koordinator Kesiswaan & Ibadah', 40, sigY + 5);
    doc.text(school, 40, sigY + 9);
    doc.setFont('helvetica', 'bold');
    doc.text(letterhead?.counselorName || 'Ustadz Ahmad Fauzi, Lc.', 40, sigY + 28);
    doc.setFont('helvetica', 'normal');
    doc.text(letterhead?.counselorNiy || 'NIY. 201208 1 042', 40, sigY + 32);

    // Right Signature
    doc.text(`Pekanbaru, ${todayFormatted}`, 215, sigY);
    doc.text('Kepala Sekolah', 215, sigY + 5);
    doc.text(school, 215, sigY + 9);
    doc.setFont('helvetica', 'bold');
    doc.text(letterhead?.headmasterName || 'Alkis Saputra, S.Pd., M.Kom.', 215, sigY + 28);
    doc.setFont('helvetica', 'normal');
    doc.text(letterhead?.headmasterNip || 'NIP. 19880530 201101 1 008', 215, sigY + 32);

    const fileName = `Laporan_Presensi_${school.replace(/\s+/g, '_')}_${monthLabel}_${year}.pdf`;
    const blob = doc.output('blob');
    return { blob, fileName };
  },

  /**
   * Export Official PDF Attendance Recap with Dynamic Kop & Customizable Fields
   */
  exportMonthlyRecapPdf(
    students: Student[],
    records: AttendanceRecord[],
    year: number,
    month: number,
    className: string = 'Semua Kelas',
    categoryName: string = 'Semua Sesi',
    letterhead?: LetterheadConfig,
    options?: Partial<ExportCustomOptions>
  ) {
    const { blob, fileName } = this.createMonthlyRecapPdfBlob(
      students,
      records,
      year,
      month,
      className,
      categoryName,
      letterhead,
      options
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  /**
   * Export Single Student Academic Year Attendance Report to PDF
   */
  exportSingleStudentYearPdf(
    student: Student,
    monthlyBreakdown: { monthName: string; monthNumber: number; hadir: number; terlambat: number; izin: number; sakit: number; alpa: number; totalDays: number; percent: number }[],
    academicYear: string,
    letterhead?: LetterheadConfig
  ) {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const yayasan = letterhead?.yayasanName || 'YAYASAN KESATUAN PENDIDIKAN ISLAM AL ITTIHAD';
    const school = letterhead?.schoolName || 'SMA IT AL ITTIHAD';
    const motto = letterhead?.motto || 'Alquran Akhlak Prestasi';
    const address = letterhead?.address || 'Kompleks Chevron Rumbai, Lembah Damai, Pekanbaru, Riau';

    // Kop Surat
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(6, 95, 70);
    doc.text(yayasan.toUpperCase(), 105, 14, { align: 'center' });

    doc.setFontSize(15);
    doc.setTextColor(4, 120, 87);
    doc.text(school.toUpperCase(), 105, 20, { align: 'center' });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(180, 83, 9);
    doc.text(`Motto: "${motto}"`, 105, 25, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(address, 105, 29, { align: 'center' });

    // Decorative line
    doc.setDrawColor(4, 120, 87);
    doc.setLineWidth(1.2);
    doc.line(14, 33, 196, 33);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.4);
    doc.line(14, 34.5, 196, 34.5);

    // Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(30, 41, 59);
    doc.text('TRANSKRIP REKAPITULASI KEHADIRAN SISWA TAHUNAN', 105, 42, { align: 'center' });
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Tahun Ajaran ${academicYear}`, 105, 47, { align: 'center' });

    // Student identity card
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, 52, 182, 24, 2, 2, 'FD');

    doc.setFontSize(9);
    doc.text('Nama Siswa', 20, 58);
    doc.text(`:  ${student.name}`, 55, 58);
    doc.text('NIS / NISN', 20, 64);
    doc.text(`:  ${student.nis} / ${student.nisn}`, 55, 64);
    doc.text('Kelas / Rombel', 20, 70);
    doc.text(`:  ${student.classId}`, 55, 70);

    doc.text('Nama Wali', 120, 58);
    doc.text(`:  ${student.parentName}`, 148, 58);
    doc.text('WhatsApp Wali', 120, 64);
    doc.text(`:  ${student.parentPhone}`, 148, 64);
    doc.text('Status Siswa', 120, 70);
    doc.text(`:  ${student.status.toUpperCase()}`, 148, 70);

    // Table of Monthly Totals
    const columns = [
      { header: 'No', dataKey: 'no' },
      { header: 'Bulan', dataKey: 'bulan' },
      { header: 'Hadir (H)', dataKey: 'hadir' },
      { header: 'Terlambat (T)', dataKey: 'terlambat' },
      { header: 'Izin (I)', dataKey: 'izin' },
      { header: 'Sakit (S)', dataKey: 'sakit' },
      { header: 'Alpa (A)', dataKey: 'alpa' },
      { header: '% Kehadiran', dataKey: 'persen' },
    ];

    let sumHadir = 0;
    let sumTerlambat = 0;
    let sumIzin = 0;
    let sumSakit = 0;
    let sumAlpa = 0;

    const rows: Record<string, string | number>[] = monthlyBreakdown.map((m, idx) => {
      sumHadir += m.hadir;
      sumTerlambat += m.terlambat;
      sumIzin += m.izin;
      sumSakit += m.sakit;
      sumAlpa += m.alpa;

      return {
        no: idx + 1,
        bulan: m.monthName,
        hadir: m.hadir,
        terlambat: m.terlambat,
        izin: m.izin,
        sakit: m.sakit,
        alpa: m.alpa,
        persen: `${m.percent}%`,
      };
    });

    const totalDaysRecorded = sumHadir + sumTerlambat + sumIzin + sumSakit + sumAlpa;
    const effectivePresent = sumHadir + sumTerlambat;
    const overallPercentage = totalDaysRecorded > 0 ? Math.round((effectivePresent / totalDaysRecorded) * 100) : 0;

    // Add Total Row
    rows.push({
      no: '-',
      bulan: 'TOTAL AKUMULASI',
      hadir: sumHadir,
      terlambat: sumTerlambat,
      izin: sumIzin,
      sakit: sumSakit,
      alpa: sumAlpa,
      persen: `${overallPercentage}%`,
    });

    autoTable(doc, {
      startY: 81,
      columns,
      body: rows,
      theme: 'grid',
      styles: {
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [6, 95, 70],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        no: { halign: 'center', cellWidth: 10 },
        bulan: { cellWidth: 40 },
        hadir: { halign: 'center', cellWidth: 22 },
        terlambat: { halign: 'center', cellWidth: 24 },
        izin: { halign: 'center', cellWidth: 20 },
        sakit: { halign: 'center', cellWidth: 20 },
        alpa: { halign: 'center', cellWidth: 20 },
        persen: { halign: 'center', cellWidth: 26, fontStyle: 'bold' },
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      margin: { left: 14, right: 14 },
    });

    const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;

    const todayFormatted = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    // Signature Block
    doc.setFontSize(8.5);
    doc.text('Mengetahui,', 25, finalY);
    doc.text('Wali Kelas / Guru Piket', 25, finalY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(letterhead?.counselorName || 'Ustadz Ahmad Fauzi, Lc.', 25, finalY + 26);
    doc.setFont('helvetica', 'normal');
    doc.text(letterhead?.counselorNiy || 'NIY. 201208 1 042', 25, finalY + 30);

    doc.text(`Pekanbaru, ${todayFormatted}`, 130, finalY);
    doc.text('Kepala Sekolah', 130, finalY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(letterhead?.headmasterName || 'Alkis Saputra, S.Pd., M.Kom.', 130, finalY + 26);
    doc.setFont('helvetica', 'normal');
    doc.text(letterhead?.headmasterNip || 'NIP. 19880530 201101 1 008', 130, finalY + 30);

    doc.save(`Transkrip_Presensi_${student.name.replace(/\s+/g, '_')}_${academicYear}.pdf`);
  },

  /**
   * Export neat, cut-ready Student QR ID Cards onto A4 Portrait PDF (2 columns x 4 rows = 8 cards/page)
   */
  async exportStudentCardsPdf(
    students: Student[],
    letterhead?: LetterheadConfig,
    fileName?: string
  ): Promise<void> {
    if (students.length === 0) return;

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const schoolName = (letterhead?.schoolName || 'SMA IT AL ITTIHAD').toUpperCase();
    const motto = letterhead?.motto || 'Alquran Akhlak Prestasi';

    // A4 portrait = 210mm x 297mm
    // 2 cols x 4 rows => width: 12 + 89 + 8 + 89 + 12 = 210mm; height: 11 + 4*64 + 3*5 + 11 = 293mm
    const marginX = 12;
    const marginY = 11;
    const cardW = 89;
    const cardH = 64;
    const gapX = 8;
    const gapY = 5;
    const cardsPerPage = 8;
    const totalPages = Math.ceil(students.length / cardsPerPage);

    const qrUrls = await Promise.all(
      students.map((s) =>
        QRCode.toDataURL(s.qrCodeData || `SMAIT-${s.nis}-${s.nisn}`, {
          width: 320,
          margin: 1,
          errorCorrectionLevel: 'H',
          color: { dark: '#064e3b', light: '#ffffff' },
        })
      )
    );

    const drawPageFooter = (pageNum: number) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${schoolName} — Kartu Presensi QR Digital (Cetak ukuran 100% pada kertas A4) • Halaman ${pageNum} / ${totalPages}`,
        105,
        292.5,
        { align: 'center' }
      );
    };

    students.forEach((student, idx) => {
      const pageIndex = Math.floor(idx / cardsPerPage);
      const posOnPage = idx % cardsPerPage;

      if (idx > 0 && posOnPage === 0) {
        doc.addPage();
      }

      if (posOnPage === 0) {
        drawPageFooter(pageIndex + 1);
      }

      const col = posOnPage % 2;
      const row = Math.floor(posOnPage / 2);
      const x = marginX + col * (cardW + gapX);
      const y = marginY + row * (cardH + gapY);

      // Subtle dashed cut guide outside card edge
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.rect(x - 1, y - 1, cardW + 2, cardH + 2);
      doc.setLineDashPattern([], 0);

      // Card main container
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(6, 95, 70);
      doc.setLineWidth(0.5);
      doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

      // Top Emerald Header Band
      doc.setFillColor(6, 95, 70);
      doc.roundedRect(x, y, cardW, 13, 2.5, 2.5, 'F');
      // Square off bottom corners of header band
      doc.rect(x, y + 9, cardW, 4, 'F');

      // Thin Amber accent strip below header
      doc.setFillColor(217, 119, 6);
      doc.rect(x, y + 13, cardW, 1.1, 'F');

      // School Header Text
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(255, 255, 255);
      doc.text(schoolName, x + cardW / 2, y + 5.8, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(253, 230, 138);
      doc.text('KARTU TANDA SISWA & PRESENSI DIGITAL', x + cardW / 2, y + 10.2, { align: 'center' });

      // QR Code Frame (left column)
      const qrBoxX = x + 4.5;
      const qrBoxY = y + 17.5;
      const qrSize = 29;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(qrBoxX, qrBoxY, qrSize + 2, qrSize + 2, 1.5, 1.5, 'FD');
      doc.addImage(qrUrls[idx], 'PNG', qrBoxX + 1, qrBoxY + 1, qrSize, qrSize);

      // QR payload code under QR box
      doc.setFont('courier', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(6, 78, 59);
      doc.text(student.nis, qrBoxX + (qrSize + 2) / 2, qrBoxY + qrSize + 5.2, { align: 'center' });

      // Right Column: Class pill + Student Identity
      const infoX = qrBoxX + qrSize + 5.5;
      const infoMaxW = cardW - (infoX - x) - 4;

      // Class badge
      const classLabel = `KELAS ${student.classId}`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const badgeW = Math.min(infoMaxW, doc.getTextWidth(classLabel) + 6);
      doc.setFillColor(209, 250, 229);
      doc.setDrawColor(16, 185, 129);
      doc.setLineWidth(0.25);
      doc.roundedRect(infoX, y + 17.5, badgeW, 5.2, 1.2, 1.2, 'FD');
      doc.setTextColor(6, 95, 70);
      doc.text(classLabel, infoX + badgeW / 2, y + 21.1, { align: 'center' });

      // Student Full Name (wrapped cleanly up to 2 lines)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(15, 23, 42);
      const nameLines = doc.splitTextToSize(student.name, infoMaxW) as string[];
      const visibleNameLines = nameLines.slice(0, 2);
      doc.text(visibleNameLines, infoX, y + 27.5);

      const metaStartY = visibleNameLines.length > 1 ? y + 36.2 : y + 33.2;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(71, 85, 105);
      doc.text(`NIS   : ${student.nis}`, infoX, metaStartY);
      doc.text(`NISN : ${student.nisn || '-'}`, infoX, metaStartY + 4.3);
      doc.text(`JK     : ${student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}`, infoX, metaStartY + 8.6);

      // Card Bottom Footer Bar
      const footerY = y + cardH - 7.5;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(x + 4, footerY, x + cardW - 4, footerY);

      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.5);
      doc.setTextColor(180, 83, 9);
      doc.text(`Motto: "${motto}"`, x + 4.5, y + cardH - 3.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text('PEKANBARU - RIAU', x + cardW - 4.5, y + cardH - 3.2, { align: 'right' });
    });

    const outName =
      fileName ||
      (students.length === 1
        ? `Kartu_QR_${students[0].name.replace(/\s+/g, '_')}_${students[0].nis}_A4.pdf`
        : `Kartu_QR_Massal_A4_${students.length}_Siswa.pdf`);

    doc.save(outName);
  },
};
