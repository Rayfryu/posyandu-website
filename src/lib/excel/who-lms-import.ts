import ExcelJS from 'exceljs';

export interface ParsedLmsRow {
  indikator: 'bbu' | 'tbu' | 'bbtb';
  jenis_kelamin: 'L' | 'P';
  acuan: 'umur_bulan' | 'tinggi_cm';
  nilai_acuan: number;
  L: number;
  M: number;
  S: number;
}

export interface WhoFallbackContext {
  indikator: 'bbu' | 'tbu' | 'bbtb';
  jenis_kelamin: 'L' | 'P';
}

export interface WhoImportParseResult {
  rows: ParsedLmsRow[];
  errors: string[];
  needsContextSelection: boolean;
  detectedFromFilename?: Partial<WhoFallbackContext>;
}

function normalizeHeaderName(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object' && 'richText' in val && Array.isArray(val.richText)) {
    return val.richText.map((part) => part.text ?? '').join('').trim();
  }
  if (typeof val === 'object' && 'text' in val && typeof val.text === 'string') {
    return val.text.trim();
  }
  if (typeof val === 'object' && 'result' in val && val.result !== undefined) {
    return String(val.result).trim();
  }
  return String(val).trim();
}

function parseLocaleNumber(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}

export function guessContextFromFilename(filename: string): Partial<WhoFallbackContext> {
  const lower = filename.toLowerCase();
  const guessed: Partial<WhoFallbackContext> = {};

  if (
    lower.includes('boys') ||
    lower.includes('boy') ||
    lower.includes('laki') ||
    lower.includes('_l_') ||
    lower.includes('-l-')
  ) {
    guessed.jenis_kelamin = 'L';
  } else if (
    lower.includes('girls') ||
    lower.includes('girl') ||
    lower.includes('perempuan') ||
    lower.includes('_p_') ||
    lower.includes('-p-')
  ) {
    guessed.jenis_kelamin = 'P';
  }

  if (
    lower.includes('wfl') ||
    lower.includes('wfh') ||
    lower.includes('weight-for-length') ||
    lower.includes('weight_for_length') ||
    lower.includes('weight-for-height') ||
    lower.includes('weight_for_height') ||
    lower.includes('bbtb') ||
    lower.includes('bb_tb')
  ) {
    guessed.indikator = 'bbtb';
  } else if (
    lower.includes('lhfa') ||
    lower.includes('lfa') ||
    lower.includes('hfa') ||
    lower.includes('length-for-age') ||
    lower.includes('length_for_age') ||
    lower.includes('height-for-age') ||
    lower.includes('height_for_age') ||
    lower.includes('tbu') ||
    lower.includes('pbu')
  ) {
    guessed.indikator = 'tbu';
  } else if (
    lower.includes('wfa') ||
    lower.includes('weight-for-age') ||
    lower.includes('weight_for_age') ||
    lower.includes('bbu') ||
    lower.includes('bb_u')
  ) {
    guessed.indikator = 'bbu';
  }

  return guessed;
}

function deduplicateParsedRows(rows: ParsedLmsRow[]): ParsedLmsRow[] {
  const map = new Map<string, ParsedLmsRow>();
  for (const r of rows) {
    const roundedAcuan = Math.round(r.nilai_acuan * 100) / 100;
    const key = `${r.indikator}|${r.jenis_kelamin}|${r.acuan}|${roundedAcuan.toFixed(2)}`;
    map.set(key, { ...r, nilai_acuan: roundedAcuan });
  }
  return Array.from(map.values());
}

