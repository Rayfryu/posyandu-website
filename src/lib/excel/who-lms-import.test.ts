import { describe, expect, it } from 'vitest';
import { guessContextFromFilename, parseWhoLmsGrid } from './who-lms-import';

describe('WHO LMS Excel/CSV Parser', () => {
  it('memparsing format CSV standar SIPOSYANDU', () => {
    const grid = [
      ['indikator', 'jenis_kelamin', 'acuan', 'nilai_acuan', 'L', 'M', 'S'],
      ['bbu', 'L', 'umur_bulan', '0', '0.3487', '3.3464', '0.14602'],
      ['bbtb', 'P', 'tinggi_cm', '65.0', '-0.3521', '7.1234', '0.085'],
    ];

    const res = parseWhoLmsGrid(grid);
    expect(res.needsContextSelection).toBe(false);
    expect(res.errors).toHaveLength(0);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toEqual({
      indikator: 'bbu',
      jenis_kelamin: 'L',
      acuan: 'umur_bulan',
      nilai_acuan: 0,
      L: 0.3487,
      M: 3.3464,
      S: 0.14602,
    });
  });

  it('memparsing file Excel resmi WHO dengan kolom Month/Length/L/M/S serta mendeteksi dari nama file', () => {
    const guessed = guessContextFromFilename('wfl-girls-zscore-expanded-tables.xlsx');
    expect(guessed).toEqual({ indikator: 'bbtb', jenis_kelamin: 'P' });

    const grid = [
      ['Length', 'L', 'M', 'S', 'SD3neg', 'SD0'],
      ['45.0', '-0.3521', '2.4607', '0.09085', '1.9', '2.5'],
      ['45.5', '-0.3521', '2.5457', '0.09033', '2.0', '2.5'],
    ];

    const res = parseWhoLmsGrid(
      grid,
      { indikator: 'bbtb', jenis_kelamin: 'P' },
      'wfl-girls-zscore-expanded-tables.xlsx'
    );
    expect(res.needsContextSelection).toBe(true);
    expect(res.errors).toHaveLength(0);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].acuan).toBe('tinggi_cm');
    expect(res.rows[0].nilai_acuan).toBe(45);
    expect(res.rows[0].indikator).toBe('bbtb');
    expect(res.rows[0].jenis_kelamin).toBe('P');
  });

  it('mengonversi tabel WHO harian (Day) menjadi titik umur_bulan 0..60', () => {
    const grid = [
      ['Day', 'L', 'M', 'S'],
      ['0', '0.3487', '3.3464', '0.14602'],
      ['30', '0.2297', '4.4709', '0.13395'],
      ['61', '0.1970', '5.5675', '0.12385'],
    ];

    const res = parseWhoLmsGrid(grid, { indikator: 'bbu', jenis_kelamin: 'L' });
    expect(res.errors).toHaveLength(0);
    expect(res.rows.map((r) => r.nilai_acuan)).toEqual([0, 1, 2]);
  });

  it('mendukung judul bertingkat, deduplikasi nilai_acuan kembar, dan nama file lengkap WHO', () => {
    expect(guessContextFromFilename('weight-for-age-boys.xlsx')).toEqual({
      indikator: 'bbu',
      jenis_kelamin: 'L',
    });

    const grid = [
      ['WHO Child Growth Standards'],
      ['Weight-for-age BOYS'],
      ['', 'Month', 'L', 'M', 'S'],
      ['', '0', '0.3487', '3.3464', '0.14602'],
      ['', '0', '0.3487', '3.3464', '0.14602'],
      ['', '1', '0.2297', '4.4709', '0.13395'],
    ];

    const res = parseWhoLmsGrid(grid, undefined, 'weight-for-age-boys.xlsx');
    expect(res.errors).toHaveLength(0);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].indikator).toBe('bbu');
    expect(res.rows[0].jenis_kelamin).toBe('L');
  });

  it('mendukung tabel mingguan WHO (Week 0..13)', () => {
    const grid = [
      ['Week', 'L', 'M', 'S'],
      ['0', '0.3487', '3.3464', '0.14602'],
      ['4', '0.2297', '4.4709', '0.13395'],
      ['9', '0.1970', '5.5675', '0.12385'],
    ];

    const res = parseWhoLmsGrid(grid, { indikator: 'bbu', jenis_kelamin: 'L' }, 'wfa_boys_0-to-13-weeks_zscores.xlsx');
    expect(res.errors).toHaveLength(0);
    expect(res.rows.map((r) => r.nilai_acuan)).toEqual([0, 1, 2]);
  });
});
