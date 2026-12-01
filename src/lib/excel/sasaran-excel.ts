import ExcelJS from 'exceljs';
import {
  KATEGORI_SASARAN_VALUES,
  sasaranImportItemSchema,
  type SasaranImportItem,
} from '../validators/sasaran';

export interface ParsedSasaranPreviewRow {
  rowNumber: number;
  rawNik: string;
  rawNama: string;
  rawKategori: string;
  valid: boolean;
  errorMessage: string | null;
  data: SasaranImportItem | null;
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object' && 'text' in val && typeof val.text === 'string') {
    return val.text.trim();
  }
  if (typeof val === 'object' && 'result' in val && val.result !== undefined) {
    return String(val.result).trim();
  }
  return String(val).trim();
}

function parseDateCell(val: ExcelJS.CellValue): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const year = val.getFullYear();
    const month = String(val.getMonth() + 1).padStart(2, '0');
    const day = String(val.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const str = cellToString(val);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  // Format DD/MM/YYYY atau DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return str;
}

function parseOptionalNumber(val: ExcelJS.CellValue): number | null {
  const str = cellToString(val).replace(',', '.');
  if (!str) return null;
  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

function parseBooleanCell(val: ExcelJS.CellValue, defaultVal = true): boolean {
  const str = cellToString(val).toLowerCase();
  if (!str) return defaultVal;
  if (['ya', 'y', 'true', '1', 'punya'].includes(str)) return true;
  if (['tidak', 't', 'false', '0', 'belum'].includes(str)) return false;
  return defaultVal;
}

export async function downloadSasaranTemplate(): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data_Sasaran');

  const headers = [
    'kategori',
    'nik',
    'nama',
    'jenis_kelamin',
    'tgl_lahir',
    'alamat',
    'rt',
    'rw',
    'no_hp',
    'nama_ibu',
    'nama_ayah',
    'no_kk',
    'anak_ke',
    'bb_lahir_kg',
    'pb_lahir_cm',
    'punya_kms',
  ];

  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFEC4899' },
  };

  // Contoh baris balita dan ibu hamil
  sheet.addRow([
    'balita',
    '3201010506240011',
    'Rafa Alfarizi',
    'L',
    '2024-06-05',
    'Jl. Mawar No. 7',
    '01',
    '02',
    '081234560011',
    'Ibu Maya',
    'Bapak Andi',
    '3201010101190011',
    1,
    3.2,
    49.5,
    'ya',
  ]);
  sheet.addRow([
    'ibu_hamil',
    '3201015004970022',
    'Ny. Lestari Indah',
    'P',
    '1997-04-10',
    'Jl. Melati No. 14',
    '02',
    '01',
    '081345670022',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ]);

  sheet.columns.forEach((col) => {
    col.width = 20;
  });

  const guide = workbook.addWorksheet('Petunjuk_Pengisian');
  guide.addRow(['Kolom', 'Keterangan / Nilai yang Diizinkan']);
  guide.addRow(['kategori', `Salah satu dari: ${KATEGORI_SASARAN_VALUES.join(', ')}`]);
  guide.addRow(['nik', 'Wajib tepat 16 digit angka (simpan sebagai teks agar angka 0 tidak hilang)']);
  guide.addRow(['jenis_kelamin', 'L (Laki-laki) atau P (Perempuan). Ibu hamil/nifas wajib P']);
  guide.addRow(['tgl_lahir', 'Format YYYY-MM-DD (contoh: 2024-06-05)']);
  guide.addRow(['nama_ibu', 'Wajib diisi jika kategori = balita']);
  guide.addRow(['punya_kms', 'Isi "ya" atau "tidak" (khusus balita)']);
  guide.getColumn(1).width = 20;
  guide.getColumn(2).width = 68;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Template_Import_Sasaran_SIPOSYANDU.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function parseSasaranExcel(file: File): Promise<ParsedSasaranPreviewRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheet = workbook.getWorksheet('Data_Sasaran') || workbook.worksheets[0];
  if (!sheet) {
    throw new Error('File Excel tidak memiliki lembar kerja yang dapat dibaca.');
  }

  const headerMap = new Map<string, number>();
  const firstRow = sheet.getRow(1);
  firstRow.eachCell((cell, colNumber) => {
    const key = cellToString(cell.value).toLowerCase().replace(/\s+/g, '_');
    if (key) headerMap.set(key, colNumber);
  });

  if (!headerMap.has('nik') || !headerMap.has('nama') || !headerMap.has('kategori')) {
    throw new Error(
      'Header wajib (kategori, nik, nama) tidak ditemukan. Gunakan template Excel resmi SIPOSYANDU.'
    );
  }

  const getVal = (row: ExcelJS.Row, colName: string): ExcelJS.CellValue => {
    const idx = headerMap.get(colName);
    if (!idx) return null;
    return row.getCell(idx).value;
  };

  const results: ParsedSasaranPreviewRow[] = [];
  const seenNiks = new Set<string>();

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const rawKategori = cellToString(getVal(row, 'kategori')).toLowerCase();
    const rawNik = cellToString(getVal(row, 'nik')).replace(/\s+/g, '');
    const rawNama = cellToString(getVal(row, 'nama'));

    // Lewati baris kosong total
    if (!rawKategori && !rawNik && !rawNama) {
      return;
    }

    const candidate = {
      kategori: rawKategori,
      nik: rawNik,
      nama: rawNama,
      jenis_kelamin: cellToString(getVal(row, 'jenis_kelamin')).toUpperCase(),
      tgl_lahir: parseDateCell(getVal(row, 'tgl_lahir')),
      alamat: cellToString(getVal(row, 'alamat')),
      rt: cellToString(getVal(row, 'rt')).padStart(2, '0').slice(-5),
      rw: cellToString(getVal(row, 'rw')).padStart(2, '0').slice(-5),
      no_hp: cellToString(getVal(row, 'no_hp')),
      nama_ibu: cellToString(getVal(row, 'nama_ibu')),
      nama_ayah: cellToString(getVal(row, 'nama_ayah')),
      no_kk: cellToString(getVal(row, 'no_kk')),
      anak_ke: parseOptionalNumber(getVal(row, 'anak_ke')),
      bb_lahir_kg: parseOptionalNumber(getVal(row, 'bb_lahir_kg')),
      pb_lahir_cm: parseOptionalNumber(getVal(row, 'pb_lahir_cm')),
      punya_kms: parseBooleanCell(getVal(row, 'punya_kms'), true),
    };

    if (seenNiks.has(rawNik) && rawNik.length > 0) {
      results.push({
        rowNumber,
        rawNik,
        rawNama,
        rawKategori,
        valid: false,
        errorMessage: 'NIK duplikat di dalam file Excel',
        data: null,
      });
      return;
    }

    const parsed = sasaranImportItemSchema.safeParse(candidate);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0];
      results.push({
        rowNumber,
        rawNik,
        rawNama,
        rawKategori,
        valid: false,
        errorMessage: firstErr?.message || 'Format data tidak valid',
        data: null,
      });
      return;
    }

    seenNiks.add(parsed.data.nik);
    results.push({
      rowNumber,
      rawNik: parsed.data.nik,
      rawNama: parsed.data.nama,
      rawKategori: parsed.data.kategori,
      valid: true,
      errorMessage: null,
      data: parsed.data,
    });
  });

  return results;
}
