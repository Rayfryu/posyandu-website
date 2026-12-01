import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { formatUmurLengkap } from '../health/umur';
import type {
  KmsDetailResponse,
  LaporanSkdnResponse,
  PosyanduSettings,
  SasaranRecord,
} from '../types';
import { formatTanggalIndonesia } from '../utils';
import { maskNik } from '../validators/auth';

function safeSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'anak';
}

function drawTableRow(
  doc: jsPDF,
  x: number,
  y: number,
  colWidths: number[],
  cells: string[],
  options?: { bold?: boolean; fillRgb?: [number, number, number]; fontSize?: number; rowHeight?: number }
): number {
  const rowH = options?.rowHeight ?? 7;
  const totalW = colWidths.reduce((a, b) => a + b, 0);

  if (options?.fillRgb) {
    doc.setFillColor(...options.fillRgb);
    doc.rect(x, y, totalW, rowH, 'F');
  }
  doc.setDrawColor(226, 232, 240);
  doc.rect(x, y, totalW, rowH, 'S');

  doc.setFont('helvetica', options?.bold ? 'bold' : 'normal');
  doc.setFontSize(options?.fontSize ?? 9);
  doc.setTextColor(15, 23, 42);

  let curX = x;
  for (let i = 0; i < colWidths.length; i += 1) {
    const w = colWidths[i];
    if (i > 0) {
      doc.line(curX, y, curX, y + rowH);
    }
    const raw = cells[i] ?? '';
    const clipped = doc.splitTextToSize(raw, w - 3)[0] ?? '';
    doc.text(clipped, curX + 1.5, y + rowH - 2.2);
    curX += w;
  }
  return y + rowH;
}