export function parseWhoLmsGrid(
  grid: string[][],
  fallbackContext?: WhoFallbackContext,
  filename = ''
): WhoImportParseResult {
  const nonEmptyRows = grid.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmptyRows.length < 2) {
    return {
      rows: [],
      errors: ['File kosong atau tidak memiliki baris data.'],
      needsContextSelection: false,
    };
  }

  // Cari baris header yang mengandung kolom L, M, dan S
  let headerRowIdx = 0;
  for (let r = 0; r < Math.min(nonEmptyRows.length, 25); r++) {
    const headers = nonEmptyRows[r].map(normalizeHeaderName);
    if (headers.includes('l') && headers.includes('m') && headers.includes('s')) {
      headerRowIdx = r;
      break;
    }
  }

  const header = nonEmptyRows[headerRowIdx].map(normalizeHeaderName);
  const idxOf = (...candidates: string[]) => {
    for (const c of candidates) {
      const idx = header.indexOf(c);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const iL = idxOf('l');
  const iM = idxOf('m');
  const iS = idxOf('s');

  const iIndikator = idxOf('indikator');
  const iJk = idxOf('jenis_kelamin', 'sex', 'gender');
  const iAcuan = idxOf('acuan');
  const iNilai = idxOf('nilai_acuan');

  // Mode 1: Template standar SIPOSYANDU (indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S)
  if (
    iIndikator !== -1 &&
    iJk !== -1 &&
    iAcuan !== -1 &&
    iNilai !== -1 &&
    iL !== -1 &&
    iM !== -1 &&
    iS !== -1
  ) {
    const rows: ParsedLmsRow[] = [];
    const errors: string[] = [];

    for (let i = headerRowIdx + 1; i < nonEmptyRows.length; i++) {
      const cols = nonEmptyRows[i];
      const indikator = cols[iIndikator]?.trim().toLowerCase() as ParsedLmsRow['indikator'];
      const jenis_kelamin = cols[iJk]?.trim().toUpperCase() as ParsedLmsRow['jenis_kelamin'];
      const acuan = cols[iAcuan]?.trim().toLowerCase() as ParsedLmsRow['acuan'];
      const nilai_acuan = parseLocaleNumber(cols[iNilai] ?? '');
      const L = parseLocaleNumber(cols[iL] ?? '');
      const M = parseLocaleNumber(cols[iM] ?? '');
      const S = parseLocaleNumber(cols[iS] ?? '');

      if (!['bbu', 'tbu', 'bbtb'].includes(indikator)) {
        errors.push(`Baris ${i + 1}: indikator "${cols[iIndikator]}" harus bbu, tbu, atau bbtb.`);
        continue;
      }
      if (!['L', 'P'].includes(jenis_kelamin)) {
        errors.push(`Baris ${i + 1}: jenis_kelamin "${cols[iJk]}" harus L atau P.`);
        continue;
      }
      if (!['umur_bulan', 'tinggi_cm'].includes(acuan)) {
        errors.push(`Baris ${i + 1}: acuan "${cols[iAcuan]}" harus umur_bulan atau tinggi_cm.`);
        continue;
      }
      if (![nilai_acuan, L, M, S].every((n) => Number.isFinite(n)) || M <= 0 || S <= 0) {
        errors.push(`Baris ${i + 1}: angka nilai_acuan/L/M/S tidak valid.`);
        continue;
      }

      rows.push({ indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S });
    }

    return { rows: deduplicateParsedRows(rows), errors, needsContextSelection: false };
  }

  // Mode 2: Format Excel/CSV langsung dari WHO (Month / Day / Week / Length / Height, L, M, S)
  const iMonth = idxOf('month', 'months', 'age_months', 'age_in_months', 'age_month', 'umur_bulan', 'bulan');
  const iDay = idxOf('day', 'days', 'age_days', 'age_day');
  const iWeek = idxOf('week', 'weeks', 'age_weeks', 'age_week');
  const iLengthHeight = idxOf(
    'length',
    'height',
    'length_cm',
    'height_cm',
    'tinggi_cm',
    'tinggi',
    'panjang'
  );

  if (
    iL === -1 ||
    iM === -1 ||
    iS === -1 ||
    (iMonth === -1 && iDay === -1 && iWeek === -1 && iLengthHeight === -1)
  ) {
    return {
      rows: [],
      errors: [
        'Header file tidak dikenali. Gunakan template CSV SIPOSYANDU (indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S) atau file Excel resmi WHO yang memuat kolom Month/Day/Length/Height serta L, M, S.',
      ],
      needsContextSelection: false,
    };
  }

  const detectedFromFilename = guessContextFromFilename(filename);
  const ctx: WhoFallbackContext = fallbackContext ?? {
    indikator:
      detectedFromFilename.indikator ??
      (iLengthHeight !== -1 ? 'bbtb' : 'bbu'),
    jenis_kelamin: detectedFromFilename.jenis_kelamin ?? 'L',
  };

  const acuan: ParsedLmsRow['acuan'] = iLengthHeight !== -1 ? 'tinggi_cm' : 'umur_bulan';
  const errors: string[] = [];

  if (iMonth !== -1 || iLengthHeight !== -1) {
    const valIdx = iLengthHeight !== -1 ? iLengthHeight : iMonth;
    const rows: ParsedLmsRow[] = [];

    for (let i = headerRowIdx + 1; i < nonEmptyRows.length; i++) {
      const cols = nonEmptyRows[i];
      const nilai_acuan = parseLocaleNumber(cols[valIdx] ?? '');
      const L = parseLocaleNumber(cols[iL] ?? '');
      const M = parseLocaleNumber(cols[iM] ?? '');
      const S = parseLocaleNumber(cols[iS] ?? '');

      if (![nilai_acuan, L, M, S].every((n) => Number.isFinite(n)) || M <= 0 || S <= 0) {
        errors.push(`Baris ${i + 1}: nilai acuan atau L/M/S tidak valid.`);
        continue;
      }

      if (acuan === 'umur_bulan' && (nilai_acuan < 0 || nilai_acuan > 60)) {
        continue;
      }

      rows.push({
        indikator: ctx.indikator,
        jenis_kelamin: ctx.jenis_kelamin,
        acuan,
        nilai_acuan,
        L,
        M,
        S,
      });
    }

    return {
      rows: deduplicateParsedRows(rows),
      errors,
      needsContextSelection: true,
      detectedFromFilename,
    };
  }

  // Tabel WHO mingguan (Week 0..13) atau harian (Day 0..1856): ambil titik terdekat untuk setiap bulan 0..60
  const isWeekly = iDay === -1 && iWeek !== -1;
  const ageColIdx = isWeekly ? iWeek : iDay;
  const dayPoints: Array<{ day: number; L: number; M: number; S: number }> = [];
  for (let i = headerRowIdx + 1; i < nonEmptyRows.length; i++) {
    const cols = nonEmptyRows[i];
    const rawAge = parseLocaleNumber(cols[ageColIdx] ?? '');
    const L = parseLocaleNumber(cols[iL] ?? '');
    const M = parseLocaleNumber(cols[iM] ?? '');
    const S = parseLocaleNumber(cols[iS] ?? '');
    if (![rawAge, L, M, S].every((n) => Number.isFinite(n)) || M <= 0 || S <= 0) {
      continue;
    }
    dayPoints.push({ day: isWeekly ? rawAge * 7 : rawAge, L, M, S });
  }

  const rows: ParsedLmsRow[] = [];
  if (dayPoints.length > 0) {
    const maxAllowedDiff = isWeekly ? 4 : 2;
    for (let m = 0; m <= 60; m++) {
      const targetDay = m * 30.4375;
      let closest = dayPoints[0];
      let minDiff = Math.abs(closest.day - targetDay);
      for (const p of dayPoints) {
        const diff = Math.abs(p.day - targetDay);
        if (diff < minDiff) {
          minDiff = diff;
          closest = p;
        }
      }
      if (minDiff <= maxAllowedDiff) {
        rows.push({
          indikator: ctx.indikator,
          jenis_kelamin: ctx.jenis_kelamin,
          acuan: 'umur_bulan',
          nilai_acuan: m,
          L: closest.L,
          M: closest.M,
          S: closest.S,
        });
      }
    }
  }

  if (rows.length === 0) {
    errors.push('Tidak ditemukan baris data Day/Week yang valid.');
  }

  return {
    rows: deduplicateParsedRows(rows),
    errors,
    needsContextSelection: true,
    detectedFromFilename,
  };
}

function parseCsvTextToGrid(text: string): string[][] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  // Pilih pemisah yang paling masuk akal dari baris header
  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  return lines.map((line) => line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, '')));
}

