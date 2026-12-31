import PDFDocument from 'pdfkit';
import type { ResultVisibilityPolicy } from '../src/types';
import { calculateAccumulatedResult, sanitizePublicResultBreakdown } from '../src/lib/selectionEngine';

export function buildGraduationProofPdf(params: {
  programName: string;
  batchName: string;
  announcementDate: string;
  registrationNumber: string;
  verificationCode: string;
  fullName: string;
  province: string;
  schoolOrInstitution: string;
  adminStatus: 'draft' | 'menunggu_verifikasi' | 'perlu_perbaikan' | 'lolos' | 'tidak_lolos';
  cbtScore: number | null;
  videoScore: number | null;
  cbtWeight: number;
  videoWeight: number;
  rankOrder: number | null;
  finalDecision: 'belum_ditetapkan' | 'lulus' | 'tidak_lulus';
  publicNote: string | null;
  certificateCode: string | null;
  policy: ResultVisibilityPolicy;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header band Deep Charcoal + Gold accent
    doc.rect(0, 0, doc.page.width, 110).fill('#1A1A24');
    doc.rect(0, 110, doc.page.width, 5).fill('#D4A017');

    doc.fillColor('#F5D98F').fontSize(10).font('Helvetica-Bold').text('DUTA PELAJAR BERBUDAYA INDONESIA (DPBI)', 48, 30);
    doc.fillColor('#FFFFFF').fontSize(18).font('Helvetica-Bold').text('BUKTI RESMI HASIL SELEKSI', 48, 48);
    doc.fillColor('#D8DAE3').fontSize(10).font('Helvetica').text(`${params.programName} · ${params.batchName}`, 48, 74);

    doc.y = 140;
    doc.fillColor('#1A1A24').fontSize(11).font('Helvetica-Bold').text('IDENTITAS PESERTA');
    doc.moveTo(48, doc.y + 4).lineTo(doc.page.width - 48, doc.y + 4).strokeColor('#E4E6EC').stroke();
    doc.moveDown(0.7);

    const rows: Array<[string, string]> = [
      ['Nomor Registrasi', params.registrationNumber],
      ['Nama Lengkap', params.fullName],
      ['Provinsi Perwakilan', params.province],
      ['Sekolah / Institusi', params.schoolOrInstitution],
      ['Kode Verifikasi Hasil', params.verificationCode],
      ['Tanggal Pengumuman', params.announcementDate.slice(0, 10)],
    ];

    for (const [label, val] of rows) {
      doc.fillColor('#636675').fontSize(10).font('Helvetica').text(label, 48, doc.y, { continued: true, width: 170 });
      doc.fillColor('#1A1A24').font('Helvetica-Bold').text(`: ${val}`);
      doc.moveDown(0.25);
    }

    doc.moveDown(0.8);
    const isPassed = params.finalDecision === 'lulus';
    doc
      .roundedRect(48, doc.y, doc.page.width - 96, 68, 6)
      .fill(isPassed ? '#F0F7F4' : '#FDFBF7')
      .strokeColor(isPassed ? '#15803D' : '#E4E6EC')
      .stroke();

    const boxTop = doc.y + 14;
    doc
      .fillColor(isPassed ? '#15803D' : '#1A1A24')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text(
        isPassed
          ? 'SELAMAT! DINYATAKAN LULUS SEBAGAI PESERTA TERPILIH DPBI'
          : 'BELUM MEMENUHI KUOTA PESERTA TERPILIH PADA PERIODE INI',
        64,
        boxTop,
        { width: doc.page.width - 128 }
      );

    if (params.certificateCode && isPassed) {
      doc.fillColor('#4B4E5C').fontSize(9.5).font('Helvetica').text(`Nomor Penetapan: ${params.certificateCode}`, 64, boxTop + 26);
    }

    doc.y = boxTop + 72;
    const acc = calculateAccumulatedResult({
      cbtScore: params.cbtScore,
      videoScore: params.videoScore,
      cbtWeight: params.cbtWeight,
      videoWeight: params.videoWeight,
    });
    const clean = sanitizePublicResultBreakdown(acc, params.adminStatus, params.rankOrder, params.publicNote, params.policy);

    doc.fillColor('#1A1A24').fontSize(11).font('Helvetica-Bold').text('RINCIAN HASIL SELEKSI');
    doc.moveTo(48, doc.y + 4).lineTo(doc.page.width - 48, doc.y + 4).strokeColor('#E4E6EC').stroke();
    doc.moveDown(0.7);

    const scoreRows: Array<[string, string]> = [];
    if (clean.adminStatus !== null) scoreRows.push(['Seleksi Administrasi', clean.adminStatus.toUpperCase()]);
    if (clean.cbtScore !== null) scoreRows.push(['Nilai Seleksi CBT', String(clean.cbtScore)]);
    if (clean.videoScore !== null) scoreRows.push(['Nilai Seleksi Video Profil', String(clean.videoScore)]);
    if (clean.weightedCbt !== null && clean.cbtWeight !== null) {
      scoreRows.push([`Nilai Berbobot CBT (${clean.cbtWeight}%)`, String(clean.weightedCbt)]);
    }
    if (clean.weightedVideo !== null && clean.videoWeight !== null) {
      scoreRows.push([`Nilai Berbobot Video (${clean.videoWeight}%)`, String(clean.weightedVideo)]);
    }
    if (clean.totalScore !== null) scoreRows.push(['Total Akumulasi Nilai', String(clean.totalScore)]);
    if (clean.rankOrder !== null) scoreRows.push(['Peringkat / Nomor Urut', `#${clean.rankOrder}`]);

    for (const [label, val] of scoreRows) {
      doc.fillColor('#636675').fontSize(10).font('Helvetica').text(label, 48, doc.y, { continued: true, width: 220 });
      doc.fillColor('#1A1A24').font('Helvetica-Bold').text(`: ${val}`);
      doc.moveDown(0.25);
    }

    if (clean.publicNote) {
      doc.moveDown(0.6);
      doc.fillColor('#1A1A24').fontSize(10).font('Helvetica-Bold').text('Catatan Resmi Panitia:');
      doc.fillColor('#4B4E5C').fontSize(10).font('Helvetica').text(clean.publicNote, { width: doc.page.width - 96 });
    }

    doc.moveDown(1.5);
    doc
      .fillColor('#636675')
      .fontSize(8.5)
      .font('Helvetica')
      .text(
        'Dokumen ini diterbitkan secara resmi oleh Sistem Portal Pendaftaran dan Seleksi DPBI. Keaslian dokumen dapat diverifikasi menggunakan Nomor Registrasi dan Kode Verifikasi pada halaman /hasil-seleksi.',
        48,
        doc.page.height - 80,
        { width: doc.page.width - 96 }
      );

    doc.end();
  });
}

