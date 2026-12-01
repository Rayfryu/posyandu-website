import { format, parse, subMonths } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { hitungUmurBulan } from './umur';
import type {
  HasilGiziRecord,
  ImunisasiMasterRecord,
  ImunisasiRiwayatRecord,
  LaporanSkdnResponse,
  PemeriksaanIbuRecord,
  PengukuranRecord,
  SasaranRecord,
  SesiPosyandu,
  SkdnChildRow,
  SkdnImunisasiStat,
  SkdnTrendPoint,
  VitaminRiwayatRecord,
} from '../types';

export interface SkdnVisitInput {
  id: string;
  sesi_id: string;
  sasaran_id: string;
  pengukuran: PengukuranRecord | null;
  hasilGizi: HasilGiziRecord | null;
  pemeriksaanIbu: PemeriksaanIbuRecord | null;
  konselingRujukan?: boolean;
}

export interface ComputeSkdnParams {
  bulan: string; // YYYY-MM
  bidanNama: string;
  sasaranList: SasaranRecord[];
  sesiList: SesiPosyandu[];
  kunjunganList: SkdnVisitInput[];
  imunisasiMaster: ImunisasiMasterRecord[];
  imunisasiRiwayat: ImunisasiRiwayatRecord[];
  vitaminRiwayat: VitaminRiwayatRecord[];
}

export function normalizeBulanParam(raw?: string | null): string {
  if (raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.trim())) {
    return raw.trim();
  }
  return new Date().toISOString().slice(0, 7);
}