export function generateLaporanSkdnPdf(
  report: LaporanSkdnResponse,
  settings: PosyanduSettings,
  petugasNama: string
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const marginX = 14;
  const pageW = 210;
  const contentW = pageW - marginX * 2;
  let y = 14;

  // Header
  doc.setFillColor(253, 242, 248);
  doc.setDrawColor(244, 114, 182);
  doc.roundedRect(marginX, y, contentW, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(157, 23, 77);
  doc.text(`LAPORAN BULANAN POSYANDU (SKDN) · ${settings.nama_posyandu}`, marginX + 4, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Desa ${settings.desa || '-'}, Kec. ${settings.kecamatan || '-'} · ${settings.puskesmas_pembina || '-'}`,
    marginX + 4,
    y + 14.5
  );
  doc.setFont('helvetica', 'bold');
  doc.text(`Periode Laporan: ${report.labelBulan}`, marginX + 4, y + 20);
  y += 30;

  // Bagian 1: Ringkasan SKDN
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Rekapitulasi Capaian SKDN Balita (0–59 Bulan)', marginX, y);
  y += 4;

  const skdnWidths = [88, 30, 64];
  y = drawTableRow(doc, marginX, y, skdnWidths, ['Indikator', 'Jumlah / Nilai', 'Persentase / Keterangan'], {
    bold: true,
    fillRgb: [252, 231, 243],
  });

  const c = report.counts;
  const skdnRows: Array<[string, string, string]> = [
    ['S (Jumlah Seluruh Balita Terdaftar Aktif)', String(c.S), 'Sasaran usia 0–59 bulan'],
    ['K (Memiliki KMS / Buku KIA)', String(c.K), `${c.persenKS}% (K/S)`],
    ['D (Datang & Ditimbang Bulan Ini)', String(c.D), `${c.persenDS}% cakupan D/S`],
    ['N (Naik Berat Badan Sesuai KBM)', String(c.N), `${c.persenND}% pencapaian N/D`],
    ['Status T (Tidak Naik Berat Badan)', String(c.statusT), `Status O: ${c.statusO} · Baru (B): ${c.statusB}`],
    ['Risiko BGM (BB/U < -3 SD) & 2T', `BGM: ${c.bgmCount} · 2T: ${c.duaTCount}`, `Stunting: ${c.stuntingCount} · Gizi Kurang: ${c.giziKurangCount}`],
  ];
  for (const r of skdnRows) {
    y = drawTableRow(doc, marginX, y, skdnWidths, r);
  }
  y += 6;

  // Bagian 2: Layanan Ibu, Lansia, & Vitamin
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Rekapitulasi Layanan Ibu, Lansia, Vitamin & Rujukan', marginX, y);
  y += 4;

  const ibuWidths = [60, 30, 62, 30];
  y = drawTableRow(doc, marginX, y, ibuWidths, ['Layanan / Sasaran', 'Jumlah', 'Layanan / Tindak Lanjut', 'Jumlah'], {
    bold: true,
    fillRgb: [252, 231, 243],
  });
  y = drawTableRow(doc, marginX, y, ibuWidths, [
    'Ibu Hamil Hadir',
    String(c.ibuHamilHadir),
    'Vitamin A / Fe / Obat Cacing',
    String(c.vitaminCount),
  ]);
  y = drawTableRow(doc, marginX, y, ibuWidths, [
    'Ibu Nifas Hadir',
    String(c.ibuNifasHadir),
    'Pemeriksaan Ibu (Meja 5)',
    String(c.pemeriksaanIbuCount),
  ]);
  y = drawTableRow(doc, marginX, y, ibuWidths, [
    'Lansia Hadir',
    String(c.lansiaHadir),
    'Rujukan Dicatat',
    String(c.rujukanCount),
  ]);
  y += 6;

  // Bagian 3: Cakupan Imunisasi
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('3. Cakupan Imunisasi Balita', marginX, y);
  y += 4;

  const imWidths = [28, 86, 34, 34];
  y = drawTableRow(doc, marginX, y, imWidths, ['Kode', 'Jenis Imunisasi', 'Bulan Ini', 'Kumulatif'], {
    bold: true,
    fillRgb: [252, 231, 243],
  });

  for (const im of report.imunisasiStats) {
    if (y > 245) {
      doc.addPage();
      y = 18;
      y = drawTableRow(doc, marginX, y, imWidths, ['Kode', 'Jenis Imunisasi', 'Bulan Ini', 'Kumulatif'], {
        bold: true,
        fillRgb: [252, 231, 243],
      });
    }
    y = drawTableRow(doc, marginX, y, imWidths, [
      im.kode,
      im.nama,
      String(im.jumlahBulanIni),
      String(im.jumlahKumulatif),
    ]);
  }

  // Blok Tanda Tangan Bidan Desa
  if (y > 235) {
    doc.addPage();
    y = 20;
  } else {
    y += 12;
  }

  const tanggalCetak = formatTanggalIndonesia(new Date(), 'd MMMM yyyy');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${settings.desa || 'Desa'}, ${tanggalCetak}`, pageW - marginX - 58, y);
  y += 6;
  doc.text('Mengetahui,', marginX + 4, y);
  doc.text('Petugas Pencatat,', pageW - marginX - 58, y);
  y += 4.5;
  doc.text('Bidan Desa Pembina', marginX + 4, y);
  doc.text('Kader / Pengelola SIPOSYANDU', pageW - marginX - 58, y);
  y += 20;
  doc.setFont('helvetica', 'bold');
  doc.text(`( ${report.bidanNama || 'Bidan Desa'} )`, marginX + 4, y);
  doc.text(`( ${petugasNama} )`, pageW - marginX - 58, y);

  // Halaman Lampiran: Daftar Balita Ditimbang Bulan Ini (jika ada)
  if (report.drilldown.D.length > 0) {
    doc.addPage();
    y = 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Lampiran: Daftar Balita Ditimbang (D) · ${report.labelBulan}`, marginX, y);
    y += 6;

    const dWidths = [46, 14, 18, 16, 16, 14, 58];
    y = drawTableRow(
      doc,
      marginX,
      y,
      dWidths,
      ['Nama Anak', 'JK', 'Umur', 'BB (kg)', 'TB (cm)', 'N/T', 'Status Gizi WHO'],
      { bold: true, fillRgb: [252, 231, 243], fontSize: 8.5 }
    );

    for (const row of report.drilldown.D) {
      if (y > 275) {
        doc.addPage();
        y = 16;
        y = drawTableRow(
          doc,
          marginX,
          y,
          dWidths,
          ['Nama Anak', 'JK', 'Umur', 'BB (kg)', 'TB (cm)', 'N/T', 'Status Gizi WHO'],
          { bold: true, fillRgb: [252, 231, 243], fontSize: 8.5 }
        );
      }
      const statusSummary = [
        row.status_bbu ? `BB/U: ${row.status_bbu}` : null,
        row.flag_bgm ? 'BGM' : null,
        row.flag_2t ? '2T' : null,
      ]
        .filter(Boolean)
        .join(' · ') || '-';
      y = drawTableRow(
        doc,
        marginX,
        y,
        dWidths,
        [
          row.nama,
          row.jenis_kelamin,
          `${row.umur_bulan} bln`,
          row.bb_kg !== null ? String(row.bb_kg) : '-',
          row.tb_cm !== null ? String(row.tb_cm) : '-',
          row.status_nt ?? '-',
          statusSummary,
        ],
        { fontSize: 8.5 }
      );
    }
  }

  doc.save(`Laporan_SKDN_${report.bulan}.pdf`);
}

export async function generateKartuAnakPdf(params: {
  child: Pick<SasaranRecord, 'id' | 'nama' | 'jenis_kelamin' | 'tgl_lahir' | 'nik' | 'rt' | 'rw'> & {
    balita_detail?: { nama_ibu?: string | null } | null;
    parent_account?: { no_hp?: string | null } | null;
  };
  settings: PosyanduSettings;
  pinAwal?: string | null;
  parentPhone?: string | null;
}): Promise<void> {
  const { child, settings, pinAwal, parentPhone } = params;
  const kmsUrl = `${window.location.origin}/kms/${child.id}`;
  const qrDataUrl = await QRCode.toDataURL(kmsUrl, {
    width: 240,
    margin: 1,
    color: { dark: '#1e293b', light: '#ffffff' },
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const cardX = 25;
  const cardY = 24;
  const cardW = 160;
  const cardH = 98;

  // Garis potong kartu
  doc.setDrawColor(148, 163, 184);
  doc.setLineDashPattern([2, 2], 0);
  doc.rect(cardX - 3, cardY - 3, cardW + 6, cardH + 6);
  doc.setLineDashPattern([], 0);

  // Bingkai kartu utama
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(244, 114, 182);
  doc.roundedRect(cardX, cardY, cardW, cardH, 3, 3, 'FD');

  // Header pink kartu
  doc.setFillColor(236, 72, 153);
  doc.roundedRect(cardX, cardY, cardW, 20, 3, 3, 'F');
  doc.rect(cardX, cardY + 14, cardW, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('KARTU ANAK DIGITAL POSYANDU', cardX + 6, cardY + 8.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `${settings.nama_posyandu} · Desa ${settings.desa || '-'}, Kec. ${settings.kecamatan || '-'}`,
    cardX + 6,
    cardY + 15
  );

  // QR Code di kanan
  const qrSize = 38;
  const qrX = cardX + cardW - qrSize - 8;
  const qrY = cardY + 26;
  doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan untuk KMS Digital', qrX + qrSize / 2, qrY + qrSize + 4, { align: 'center' });

  // Identitas Anak di kiri
  const infoX = cardX + 6;
  let infoY = cardY + 29;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(child.nama, infoX, infoY);
  infoY += 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const jk = child.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan';
  doc.text(`Jenis Kelamin : ${jk}`, infoX, infoY);
  infoY += 5.5;
  doc.text(
    `Tanggal Lahir : ${formatTanggalIndonesia(child.tgl_lahir, 'd MMMM yyyy')}`,
    infoX,
    infoY
  );
  infoY += 5.5;
  doc.text(`NIK Anak      : ${maskNik(child.nik)}`, infoX, infoY);
  infoY += 5.5;
  doc.text(
    `Nama Ibu      : ${child.balita_detail?.nama_ibu || '-'}`,
    infoX,
    infoY
  );
  infoY += 5.5;
  doc.text(`Wilayah       : RT ${child.rt || '-'} / RW ${child.rw || '-'}`, infoX, infoY);

  // Footer info akses orang tua
  const footerY = cardY + cardH - 21;
  doc.setFillColor(253, 242, 248);
  doc.roundedRect(cardX + 6, footerY, cardW - 12, 15, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(157, 23, 77);
  const hpDisplay = parentPhone || child.parent_account?.no_hp || 'No. HP Terdaftar';
  if (pinAwal) {
    doc.text(
      `Akses Portal Orang Tua · Login HP: ${hpDisplay} · PIN Awal: ${pinAwal}`,
      cardX + 9,
      footerY + 6
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Segera ganti PIN setelah masuk pertama kali. Jaga kerahasiaan PIN Anda.',
      cardX + 9,
      footerY + 11.5
    );
  } else {
    doc.text(`Akses Portal Orang Tua · Login HP: ${hpDisplay}`, cardX + 9, footerY + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Masuk menggunakan Nomor HP & PIN pribadi Anda untuk melihat KMS dan jadwal Posyandu.',
      cardX + 9,
      footerY + 11.5
    );
  }

  doc.save(`Kartu_Anak_${safeSlug(child.nama)}.pdf`);
}

export function generateKmsPdf(params: {
  data: KmsDetailResponse;
  settings: PosyanduSettings;
}): void {
  const { data, settings } = params;
  const { child, history } = data;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const marginX = 14;
  const contentW = 210 - marginX * 2;
  let y = 14;

  // Header
  doc.setFillColor(253, 242, 248);
  doc.setDrawColor(244, 114, 182);
  doc.roundedRect(marginX, y, contentW, 22, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(157, 23, 77);
  doc.text(`KARTU MENUJU SEHAT (KMS) DIGITAL · ${settings.nama_posyandu}`, marginX + 4, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Desa ${settings.desa || '-'}, Kec. ${settings.kecamatan || '-'} · ${settings.puskesmas_pembina || '-'}`,
    marginX + 4,
    y + 14.5
  );
  doc.text(`Dicetak pada: ${formatTanggalIndonesia(new Date(), 'd MMMM yyyy')}`, marginX + 4, y + 19.5);
  y += 28;

  // Identitas Balita
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Identitas Balita: ${child.nama}`, marginX, y);
  y += 4;

  const idWidths = [42, 49, 42, 49];
  y = drawTableRow(doc, marginX, y, idWidths, [
    'Jenis Kelamin',
    child.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan',
    'Tanggal Lahir',
    formatTanggalIndonesia(child.tgl_lahir, 'd MMMM yyyy'),
  ]);
  y = drawTableRow(doc, marginX, y, idWidths, [
    'Umur Saat Ini',
    formatUmurLengkap(child.tgl_lahir),
    'NIK (Dimasking)',
    maskNik(child.nik),
  ]);
  y = drawTableRow(doc, marginX, y, idWidths, [
    'Nama Ibu',
    child.balita_detail?.nama_ibu || '-',
    'RT / RW',
    `RT ${child.rt || '-'} / RW ${child.rw || '-'}`,
  ]);
  y = drawTableRow(doc, marginX, y, idWidths, [
    'BB / PB Lahir',
    `${child.balita_detail?.bb_lahir_kg ?? '-'} kg / ${child.balita_detail?.pb_lahir_cm ?? '-'} cm`,
    'Kepemilikan KMS',
    child.balita_detail?.punya_kms ? 'Memiliki KMS' : 'Belum punya KMS',
  ]);
  y += 7;

  // Status Terakhir
  const latest = history.length > 0 ? history[history.length - 1] : null;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Ringkasan Pengukuran & Status Gizi Terakhir', marginX, y);
  y += 4;

  if (!latest) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('Belum ada riwayat penimbangan pada anak ini.', marginX, y + 4);
    y += 10;
  } else {
    const sumWidths = [45, 45, 46, 46];
    y = drawTableRow(doc, marginX, y, sumWidths, ['Status N/T', 'BB / Umur (Z)', 'TB / Umur (Z)', 'BB / TB (Z)'], {
      bold: true,
      fillRgb: [252, 231, 243],
    });
    y = drawTableRow(doc, marginX, y, sumWidths, [
      `${latest.status_nt ?? '-'} (${latest.kenaikan_bb_gram !== null ? `${latest.kenaikan_bb_gram >= 0 ? '+' : ''}${latest.kenaikan_bb_gram} g` : '-'})`,
      latest.status_bbu ? `${latest.status_bbu} (${latest.z_bbu})` : '-',
      latest.status_tbu ? `${latest.status_tbu} (${latest.z_tbu})` : '-',
      latest.status_bbtb ? `${latest.status_bbtb} (${latest.z_bbtb})` : '-',
    ]);
    y += 7;
  }

  // Tabel Riwayat Penimbangan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Riwayat Penimbangan Lengkap (${history.length} Catatan)`, marginX, y);
  y += 4;

  const hWidths = [24, 15, 16, 16, 22, 14, 25, 25, 25];
  y = drawTableRow(
    doc,
    marginX,
    y,
    hWidths,
    ['Tanggal', 'Umur', 'BB (kg)', 'TB (cm)', 'Naik / KBM', 'N/T', 'BB/U', 'TB/U', 'BB/TB'],
    { bold: true, fillRgb: [252, 231, 243], fontSize: 8 }
  );

  for (const row of [...history].reverse()) {
    if (y > 272) {
      doc.addPage();
      y = 16;
      y = drawTableRow(
        doc,
        marginX,
        y,
        hWidths,
        ['Tanggal', 'Umur', 'BB (kg)', 'TB (cm)', 'Naik / KBM', 'N/T', 'BB/U', 'TB/U', 'BB/TB'],
        { bold: true, fillRgb: [252, 231, 243], fontSize: 8 }
      );
    }
    const naikText =
      row.kenaikan_bb_gram !== null
        ? `${row.kenaikan_bb_gram >= 0 ? '+' : ''}${row.kenaikan_bb_gram}/${row.kbm_gram ?? 200}g`
        : '-';
    y = drawTableRow(
      doc,
      marginX,
      y,
      hWidths,
      [
        formatTanggalIndonesia(row.tanggal, 'dd/MM/yyyy'),
        `${row.umur_bulan} bln`,
        row.bb_kg !== null ? String(row.bb_kg) : '-',
        row.tb_cm !== null ? String(row.tb_cm) : '-',
        naikText,
        row.status_nt ?? '-',
        row.status_bbu ?? '-',
        row.status_tbu ?? '-',
        row.status_bbtb ?? '-',
      ],
      { fontSize: 8 }
    );
  }

  doc.save(`KMS_${safeSlug(child.nama)}.pdf`);
}