export function buildAdminReportPdf(title: string, columns: string[], rows: string[][]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 64).fill('#1A1A24');
    doc.rect(0, 64, doc.page.width, 3).fill('#D4A017');
    doc.fillColor('#F5D98F').fontSize(9).font('Helvetica-Bold').text('PORTAL PENDAFTARAN & SELEKSI DPBI', 36, 16);
    doc.fillColor('#FFFFFF').fontSize(14).font('Helvetica-Bold').text(title, 36, 32);

    doc.y = 82;
    doc.fillColor('#636675').fontSize(8.5).font('Helvetica').text(`Dicetak pada: ${new Date().toISOString()} · Total baris: ${rows.length}`, 36, 76);
    doc.moveDown(0.8);

    const colWidth = Math.floor((doc.page.width - 72) / columns.length);
    const drawRow = (cells: string[], isHeader = false) => {
      if (doc.y > doc.page.height - 55) {
        doc.addPage();
        doc.y = 40;
      }
      const startY = doc.y;
      if (isHeader) {
        doc.rect(36, startY - 3, doc.page.width - 72, 18).fill('#FDF5E6');
      }
      cells.forEach((cell, idx) => {
        doc
          .fillColor(isHeader ? '#1A1A24' : '#4B4E5C')
          .fontSize(8)
          .font(isHeader ? 'Helvetica-Bold' : 'Helvetica')
          .text(String(cell ?? '-').slice(0, 32), 40 + idx * colWidth, startY, {
            width: colWidth - 6,
            lineBreak: false,
          });
      });
      doc.y = startY + 18;
    };

    drawRow(columns, true);
    for (const r of rows) {
      drawRow(r, false);
    }

    doc.end();
  });
}

export function buildParticipantCardPdf(params: {
  fullName: string;
  registrationNumber: string;
  batchName: string;
  programName: string;
  province: string;
  schoolOrInstitution: string;
  statusLabel: string;
  photoBuffer?: Buffer | null;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [420, 270], margin: 22 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, 420, 270).fill('#FDFBF7');
    doc.rect(0, 0, 420, 62).fill('#1A1A24');
    doc.rect(0, 62, 420, 4).fill('#D4A017');

    doc.fillColor('#F5D98F').fontSize(8.5).font('Helvetica-Bold').text('ADMISSION DPBI · KARTU PESERTA RESMI', 22, 18);
    doc.fillColor('#FFFFFF').fontSize(12).font('Helvetica-Bold').text(params.programName.slice(0, 48), 22, 33);

    if (params.photoBuffer) {
      try {
        doc.image(params.photoBuffer, 22, 84, { fit: [78, 96] });
      } catch {
        doc.roundedRect(22, 84, 78, 96, 6).strokeColor('#D4A017').stroke();
      }
    } else {
      doc.roundedRect(22, 84, 78, 96, 6).fill('#FDF5E6').strokeColor('#D4A017').stroke();
      doc.fillColor('#6E4F2A').fontSize(8).font('Helvetica-Bold').text('PAS FOTO', 38, 128);
    }

    const left = 116;
    doc.fillColor('#6E4F2A').fontSize(8).font('Helvetica-Bold').text('NOMOR REGISTRASI', left, 84);
    doc.fillColor('#1A1A24').fontSize(13).font('Helvetica-Bold').text(params.registrationNumber, left, 96);

    doc.fillColor('#636675').fontSize(8).font('Helvetica').text('NAMA PESERTA', left, 118);
    doc.fillColor('#1A1A24').fontSize(11).font('Helvetica-Bold').text(params.fullName, left, 129, { width: 280 });

    doc.fillColor('#636675').fontSize(8).font('Helvetica').text('BATCH & STATUS', left, 150);
    doc.fillColor('#1A1A24').fontSize(9.5).font('Helvetica-Bold').text(`${params.batchName} · ${params.statusLabel}`, left, 161, { width: 280 });

    doc.fillColor('#636675').fontSize(8).font('Helvetica').text('ASAL PROVINSI / SEKOLAH', left, 182);
    doc.fillColor('#4B4E5C').fontSize(8.5).font('Helvetica').text(`${params.province} · ${params.schoolOrInstitution}`, left, 193, { width: 280 });

    doc.moveTo(22, 226).lineTo(398, 226).strokeColor('#E4E6EC').stroke();
    doc.fillColor('#636675').fontSize(7.5).font('Helvetica').text('Kartu ini diterbitkan secara resmi oleh ADMISSION DPBI. Data sensitif dilindungi dan tidak ditampilkan pada kartu.', 22, 236, { width: 376 });

    doc.end();
  });
}