export function getEndOfMonthIso(bulan: string): string {
  const [yStr, mStr] = bulan.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${bulan}-${String(lastDay).padStart(2, '0')}`;
}

export function formatBulanLabel(bulan: string): string {
  try {
    const dt = parse(`${bulan}-01`, 'yyyy-MM-dd', new Date());
    return format(dt, 'MMMM yyyy', { locale: idLocale });
  } catch {
    return bulan;
  }
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeSkdnMonthSnapshot(params: {
  bulan: string;
  sasaranList: SasaranRecord[];
  sesiList: SesiPosyandu[];
  kunjunganList: SkdnVisitInput[];
}) {
  const { bulan, sasaranList, sesiList, kunjunganList } = params;
  const endOfMonth = getEndOfMonthIso(bulan);

  const monthSessionIds = new Set(
    sesiList.filter((s) => s.tanggal.slice(0, 7) === bulan).map((s) => s.id)
  );
  const sesiDateMap = new Map(sesiList.map((s) => [s.id, s.tanggal]));

  // Kunjungan bulan ini (ambil kunjungan terbaru jika ada >1 sesi di bulan yang sama)
  const visitBySasaran = new Map<string, SkdnVisitInput & { tanggal: string }>();
  const allMonthVisits: SkdnVisitInput[] = [];

  for (const v of kunjunganList) {
    if (!monthSessionIds.has(v.sesi_id)) continue;
    allMonthVisits.push(v);
    const tgl = sesiDateMap.get(v.sesi_id) ?? endOfMonth;
    const prev = visitBySasaran.get(v.sasaran_id);
    if (!prev || tgl > prev.tanggal || (v.pengukuran?.bb_kg !== null && !prev.pengukuran?.bb_kg)) {
      visitBySasaran.set(v.sasaran_id, { ...v, tanggal: tgl });
    }
  }

  // S: Balita aktif usia 0-59 bulan pada akhir bulan laporan
  const eligibleBalita = sasaranList.filter((s) => {
    if (s.kategori !== 'balita' || !s.status_aktif) return false;
    if (s.tgl_lahir > endOfMonth) return false;
    const umur = hitungUmurBulan(s.tgl_lahir, endOfMonth);
    return umur.bulanPenuh >= 0 && umur.bulanPenuh <= 59;
  });

  const rows: SkdnChildRow[] = eligibleBalita
    .map((s) => {
      const visit = visitBySasaran.get(s.id);
      const refDate = visit?.tanggal ?? endOfMonth;
      const umur = hitungUmurBulan(s.tgl_lahir, refDate);
      const p = visit?.pengukuran ?? null;
      const hg = visit?.hasilGizi ?? null;
      const ditimbang = Boolean(p && p.bb_kg !== null && p.bb_kg !== undefined);

      return {
        sasaran_id: s.id,
        nama: s.nama,
        jenis_kelamin: s.jenis_kelamin,
        tgl_lahir: s.tgl_lahir,
        umur_bulan: umur.bulanPenuh,
        rt: s.rt,
        rw: s.rw,
        nama_ibu: s.balita_detail?.nama_ibu ?? null,
        punya_kms: Boolean(s.balita_detail?.punya_kms),
        hadir: Boolean(visit),
        ditimbang,
        bb_kg: p?.bb_kg ?? null,
        tb_cm: p?.tb_cm ?? null,
        kenaikan_bb_gram: hg?.kenaikan_bb_gram ?? null,
        status_nt: hg?.status_nt ?? null,
        z_bbu: hg?.z_bbu ?? null,
        z_tbu: hg?.z_tbu ?? null,
        z_bbtb: hg?.z_bbtb ?? null,
        status_bbu: hg?.status_bbu ?? null,
        status_tbu: hg?.status_tbu ?? null,
        status_bbtb: hg?.status_bbtb ?? null,
        flag_2t: Boolean(hg?.flag_2t),
        flag_bgm: Boolean(hg?.flag_bgm),
      };
    })
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

  const listS = rows;
  const listK = rows.filter((r) => r.punya_kms);
  const listD = rows.filter((r) => r.ditimbang);
  const listN = listD.filter((r) => r.status_nt === 'N');
  const listTidakHadir = rows.filter((r) => !r.ditimbang);
  const listTidakNaik = listD.filter((r) => r.status_nt === 'T' || r.status_nt === 'O');
  const listRisikoGizi = listD.filter(
    (r) =>
      r.flag_bgm ||
      r.flag_2t ||
      r.status_tbu === 'Pendek' ||
      r.status_tbu === 'Sangat Pendek' ||
      r.status_bbtb === 'Gizi Kurang' ||
      r.status_bbtb === 'Gizi Buruk'
  );

  const S = listS.length;
  const K = listK.length;
  const D = listD.length;
  const N = listN.length;

  return {
    S,
    K,
    D,
    N,
    persenDS: S > 0 ? round1((D / S) * 100) : 0,
    persenND: D > 0 ? round1((N / D) * 100) : 0,
    persenKS: S > 0 ? round1((K / S) * 100) : 0,
    statusN: N,
    statusT: listD.filter((r) => r.status_nt === 'T').length,
    statusO: listD.filter((r) => r.status_nt === 'O').length,
    statusB: listD.filter((r) => r.status_nt === 'B').length,
    bgmCount: listD.filter((r) => r.flag_bgm).length,
    duaTCount: listD.filter((r) => r.flag_2t).length,
    stuntingCount: listD.filter(
      (r) => r.status_tbu === 'Pendek' || r.status_tbu === 'Sangat Pendek'
    ).length,
    giziKurangCount: listD.filter(
      (r) => r.status_bbtb === 'Gizi Kurang' || r.status_bbtb === 'Gizi Buruk'
    ).length,
    allMonthVisits,
    drilldown: {
      S: listS,
      K: listK,
      D: listD,
      N: listN,
      tidakHadir: listTidakHadir,
      tidakNaik: listTidakNaik,
      risikoGizi: listRisikoGizi,
    },
  };
}

export function buildLaporanSkdn(params: ComputeSkdnParams): LaporanSkdnResponse {
  const bulan = normalizeBulanParam(params.bulan);
  const current = computeSkdnMonthSnapshot({
    bulan,
    sasaranList: params.sasaranList,
    sesiList: params.sesiList,
    kunjunganList: params.kunjunganList,
  });

  // Layanan Ibu, Lansia, Vitamin di bulan terpilih
  const sasaranById = new Map(params.sasaranList.map((s) => [s.id, s]));
  const ibuHamilSet = new Set<string>();
  const ibuNifasSet = new Set<string>();
  const lansiaSet = new Set<string>();
  let pemeriksaanIbuCount = 0;
  let rujukanCount = 0;

  for (const v of current.allMonthVisits) {
    const s = sasaranById.get(v.sasaran_id);
    if (s?.kategori === 'ibu_hamil') ibuHamilSet.add(s.id);
    if (s?.kategori === 'ibu_nifas') ibuNifasSet.add(s.id);
    if (s?.kategori === 'lansia') lansiaSet.add(s.id);
    if (v.pemeriksaanIbu) {
      pemeriksaanIbuCount += 1;
      if (v.pemeriksaanIbu.rujukan) rujukanCount += 1;
    } else if (v.konselingRujukan) {
      rujukanCount += 1;
    }
  }

  const vitaminCount = params.vitaminRiwayat.filter(
    (v) => v.tanggal.slice(0, 7) === bulan
  ).length;

  const endOfMonth = getEndOfMonthIso(bulan);
  const imunisasiStats: SkdnImunisasiStat[] = [...params.imunisasiMaster]
    .sort((a, b) => a.urutan - b.urutan)
    .map((m) => ({
      id: m.id,
      kode: m.kode,
      nama: m.nama,
      jumlahBulanIni: params.imunisasiRiwayat.filter(
        (r) => r.imunisasi_id === m.id && r.tanggal_diberikan.slice(0, 7) === bulan
      ).length,
      jumlahKumulatif: params.imunisasiRiwayat.filter(
        (r) => r.imunisasi_id === m.id && r.tanggal_diberikan <= endOfMonth
      ).length,
    }));

  // Tren 6 bulan berakhir pada bulan laporan
  const baseDate = parse(`${bulan}-01`, 'yyyy-MM-dd', new Date());
  const trend6Bulan: SkdnTrendPoint[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = subMonths(baseDate, i);
    const mKey = format(d, 'yyyy-MM');
    const snap = computeSkdnMonthSnapshot({
      bulan: mKey,
      sasaranList: params.sasaranList,
      sesiList: params.sesiList,
      kunjunganList: params.kunjunganList,
    });
    trend6Bulan.push({
      bulan: mKey,
      label: format(d, 'MMM yy', { locale: idLocale }),
      S: snap.S,
      K: snap.K,
      D: snap.D,
      N: snap.N,
      persenDS: snap.persenDS,
      persenND: snap.persenND,
    });
  }

  return {
    bulan,
    labelBulan: formatBulanLabel(bulan),
    bidanNama: params.bidanNama,
    counts: {
      S: current.S,
      K: current.K,
      D: current.D,
      N: current.N,
      persenDS: current.persenDS,
      persenND: current.persenND,
      persenKS: current.persenKS,
      statusN: current.statusN,
      statusT: current.statusT,
      statusO: current.statusO,
      statusB: current.statusB,
      bgmCount: current.bgmCount,
      duaTCount: current.duaTCount,
      stuntingCount: current.stuntingCount,
      giziKurangCount: current.giziKurangCount,
      ibuHamilHadir: ibuHamilSet.size,
      ibuNifasHadir: ibuNifasSet.size,
      lansiaHadir: lansiaSet.size,
      vitaminCount,
      pemeriksaanIbuCount,
      rujukanCount,
    },
    drilldown: current.drilldown,
    imunisasiStats,
    trend6Bulan,
  };
}