function extractWorksheetGrid(sheet: ExcelJS.Worksheet): string[][] {
  const grid: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const rowValues: string[] = [];
    const valuesLen = Array.isArray(row.values) ? row.values.length - 1 : 0;
    const colCount = Math.max(row.cellCount, valuesLen, sheet.columnCount || 0);
    for (let c = 1; c <= colCount; c++) {
      rowValues.push(cellToString(row.getCell(c).value));
    }
    grid.push(rowValues);
  });
  return grid;
}

function sheetHasLmsHeader(grid: string[][]): boolean {
  const nonEmpty = grid.filter((r) => r.some((c) => c.trim() !== ''));
  for (let r = 0; r < Math.min(nonEmpty.length, 25); r++) {
    const headers = nonEmpty[r].map(normalizeHeaderName);
    if (headers.includes('l') && headers.includes('m') && headers.includes('s')) {
      return true;
    }
  }
  return false;
}

export async function readWhoLmsFileToGrid(file: File): Promise<string[][]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    if (workbook.worksheets.length === 0) return [];

    let fallbackGrid: string[][] = [];
    for (let idx = 0; idx < workbook.worksheets.length; idx++) {
      const sheet = workbook.worksheets[idx];
      const grid = extractWorksheetGrid(sheet);
      if (idx === 0) fallbackGrid = grid;
      if (sheetHasLmsHeader(grid)) {
        return grid;
      }
    }
    return fallbackGrid;
  }

  const text = await file.text();
  return parseCsvTextToGrid(text);
}
