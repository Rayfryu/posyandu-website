// server/app.ts
import "dotenv/config";
import crypto3 from "node:crypto";
import express from "express";
import ExcelJS from "exceljs";
import { z as z9 } from "zod";

// server/auth.ts
import crypto from "node:crypto";
var EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");
function getSessionSecret(mode = "supabase") {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return crypto.createHmac("sha256", serviceKey).update("siposyandu-session-signing-v1").digest("hex");
  }
  if (mode === "preview" && (process.env.VERCEL === "1" || process.env.NODE_ENV === "production")) {
    const scope = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || process.env.VERCEL_GIT_COMMIT_SHA || "siposyandu-preview-demo-scope";
    return crypto.createHmac("sha256", scope).update("siposyandu-vercel-preview-demo-v1").digest("hex");
  }
  return EPHEMERAL_SECRET;
}
var SESSION_COOKIE_NAME = "siposyandu_session";
function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPasswordScrypt(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}
function signSessionToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret(payload.mode)).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (parsed.mode !== "supabase" && parsed.mode !== "preview") {
    return null;
  }
  const expectedSig = crypto.createHmac("sha256", getSessionSecret(parsed.mode)).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  if (!parsed.exp || Date.now() > parsed.exp) {
    return null;
  }
  return parsed;
}
function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}
function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    partitioned: true,
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1e3
  });
}
function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    partitioned: true,
    path: "/"
  });
}
var rateBuckets = /* @__PURE__ */ new Map();
function createRateLimiter(maxRequests, windowMs) {
  return (req, res, next) => {
    const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
    if (bucket.timestamps.length >= maxRequests) {
      res.status(429).json({
        error: "Terlalu banyak percobaan. Silakan tunggu beberapa menit sebelum mencoba lagi."
      });
      return;
    }
    bucket.timestamps.push(now);
    rateBuckets.set(key, bucket);
    next();
  };
}
function verifyMutationOrigin(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next();
    return;
  }
  const customHeader = req.headers["x-requested-with"];
  const origin = req.headers.origin;
  const rawHost = req.headers["x-forwarded-host"] || req.headers.host || "";
  const host = rawHost.split(",")[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host && customHeader === "SIPOSYANDU") {
        next();
        return;
      }
    } catch {
    }
    res.status(403).json({ error: "Permintaan lintas origin tidak diizinkan." });
    return;
  }
  if (customHeader === "SIPOSYANDU") {
    next();
    return;
  }
  res.status(403).json({ error: "Header verifikasi permintaan tidak ditemukan." });
}

// server/store.ts
import crypto2 from "node:crypto";

// src/lib/validators/fase7.ts
import { z } from "zod";
var konselingInputSchema = z.object({
  kunjungan_id: z.string().trim().min(1, "Kunjungan wajib dipilih"),
  topik: z.string().trim().min(2, "Topik konseling minimal 2 karakter").max(150),
  catatan: z.string().trim().max(1e3).optional().default(""),
  rujukan: z.boolean().default(false),
  tujuan_rujukan: z.string().trim().max(150).optional().default("")
});
function buatSlugArtikel(judul) {
  const base = judul.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 70);
  return base || "artikel-posyandu";
}
var artikelInputSchema = z.object({
  judul: z.string().trim().min(3, "Judul artikel minimal 3 karakter").max(180),
  slug: z.string().trim().max(120).optional().transform((v) => v && v.length > 0 ? buatSlugArtikel(v) : ""),
  kategori: z.enum(["gizi", "mpasi", "asi", "imunisasi", "lainnya"]),
  isi: z.string().trim().min(10, "Isi artikel minimal 10 karakter").max(2e4),
  gambar_url: z.string().trim().max(500).nullable().optional().transform((v) => v && v.length > 0 ? v : null),
  terbit: z.boolean().default(true)
});
var optionalDateSchema = z.string().trim().nullable().optional().transform((v) => v && v.length > 0 ? v : null).refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), {
  message: "Format tanggal harus YYYY-MM-DD"
});
var pengumumanInputSchema = z.object({
  judul: z.string().trim().min(3, "Judul pengumuman minimal 3 karakter").max(180),
  isi: z.string().trim().min(5, "Isi pengumuman minimal 5 karakter").max(5e3),
  jenis: z.enum(["kegiatan", "pmt", "info"]),
  tanggal_kegiatan: optionalDateSchema,
  tampil_sampai: optionalDateSchema
});
function rekomendasikanArtikelUntukKunjungan(params) {
  const alasan = [];
  const prioritasKategori = /* @__PURE__ */ new Set();
  const { kategoriSasaran, umurBulan, pengukuran, hasilGizi, adaImunisasiTerlewatAtauDue } = params;
  if (kategoriSasaran === "balita") {
    if (umurBulan < 6) {
      prioritasKategori.add("asi");
      alasan.push("Usia 0\u20135 bulan: fokus ASI eksklusif & teknik menyusui");
    } else if (umurBulan <= 24) {
      prioritasKategori.add("mpasi");
      alasan.push("Usia 6\u201324 bulan: pemenuhan MPASI bergizi & protein hewani");
    }
    if (hasilGizi?.flag_2t) {
      prioritasKategori.add("gizi");
      prioritasKategori.add("mpasi");
      alasan.push("Terdeteksi 2T: konseling kejar tumbuh & evaluasi pola makan");
    } else if (hasilGizi?.status_nt === "T") {
      prioritasKategori.add("gizi");
      alasan.push("Berat badan Tidak Naik (T): tingkatkan frekuensi & kalori makanan");
    }
    if (hasilGizi?.flag_bgm) {
      prioritasKategori.add("gizi");
      alasan.push("Status BGM (BB/U < -3 SD): rujuk evaluasi gizi bersama Bidan");
    }
    if (hasilGizi?.status_tbu && (hasilGizi.status_tbu.toLowerCase().includes("pendek") || hasilGizi.status_tbu.toLowerCase().includes("stunt"))) {
      prioritasKategori.add("gizi");
      prioritasKategori.add("mpasi");
      alasan.push("Indikasi pendek (TB/U): edukasi pencegahan stunting & protein hewani");
    }
    if (adaImunisasiTerlewatAtauDue) {
      prioritasKategori.add("imunisasi");
      alasan.push("Ada imunisasi terjadwal/terlewat: edukasi kelengkapan imunisasi");
    }
    if (prioritasKategori.size === 0) {
      prioritasKategori.add("gizi");
      alasan.push("Pemantauan tumbuh kembang rutin balita sehat");
    }
  } else if (kategoriSasaran === "ibu_hamil" || kategoriSasaran === "ibu_nifas") {
    if (pengukuran?.lila_cm !== null && pengukuran?.lila_cm !== void 0 && pengukuran.lila_cm < 23.5) {
      prioritasKategori.add("gizi");
      alasan.push("LiLA < 23,5 cm (risiko KEK): anjurkan PMT & makanan tinggi protein");
    }
    if (kategoriSasaran === "ibu_nifas") {
      prioritasKategori.add("asi");
      alasan.push("Masa nifas: pendampingan menyusui dini & nutrisi ibu menyusui");
    }
    prioritasKategori.add("lainnya");
    alasan.push("Kesehatan ibu, kepatuhan Tablet Tambah Darah (Fe), dan tanda bahaya");
  } else {
    prioritasKategori.add("lainnya");
    prioritasKategori.add("gizi");
    if (pengukuran && (pengukuran.tekanan_darah_sistol !== null && pengukuran.tekanan_darah_sistol >= 140 || pengukuran.tekanan_darah_diastol !== null && pengukuran.tekanan_darah_diastol >= 90)) {
      alasan.push("Tekanan darah tinggi: edukasi diet rendah garam & kontrol rutin");
    } else {
      alasan.push("Pola makan seimbang & aktivitas fisik aman untuk lansia");
    }
  }
  const rekomendasiArtikel = params.artikelTerbit.filter((a) => a.terbit && prioritasKategori.has(a.kategori)).slice(0, 4);
  return {
    alasanRekomendasi: alasan,
    rekomendasiArtikel
  };
}

// src/lib/validators/auth.ts
import { z as z2 } from "zod";
function normalizePhoneNumber(raw) {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) {
    return "0" + digits.slice(2);
  }
  if (digits.startsWith("8")) {
    return "0" + digits;
  }
  return digits;
}
function buildParentSyntheticEmail(noHp) {
  const normalized = normalizePhoneNumber(noHp);
  return `${normalized}@ortu.posyandu.local`;
}
function maskNik(nik) {
  if (!nik || nik.length < 8) return "****************";
  return `${nik.slice(0, 4)}********${nik.slice(-4)}`;
}
var staffLoginSchema = z2.object({
  email: z2.string().trim().min(1, "Email wajib diisi").email("Format email tidak valid"),
  password: z2.string().min(6, "Kata sandi minimal 6 karakter")
});
var parentLoginSchema = z2.object({
  no_hp: z2.string().trim().min(9, "Nomor HP minimal 9 digit").max(16, "Nomor HP maksimal 16 karakter").refine((val) => {
    const norm = normalizePhoneNumber(val);
    return /^08[0-9]{7,13}$/.test(norm);
  }, "Format nomor HP tidak valid (contoh: 081234567890)"),
  password: z2.string().min(6, "PIN / kata sandi minimal 6 karakter")
});
var changePasswordSchema = z2.object({
  currentPassword: z2.string().min(1, "Kata sandi saat ini wajib diisi"),
  newPassword: z2.string().min(8, "Kata sandi baru minimal 8 karakter").max(72, "Kata sandi maksimal 72 karakter"),
  confirmPassword: z2.string().min(1, "Konfirmasi kata sandi wajib diisi")
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "Konfirmasi kata sandi tidak cocok",
  path: ["confirmPassword"]
}).refine((data) => data.newPassword !== data.currentPassword, {
  message: "Kata sandi baru harus berbeda dari kata sandi sementara",
  path: ["newPassword"]
});

// src/lib/health/umur.ts
function parseDateOnlyUtc(input) {
  if (input instanceof Date) {
    return new Date(Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate()));
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    return new Date(Date.UTC(year, month, day));
  }
  const parsed = new Date(input);
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}
function daysInMonthUtc(year, monthIndexZero) {
  return new Date(Date.UTC(year, monthIndexZero + 1, 0)).getUTCDate();
}
function hitungUmurBulan(tglLahir, tanggalUkur = /* @__PURE__ */ new Date()) {
  const birth = parseDateOnlyUtc(tglLahir);
  const measure = parseDateOnlyUtc(tanggalUkur);
  if (measure.getTime() <= birth.getTime()) {
    return { bulanPenuh: 0, hariSisa: 0, totalHari: 0 };
  }
  const totalHari = Math.floor((measure.getTime() - birth.getTime()) / (1e3 * 60 * 60 * 24));
  let months = (measure.getUTCFullYear() - birth.getUTCFullYear()) * 12 + (measure.getUTCMonth() - birth.getUTCMonth());
  if (measure.getUTCDate() < birth.getUTCDate()) {
    months -= 1;
  }
  if (months < 0) {
    return { bulanPenuh: 0, hariSisa: 0, totalHari: 0 };
  }
  const anchorYear = birth.getUTCFullYear() + Math.floor((birth.getUTCMonth() + months) / 12);
  const anchorMonth = (birth.getUTCMonth() + months) % 12;
  const maxDayInAnchor = daysInMonthUtc(anchorYear, anchorMonth);
  const anchorDay = Math.min(birth.getUTCDate(), maxDayInAnchor);
  const anchorDate = new Date(Date.UTC(anchorYear, anchorMonth, anchorDay));
  const hariSisa = Math.max(
    0,
    Math.floor((measure.getTime() - anchorDate.getTime()) / (1e3 * 60 * 60 * 24))
  );
  return {
    bulanPenuh: months,
    hariSisa,
    totalHari
  };
}
function hitungSelisihBulanKalender(tanggalSebelumnya, tanggalSekarang) {
  const prev = parseDateOnlyUtc(tanggalSebelumnya);
  const curr = parseDateOnlyUtc(tanggalSekarang);
  return (curr.getUTCFullYear() - prev.getUTCFullYear()) * 12 + (curr.getUTCMonth() - prev.getUTCMonth());
}

// src/lib/health/zscore.ts
function round2(n) {
  return Math.round(n * 100) / 100;
}
function nilaiDariZScoreLms(z10, lms) {
  const { L, M, S } = lms;
  if (Math.abs(L) < 1e-9) {
    return M * Math.exp(S * z10);
  }
  const inner = 1 + L * S * z10;
  if (inner <= 0) {
    return M;
  }
  return M * Math.pow(inner, 1 / L);
}
function hitungZScoreLMS(x, lms) {
  const { L, M, S } = lms;
  if (!Number.isFinite(x) || x <= 0 || M <= 0 || S <= 0) {
    return null;
  }
  let zRaw;
  if (Math.abs(L) < 1e-9) {
    zRaw = Math.log(x / M) / S;
  } else {
    zRaw = (Math.pow(x / M, L) - 1) / (L * S);
  }
  if (!Number.isFinite(zRaw)) {
    return null;
  }
  if (zRaw > 3) {
    const sd3pos = nilaiDariZScoreLms(3, lms);
    const sd2pos = nilaiDariZScoreLms(2, lms);
    const sd23pos = sd3pos - sd2pos;
    if (sd23pos > 0) {
      return round2(3 + (x - sd3pos) / sd23pos);
    }
  } else if (zRaw < -3) {
    const sd3neg = nilaiDariZScoreLms(-3, lms);
    const sd2neg = nilaiDariZScoreLms(-2, lms);
    const sd23neg = sd2neg - sd3neg;
    if (sd23neg > 0) {
      return round2(-3 + (x - sd3neg) / sd23neg);
    }
  }
  return round2(zRaw);
}
function interpolasiLms(rows, nilaiAcuan) {
  if (!rows || rows.length === 0 || !Number.isFinite(nilaiAcuan)) {
    return null;
  }
  const sorted = [...rows].sort((a, b) => a.nilai_acuan - b.nilai_acuan);
  const minVal = sorted[0].nilai_acuan;
  const maxVal = sorted[sorted.length - 1].nilai_acuan;
  if (nilaiAcuan < minVal || nilaiAcuan > maxVal) {
    return null;
  }
  const exact = sorted.find((r) => Math.abs(r.nilai_acuan - nilaiAcuan) < 1e-6);
  if (exact) {
    return { L: Number(exact.L), M: Number(exact.M), S: Number(exact.S) };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const low = sorted[i];
    const high = sorted[i + 1];
    if (nilaiAcuan >= low.nilai_acuan && nilaiAcuan <= high.nilai_acuan) {
      const span = high.nilai_acuan - low.nilai_acuan;
      const ratio = span === 0 ? 0 : (nilaiAcuan - low.nilai_acuan) / span;
      return {
        L: Number(low.L) + (Number(high.L) - Number(low.L)) * ratio,
        M: Number(low.M) + (Number(high.M) - Number(low.M)) * ratio,
        S: Number(low.S) + (Number(high.S) - Number(low.S)) * ratio
      };
    }
  }
  return null;
}
function sesuaikanTinggiUntukLms(tbCm, umurBulan, caraUkur) {
  if (!caraUkur) return tbCm;
  if (umurBulan < 24 && caraUkur === "berdiri") {
    return Math.round((tbCm + 0.7) * 10) / 10;
  }
  if (umurBulan >= 24 && caraUkur === "berbaring") {
    return Math.round((tbCm - 0.7) * 10) / 10;
  }
  return tbCm;
}
function hitungKurvaReferensiLms(rows) {
  if (!rows || rows.length === 0) return [];
  return [...rows].sort((a, b) => a.nilai_acuan - b.nilai_acuan).map((r) => {
    const lms = { L: Number(r.L), M: Number(r.M), S: Number(r.S) };
    return {
      nilai_acuan: Number(r.nilai_acuan),
      sd_neg3: round2(nilaiDariZScoreLms(-3, lms)),
      sd_neg2: round2(nilaiDariZScoreLms(-2, lms)),
      sd_neg1: round2(nilaiDariZScoreLms(-1, lms)),
      sd_0: round2(nilaiDariZScoreLms(0, lms)),
      sd_pos1: round2(nilaiDariZScoreLms(1, lms)),
      sd_pos2: round2(nilaiDariZScoreLms(2, lms)),
      sd_pos3: round2(nilaiDariZScoreLms(3, lms))
    };
  });
}

// src/lib/health/klasifikasi.ts
function klasifikasiBBU(z10) {
  if (z10 === null || !Number.isFinite(z10)) return null;
  if (z10 < -3) return "Berat badan sangat kurang";
  if (z10 < -2) return "Berat badan kurang";
  if (z10 <= 1) return "Berat badan normal";
  return "Risiko berat badan lebih";
}
function klasifikasiTBU(z10) {
  if (z10 === null || !Number.isFinite(z10)) return null;
  if (z10 < -3) return "Sangat pendek";
  if (z10 < -2) return "Pendek";
  if (z10 <= 3) return "Normal";
  return "Tinggi";
}
function klasifikasiBBTB(z10) {
  if (z10 === null || !Number.isFinite(z10)) return null;
  if (z10 < -3) return "Gizi buruk";
  if (z10 < -2) return "Gizi kurang";
  if (z10 <= 1) return "Gizi baik";
  if (z10 <= 2) return "Berisiko gizi lebih";
  if (z10 <= 3) return "Gizi lebih";
  return "Obesitas";
}
function isBGM(zBbu) {
  return zBbu !== null && Number.isFinite(zBbu) && zBbu < -3;
}

// src/lib/health/naik-tidak-naik.ts
function evaluasiStatusNT(input) {
  const { bbSekarangKg, tanggalSekarang, kbmGram, pengukuranSebelumnya } = input;
  if (!pengukuranSebelumnya || pengukuranSebelumnya.bb_kg === null) {
    return {
      status_nt: "B",
      kenaikan_bb_gram: null,
      flag_2t: false,
      keterangan: "Baru pertama kali ditimbang (B)"
    };
  }
  const kenaikanGram = Math.round((bbSekarangKg - pengukuranSebelumnya.bb_kg) * 1e3);
  const selisihBulan = hitungSelisihBulanKalender(pengukuranSebelumnya.tanggal, tanggalSekarang);
  if (selisihBulan >= 2) {
    return {
      status_nt: "O",
      kenaikan_bb_gram: kenaikanGram,
      flag_2t: false,
      keterangan: `Tidak ditimbang bulan sebelumnya (O), selisih ${kenaikanGram >= 0 ? "+" : ""}${kenaikanGram} g`
    };
  }
  const batasKbm = kbmGram ?? 200;
  if (kenaikanGram >= batasKbm) {
    return {
      status_nt: "N",
      kenaikan_bb_gram: kenaikanGram,
      flag_2t: false,
      keterangan: `Naik +${kenaikanGram} g (memenuhi KBM ${batasKbm} g)`
    };
  }
  const flag2t = pengukuranSebelumnya.status_nt === "T";
  return {
    status_nt: "T",
    kenaikan_bb_gram: kenaikanGram,
    flag_2t: flag2t,
    keterangan: flag2t ? `Tidak Naik 2 kali berturut-turut (2T): ${kenaikanGram >= 0 ? "+" : ""}${kenaikanGram} g (KBM ${batasKbm} g)` : `Tidak Naik (${kenaikanGram >= 0 ? "+" : ""}${kenaikanGram} g, minimal ${batasKbm} g)`
  };
}

// src/lib/health/imunisasi.ts
function evaluasiStatusImunisasi(umurBulan, masterList, riwayatList) {
  const givenMap = /* @__PURE__ */ new Map();
  for (const r of riwayatList) {
    if (!givenMap.has(r.imunisasi_id)) {
      givenMap.set(r.imunisasi_id, r.tanggal_diberikan);
    }
  }
  return [...masterList].sort((a, b) => a.urutan - b.urutan).map((m) => {
    const tglDiberikan = givenMap.get(m.id) ?? null;
    let status;
    if (tglDiberikan) {
      status = "sudah_diberikan";
    } else if (umurBulan < m.umur_min_bulan) {
      status = "belum_waktunya";
    } else if (umurBulan <= m.umur_maks_bulan) {
      status = "direkomendasikan_sekarang";
    } else {
      status = "terlewat";
    }
    return {
      ...m,
      status,
      tanggal_diberikan: tglDiberikan
    };
  });
}

// src/lib/health/peringatan.ts
function evaluasiPeringatanBalita(input) {
  const { sasaran } = input;
  if (!sasaran.status_aktif || sasaran.kategori !== "balita") {
    return [];
  }
  const alerts = [];
  const latest = input.weighedVisitsDesc[0];
  if (latest) {
    const prev = input.weighedVisitsDesc[1];
    const is2T = latest.flag_2t || latest.status_nt === "T" && prev?.status_nt === "T";
    if (is2T) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: "dua_kali_tidak_naik",
        pesan: `${sasaran.nama} tercatat 2T (berat badan tidak naik 2 kali berturut-turut) pada sesi ${latest.tanggal}. Perlu konseling gizi & evaluasi Bidan.`
      });
    }
    if (latest.flag_bgm || latest.z_bbu !== null && latest.z_bbu < -3) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: "bgm",
        pesan: `${sasaran.nama} berada di Bawah Garis Merah / BGM (z-score BB/U ${latest.z_bbu ?? "< -3"} SD). Segera rujuk ke Bidan / Puskesmas.`
      });
    }
    if (latest.z_tbu !== null && latest.z_tbu < -2) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: "stunting",
        pesan: `${sasaran.nama} terindikasi ${latest.z_tbu < -3 ? "sangat pendek (severe stunting)" : "pendek (stunting)"} dengan z-score TB/U ${latest.z_tbu} SD.`
      });
    }
    if (latest.z_bbtb !== null && latest.z_bbtb < -2) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: "gizi_kurang",
        pesan: `${sasaran.nama} terindikasi ${latest.z_bbtb < -3 ? "gizi buruk" : "gizi kurang"} dengan z-score BB/TB ${latest.z_bbtb} SD.`
      });
    }
  }
  const umurBulan = hitungUmurBulan(sasaran.tgl_lahir, input.referenceDate).bulanPenuh;
  const evalImun = evaluasiStatusImunisasi(
    umurBulan,
    input.imunisasiMaster,
    input.imunisasiRiwayat
  );
  const missed = evalImun.filter((e) => e.status === "terlewat");
  if (missed.length > 0) {
    const contoh = missed.slice(0, 3).map((m) => m.kode).join(", ");
    alerts.push({
      sasaran_id: sasaran.id,
      sasaran_nama: sasaran.nama,
      tipe: "imunisasi_terlewat",
      pesan: `${sasaran.nama} memiliki ${missed.length} imunisasi terlewat jadwal (${contoh}${missed.length > 3 ? ", ..." : ""}). Jadwalkan imunisasi kejar di Meja 5.`
    });
  }
  if (input.allSessionsDesc.length >= 2) {
    const lastTwo = input.allSessionsDesc.slice(0, 2);
    const eligibleForBoth = lastTwo.every((s) => sasaran.tgl_lahir <= s.tanggal);
    const missedBoth = lastTwo.every((s) => !input.attendedSessionIds.has(s.id));
    if (eligibleForBoth && missedBoth) {
      alerts.push({
        sasaran_id: sasaran.id,
        sasaran_nama: sasaran.nama,
        tipe: "tidak_hadir",
        pesan: `${sasaran.nama} tidak hadir pada 2 sesi Posyandu berturut-turut (${lastTwo[1].tanggal} dan ${lastTwo[0].tanggal}). Kader disarankan melakukan kunjungan rumah.`
      });
    }
  }
  return alerts;
}

// src/lib/health/skdn.ts
import { format, parse, subMonths } from "date-fns";
import { id as idLocale } from "date-fns/locale";
function normalizeBulanParam(raw) {
  if (raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.trim())) {
    return raw.trim();
  }
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 7);
}
function getEndOfMonthIso(bulan) {
  const [yStr, mStr] = bulan.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${bulan}-${String(lastDay).padStart(2, "0")}`;
}
function formatBulanLabel(bulan) {
  try {
    const dt = parse(`${bulan}-01`, "yyyy-MM-dd", /* @__PURE__ */ new Date());
    return format(dt, "MMMM yyyy", { locale: idLocale });
  } catch {
    return bulan;
  }
}
function round1(val) {
  return Math.round(val * 10) / 10;
}
function computeSkdnMonthSnapshot(params) {
  const { bulan, sasaranList, sesiList, kunjunganList } = params;
  const endOfMonth = getEndOfMonthIso(bulan);
  const monthSessionIds = new Set(
    sesiList.filter((s) => s.tanggal.slice(0, 7) === bulan).map((s) => s.id)
  );
  const sesiDateMap = new Map(sesiList.map((s) => [s.id, s.tanggal]));
  const visitBySasaran = /* @__PURE__ */ new Map();
  const allMonthVisits = [];
  for (const v of kunjunganList) {
    if (!monthSessionIds.has(v.sesi_id)) continue;
    allMonthVisits.push(v);
    const tgl = sesiDateMap.get(v.sesi_id) ?? endOfMonth;
    const prev = visitBySasaran.get(v.sasaran_id);
    if (!prev || tgl > prev.tanggal || v.pengukuran?.bb_kg !== null && !prev.pengukuran?.bb_kg) {
      visitBySasaran.set(v.sasaran_id, { ...v, tanggal: tgl });
    }
  }
  const eligibleBalita = sasaranList.filter((s) => {
    if (s.kategori !== "balita" || !s.status_aktif) return false;
    if (s.tgl_lahir > endOfMonth) return false;
    const umur = hitungUmurBulan(s.tgl_lahir, endOfMonth);
    return umur.bulanPenuh >= 0 && umur.bulanPenuh <= 59;
  });
  const rows = eligibleBalita.map((s) => {
    const visit = visitBySasaran.get(s.id);
    const refDate = visit?.tanggal ?? endOfMonth;
    const umur = hitungUmurBulan(s.tgl_lahir, refDate);
    const p = visit?.pengukuran ?? null;
    const hg = visit?.hasilGizi ?? null;
    const ditimbang = Boolean(p && p.bb_kg !== null && p.bb_kg !== void 0);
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
      flag_bgm: Boolean(hg?.flag_bgm)
    };
  }).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
  const listS = rows;
  const listK = rows.filter((r) => r.punya_kms);
  const listD = rows.filter((r) => r.ditimbang);
  const listN = listD.filter((r) => r.status_nt === "N");
  const listTidakHadir = rows.filter((r) => !r.ditimbang);
  const listTidakNaik = listD.filter((r) => r.status_nt === "T" || r.status_nt === "O");
  const listRisikoGizi = listD.filter(
    (r) => r.flag_bgm || r.flag_2t || r.status_tbu === "Pendek" || r.status_tbu === "Sangat Pendek" || r.status_bbtb === "Gizi Kurang" || r.status_bbtb === "Gizi Buruk"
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
    persenDS: S > 0 ? round1(D / S * 100) : 0,
    persenND: D > 0 ? round1(N / D * 100) : 0,
    persenKS: S > 0 ? round1(K / S * 100) : 0,
    statusN: N,
    statusT: listD.filter((r) => r.status_nt === "T").length,
    statusO: listD.filter((r) => r.status_nt === "O").length,
    statusB: listD.filter((r) => r.status_nt === "B").length,
    bgmCount: listD.filter((r) => r.flag_bgm).length,
    duaTCount: listD.filter((r) => r.flag_2t).length,
    stuntingCount: listD.filter(
      (r) => r.status_tbu === "Pendek" || r.status_tbu === "Sangat Pendek"
    ).length,
    giziKurangCount: listD.filter(
      (r) => r.status_bbtb === "Gizi Kurang" || r.status_bbtb === "Gizi Buruk"
    ).length,
    allMonthVisits,
    drilldown: {
      S: listS,
      K: listK,
      D: listD,
      N: listN,
      tidakHadir: listTidakHadir,
      tidakNaik: listTidakNaik,
      risikoGizi: listRisikoGizi
    }
  };
}
function buildLaporanSkdn(params) {
  const bulan = normalizeBulanParam(params.bulan);
  const current = computeSkdnMonthSnapshot({
    bulan,
    sasaranList: params.sasaranList,
    sesiList: params.sesiList,
    kunjunganList: params.kunjunganList
  });
  const sasaranById = new Map(params.sasaranList.map((s) => [s.id, s]));
  const ibuHamilSet = /* @__PURE__ */ new Set();
  const ibuNifasSet = /* @__PURE__ */ new Set();
  const lansiaSet = /* @__PURE__ */ new Set();
  let pemeriksaanIbuCount = 0;
  let rujukanCount = 0;
  for (const v of current.allMonthVisits) {
    const s = sasaranById.get(v.sasaran_id);
    if (s?.kategori === "ibu_hamil") ibuHamilSet.add(s.id);
    if (s?.kategori === "ibu_nifas") ibuNifasSet.add(s.id);
    if (s?.kategori === "lansia") lansiaSet.add(s.id);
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
  const imunisasiStats = [...params.imunisasiMaster].sort((a, b) => a.urutan - b.urutan).map((m) => ({
    id: m.id,
    kode: m.kode,
    nama: m.nama,
    jumlahBulanIni: params.imunisasiRiwayat.filter(
      (r) => r.imunisasi_id === m.id && r.tanggal_diberikan.slice(0, 7) === bulan
    ).length,
    jumlahKumulatif: params.imunisasiRiwayat.filter(
      (r) => r.imunisasi_id === m.id && r.tanggal_diberikan <= endOfMonth
    ).length
  }));
  const baseDate = parse(`${bulan}-01`, "yyyy-MM-dd", /* @__PURE__ */ new Date());
  const trend6Bulan = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = subMonths(baseDate, i);
    const mKey = format(d, "yyyy-MM");
    const snap = computeSkdnMonthSnapshot({
      bulan: mKey,
      sasaranList: params.sasaranList,
      sesiList: params.sesiList,
      kunjunganList: params.kunjunganList
    });
    trend6Bulan.push({
      bulan: mKey,
      label: format(d, "MMM yy", { locale: idLocale }),
      S: snap.S,
      K: snap.K,
      D: snap.D,
      N: snap.N,
      persenDS: snap.persenDS,
      persenND: snap.persenND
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
      rujukanCount
    },
    drilldown: current.drilldown,
    imunisasiStats,
    trend6Bulan
  };
}

// server/store.ts
var PreviewMemoryStore = class {
  constructor() {
    this.users = /* @__PURE__ */ new Map();
    this.sasaran = /* @__PURE__ */ new Map();
    this.balitaDetails = /* @__PURE__ */ new Map();
    this.ibuDetails = /* @__PURE__ */ new Map();
    this.parentLinks = [];
    this.sesiPosyandu = /* @__PURE__ */ new Map();
    this.kunjungan = /* @__PURE__ */ new Map();
    this.pengukuran = /* @__PURE__ */ new Map();
    // key = kunjungan_id
    this.hasilGizi = /* @__PURE__ */ new Map();
    // key = kunjungan_id
    this.whoLms = [];
    // VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
    this.kbmRules = /* @__PURE__ */ new Map();
    // VERIFIKASI dengan bidan/Permenkes sebelum dipakai nyata
    this.imunisasiMaster = /* @__PURE__ */ new Map();
    this.imunisasiRiwayat = /* @__PURE__ */ new Map();
    this.vitaminRiwayat = /* @__PURE__ */ new Map();
    this.pemeriksaanIbu = /* @__PURE__ */ new Map();
    // key = kunjungan_id
    this.konselingMeja4 = /* @__PURE__ */ new Map();
    // key = kunjungan_id
    this.artikel = /* @__PURE__ */ new Map();
    this.pengumuman = /* @__PURE__ */ new Map();
    this.peringatan = /* @__PURE__ */ new Map();
    this.settings = {
      id: "00000000-0000-0000-0000-000000000001",
      nama_posyandu: "Posyandu Melati 01",
      alamat: "Jl. Balai Desa No. 12, RT 02 / RW 01",
      desa: "Sukamaju",
      kecamatan: "Cibeunying",
      puskesmas_pembina: "Puskesmas Sukamaju",
      logo_url: null,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.auditLogs = [];
    this.seedInitialSasaran();
    this.seedInitialKbmRules();
    this.seedInitialImunisasiMaster();
    this.seedInitialArtikelDanPengumuman();
  }
  seedInitialArtikelDanPengumuman() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const articles = [
      {
        judul: "ASI Eksklusif 0\u20136 Bulan: Bekal Terbaik Daya Tahan Bayi",
        slug: "asi-eksklusif-0-6-bulan",
        kategori: "asi",
        isi: `# Mengapa ASI Eksklusif Penting?

Bayi usia 0 sampai 6 bulan hanya memerlukan **ASI saja** tanpa air putih, madu, teh, atau makanan tambahan lainnya.

## Manfaat Utama
- Melindungi bayi dari diare dan infeksi saluran napas.
- Mendukung kecukupan kenaikan berat badan setiap bulan.
- Memperkuat ikatan kasih sayang ibu dan bayi.

> Susui bayi sesuai kemauannya (*on demand*), minimal 8\u201312 kali dalam 24 jam.`,
        gambar_url: null,
        terbit: true
      },
      {
        judul: "MPASI Kaya Protein Hewani untuk Cegah Stunting",
        slug: "mpasi-kaya-protein-hewani",
        kategori: "mpasi",
        isi: `# Prinsip MPASI Mulai Usia 6 Bulan

Memasuki usia 6 bulan, ASI saja tidak lagi mencukupi kebutuhan energi dan zat besi bayi. Berikan **MPASI lengkap** sejak hari pertama.

## Komponen Menu Harian
1. **Makanan pokok**: nasi, kentang, atau ubi yang dilumatkan sesuai usia.
2. **Protein hewani wajib setiap makan**: telur, ikan kembung/lele, daging ayam, atau hati ayam.
3. **Lemak tambahan**: minyak goreng bersih, santan, atau mentega untuk menambah kalori.
4. **Sayur dan buah** dalam porsi pengenalan.

> Pastikan tekstur bertahap: lumat halus (6\u20138 bln), cincang kasar (9\u201311 bln), dan makanan keluarga (12+ bln).`,
        gambar_url: null,
        terbit: true
      },
      {
        judul: "Cara Mengejar Berat Badan Anak Jika Status T atau 2T",
        slug: "mengejar-berat-badan-anak-t-2t",
        kategori: "gizi",
        isi: `# Apa Arti Status T di KMS?

Status **T (Tidak Naik)** berarti kenaikan berat badan anak bulan ini belum mencapai Kenaikan Berat Badan Minimal (KBM) sesuai usianya. Jika terjadi 2 kali berturut-turut (**2T**), anak perlu pendampingan gizi segera.

## Langkah Praktis di Rumah
- Tambahkan porsi **protein hewani** dan sumber lemak sehat di setiap piring makan.
- Berikan makanan selingan padat gizi 2 kali sehari (misal puding telur, perkedel tahu-daging, pisang santan).
- Pastikan anak tidak sedang demam, batuk, atau cacingan \u2014 segera periksa ke **Bidan** jika nafsu makan turun terus.`,
        gambar_url: null,
        terbit: true
      },
      {
        judul: "Mengapa Imunisasi Dasar & Lanjutan Tidak Boleh Terlewat?",
        slug: "imunisasi-dasar-lanjutan-lengkap",
        kategori: "imunisasi",
        isi: `# Perlindungan Dini Penyakit Berbahaya

Imunisasi melatih daya tahan tubuh anak mengenali kuman penyebab TBC berat, difteri, pertusis, polio, campak, dan radang paru.

## Jika Ada Jadwal Terlewat
- **Jangan khawatir dan jangan diulang dari awal.**
- Bawa buku KIA saat hari Posyandu agar Bidan dapat memberikan **imunisasi kejar** sesuai usia anak saat ini.`,
        gambar_url: null,
        terbit: true
      },
      {
        judul: "Nutrisi Ibu Hamil, Tablet Fe, dan Pencegahan KEK",
        slug: "nutrisi-ibu-hamil-tablet-fe-kek",
        kategori: "lainnya",
        isi: `# Menjaga Kesehatan Ibu & Janin

Ibu hamil membutuhkan tambahan energi, protein, dan zat besi untuk pertumbuhan janin serta mencegah anemia dan Kekurangan Energi Kronis (KEK, LiLA < 23,5 cm).

## Anjuran Penting
- Minum **1 tablet Tambah Darah (Fe)** setiap hari minimal 90 tablet selama kehamilan (lebih baik diminum malam hari dengan air putih atau jeruk, hindari teh/kopi).
- Periksa rutin tekanan darah, berat badan, dan gerak janin di Posyandu atau Puskesmas.`,
        gambar_url: null,
        terbit: true
      }
    ];
    articles.forEach((a, idx) => {
      const id = `30000000-0000-0000-0000-${String(idx + 1).padStart(12, "0")}`;
      this.artikel.set(id, { id, ...a, created_at: now, updated_at: now });
    });
    const futureDate = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    const announcements = [
      {
        judul: "Jadwal Posyandu Rutin & Bulan Vitamin A",
        isi: "Diharapkan seluruh orang tua balita, ibu hamil, dan lansia hadir mulai pukul 08.00 WIB dengan membawa Buku KIA / Kartu Anak.",
        jenis: "kegiatan",
        tanggal_kegiatan: futureDate,
        tampil_sampai: futureDate
      },
      {
        judul: "Menu PMT Lokal Bulan Ini: Telur Rebus & Bubur Kacang Hijau",
        isi: "Setiap balita yang hadir dan selesai ditimbang akan mendapatkan PMT tinggi protein hewani dan nabati.",
        jenis: "pmt",
        tanggal_kegiatan: futureDate,
        tampil_sampai: futureDate
      }
    ];
    announcements.forEach((p, idx) => {
      const id = `40000000-0000-0000-0000-${String(idx + 1).padStart(12, "0")}`;
      this.pengumuman.set(id, { id, ...p, created_at: now, updated_at: now });
    });
  }
  seedInitialImunisasiMaster() {
    const items = [
      { kode: "HB0", nama: "Hepatitis B (HB-0)", umur_min_bulan: 0, umur_maks_bulan: 0, urutan: 1, keterangan: "Diberikan pada bayi baru lahir usia < 24 jam s.d. 7 hari" },
      { kode: "BCG", nama: "BCG", umur_min_bulan: 0, umur_maks_bulan: 1, urutan: 2, keterangan: "Mencegah tuberkulosis berat pada bayi" },
      { kode: "OPV1", nama: "Polio Tetes 1 (OPV-1)", umur_min_bulan: 1, umur_maks_bulan: 2, urutan: 3, keterangan: "Polio oral dosis ke-1" },
      { kode: "DPT1", nama: "DPT-HB-Hib 1", umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 4, keterangan: "Difteri, Pertusis, Tetanus, Hepatitis B, Hib dosis 1" },
      { kode: "OPV2", nama: "Polio Tetes 2 (OPV-2)", umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 5, keterangan: "Polio oral dosis ke-2" },
      { kode: "PCV1", nama: "PCV 1", umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 6, keterangan: "Pneumokokus konjugat dosis 1" },
      { kode: "RV1", nama: "Rotavirus 1", umur_min_bulan: 2, umur_maks_bulan: 3, urutan: 7, keterangan: "Mencegah diare rotavirus dosis 1" },
      { kode: "DPT2", nama: "DPT-HB-Hib 2", umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 8, keterangan: "DPT-HB-Hib dosis 2" },
      { kode: "OPV3", nama: "Polio Tetes 3 (OPV-3)", umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 9, keterangan: "Polio oral dosis ke-3" },
      { kode: "PCV2", nama: "PCV 2", umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 10, keterangan: "Pneumokokus konjugat dosis 2" },
      { kode: "RV2", nama: "Rotavirus 2", umur_min_bulan: 3, umur_maks_bulan: 4, urutan: 11, keterangan: "Rotavirus dosis 2" },
      { kode: "DPT3", nama: "DPT-HB-Hib 3", umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 12, keterangan: "DPT-HB-Hib dosis 3" },
      { kode: "OPV4", nama: "Polio Tetes 4 (OPV-4)", umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 13, keterangan: "Polio oral dosis ke-4" },
      { kode: "IPV1", nama: "Polio Suntik 1 (IPV-1)", umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 14, keterangan: "Inactivated Polio Vaccine dosis 1" },
      { kode: "RV3", nama: "Rotavirus 3", umur_min_bulan: 4, umur_maks_bulan: 6, urutan: 15, keterangan: "Rotavirus dosis 3" },
      { kode: "MR1", nama: "Campak-Rubela (MR-1)", umur_min_bulan: 9, umur_maks_bulan: 11, urutan: 16, keterangan: "Campak & Rubela dosis 1" },
      { kode: "IPV2", nama: "Polio Suntik 2 (IPV-2)", umur_min_bulan: 9, umur_maks_bulan: 11, urutan: 17, keterangan: "IPV dosis 2" },
      { kode: "PCV3", nama: "PCV 3", umur_min_bulan: 12, umur_maks_bulan: 15, urutan: 18, keterangan: "Pneumokokus dosis lanjutan" },
      { kode: "DPT4", nama: "DPT-HB-Hib Lanjutan", umur_min_bulan: 18, umur_maks_bulan: 24, urutan: 19, keterangan: "Booster DPT-HB-Hib usia baduta" },
      { kode: "MR2", nama: "Campak-Rubela Lanjutan (MR-2)", umur_min_bulan: 18, umur_maks_bulan: 24, urutan: 20, keterangan: "Booster Campak-Rubela usia baduta" }
    ];
    items.forEach((item, idx) => {
      const id = `20000000-0000-0000-0000-${String(idx + 1).padStart(12, "0")}`;
      this.imunisasiMaster.set(id, { id, ...item });
    });
  }
  seedInitialKbmRules() {
    const initial = [
      [0, 0],
      [1, 800],
      [2, 900],
      [3, 800],
      [4, 600],
      [5, 500],
      [6, 400],
      [7, 300],
      [8, 300],
      [9, 300],
      [10, 300],
      [11, 300]
    ];
    for (const [m, g] of initial) {
      this.kbmRules.set(m, g);
    }
    for (let m = 12; m <= 60; m++) {
      this.kbmRules.set(m, 200);
    }
  }
  seedInitialSasaran() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const sampleBalita = [
      {
        row: {
          id: "10000000-0000-0000-0000-000000000001",
          kategori: "balita",
          nik: "3201015204240001",
          nama: "Alya Putri Rahmawati",
          jenis_kelamin: "P",
          tgl_lahir: "2024-04-12",
          alamat: "Jl. Melati No. 4",
          rt: "01",
          rw: "01",
          no_hp: "081234567890",
          status_aktif: true,
          created_at: now,
          updated_at: now
        },
        detail: {
          nama_ibu: "Ibu Rahmawati",
          nama_ayah: "Bapak Hendra",
          no_kk: "3201010101180001",
          anak_ke: 1,
          bb_lahir_kg: 3.1,
          pb_lahir_cm: 49,
          punya_kms: true
        }
      },
      {
        row: {
          id: "10000000-0000-0000-0000-000000000002",
          kategori: "balita",
          nik: "3201011508230002",
          nama: "Bima Pratama",
          jenis_kelamin: "L",
          tgl_lahir: "2023-08-15",
          alamat: "Jl. Kenanga No. 11",
          rt: "02",
          rw: "01",
          no_hp: "081355667788",
          status_aktif: true,
          created_at: now,
          updated_at: now
        },
        detail: {
          nama_ibu: "Ibu Nurhayati",
          nama_ayah: "Bapak Wahyu",
          no_kk: "3201010101190004",
          anak_ke: 2,
          bb_lahir_kg: 3.3,
          pb_lahir_cm: 50,
          punya_kms: true
        }
      },
      {
        row: {
          id: "10000000-0000-0000-0000-000000000003",
          kategori: "balita",
          nik: "3201012201250003",
          nama: "Nadia Azzahra",
          jenis_kelamin: "P",
          tgl_lahir: "2025-01-22",
          alamat: "Kp. Sukamaju No. 8",
          rt: "03",
          rw: "01",
          no_hp: "085211223344",
          status_aktif: true,
          created_at: now,
          updated_at: now
        },
        detail: {
          nama_ibu: "Ibu Lilis Suryani",
          nama_ayah: "Bapak Dede",
          no_kk: "3201010101200007",
          anak_ke: 1,
          bb_lahir_kg: 2.9,
          pb_lahir_cm: 48,
          punya_kms: true
        }
      }
    ];
    for (const item of sampleBalita) {
      this.sasaran.set(item.row.id, item.row);
      this.balitaDetails.set(item.row.id, {
        sasaran_id: item.row.id,
        ...item.detail
      });
    }
    const ibuHamilId = "10000000-0000-0000-0000-000000000004";
    this.sasaran.set(ibuHamilId, {
      id: ibuHamilId,
      kategori: "ibu_hamil",
      nik: "3201014506960004",
      nama: "Ny. Kartika Sari",
      jenis_kelamin: "P",
      tgl_lahir: "1996-06-05",
      alamat: "Jl. Melati No. 19",
      rt: "02",
      rw: "01",
      no_hp: "081399887700",
      status_aktif: true,
      created_at: now,
      updated_at: now
    });
    this.ibuDetails.set(ibuHamilId, {
      sasaran_id: ibuHamilId,
      hpht: "2026-04-10",
      hpl: "2027-01-17",
      gravida: 2,
      para: 1,
      tgl_persalinan: null,
      golongan_darah: "O"
    });
    const lansiaId = "10000000-0000-0000-0000-000000000005";
    this.sasaran.set(lansiaId, {
      id: lansiaId,
      kategori: "lansia",
      nik: "3201010305580005",
      nama: "Bp. Sutisna",
      jenis_kelamin: "L",
      tgl_lahir: "1958-05-03",
      alamat: "Jl. Balai Desa No. 3",
      rt: "01",
      rw: "01",
      no_hp: null,
      status_aktif: true,
      created_at: now,
      updated_at: now
    });
  }
  hasAnyAdmin() {
    for (const u of this.users.values()) {
      if (u.role === "admin") return true;
    }
    return false;
  }
  bootstrapInitialAdmin(params) {
    if (this.hasAnyAdmin()) {
      throw new Error("ADMIN_ALREADY_EXISTS");
    }
    const adminId = crypto2.randomUUID();
    const adminRecord = {
      id: adminId,
      nama: params.nama,
      email: params.email.toLowerCase(),
      no_hp: "081200000001",
      role: "admin",
      must_change_password: false,
      aktif: true,
      passwordHash: hashPasswordScrypt(params.password)
    };
    this.users.set(adminId, adminRecord);
    let sampleCreated = false;
    if (params.includeDemoRoles) {
      const kaderId = crypto2.randomUUID();
      this.users.set(kaderId, {
        id: kaderId,
        nama: "Ibu Siti Aminah",
        email: "kader@posyandu.local",
        no_hp: "081200000002",
        role: "kader",
        must_change_password: false,
        aktif: true,
        passwordHash: hashPasswordScrypt(params.password)
      });
      const bidanId = crypto2.randomUUID();
      this.users.set(bidanId, {
        id: bidanId,
        nama: "Bidan Ratna Dewi, A.Md.Keb",
        email: "bidan@posyandu.local",
        no_hp: "081200000003",
        role: "bidan",
        must_change_password: false,
        aktif: true,
        passwordHash: hashPasswordScrypt(params.password)
      });
      const parentId = crypto2.randomUUID();
      const parentPhone = "081234567890";
      const parentPassword = params.parentSamplePin || params.password;
      this.users.set(parentId, {
        id: parentId,
        nama: "Ibu Rahmawati (Orang Tua)",
        email: buildParentSyntheticEmail(parentPhone),
        no_hp: parentPhone,
        role: "orang_tua",
        must_change_password: true,
        aktif: true,
        passwordHash: hashPasswordScrypt(parentPassword)
      });
      this.parentLinks.push({
        user_id: parentId,
        sasaran_id: "10000000-0000-0000-0000-000000000001"
      });
      sampleCreated = true;
    }
    this.addAuditLog(adminId, "BOOTSTRAP_ADMIN", "profiles", adminId);
    return { admin: this.toPublicProfile(adminRecord), sampleCreated };
  }
  authenticateByEmail(email, password) {
    const normalized = email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email?.toLowerCase() === normalized && user.aktif) {
        if (verifyPasswordScrypt(password, user.passwordHash)) {
          return this.toPublicProfile(user);
        }
        return null;
      }
    }
    return null;
  }
  authenticateParentByPhone(noHp, password) {
    const normalizedPhone = normalizePhoneNumber(noHp);
    const syntheticEmail = buildParentSyntheticEmail(normalizedPhone);
    for (const user of this.users.values()) {
      if (user.role === "orang_tua" && user.aktif && (user.no_hp === normalizedPhone || user.email?.toLowerCase() === syntheticEmail)) {
        if (verifyPasswordScrypt(password, user.passwordHash)) {
          return this.toPublicProfile(user);
        }
        return null;
      }
    }
    return null;
  }
  getUserById(id) {
    const user = this.users.get(id);
    if (!user || !user.aktif) return null;
    return this.toPublicProfile(user);
  }
  ensureDemoUser(role) {
    const definitions = {
      admin: {
        id: "demo-admin-0001",
        nama: "Admin Demo Posyandu",
        email: "admin@posyandu.local",
        no_hp: "081200000001"
      },
      bidan: {
        id: "demo-bidan-0002",
        nama: "Bidan Ratna Dewi, A.Md.Keb",
        email: "bidan@posyandu.local",
        no_hp: "081200000003"
      },
      kader: {
        id: "demo-kader-0003",
        nama: "Ibu Siti Aminah",
        email: "kader@posyandu.local",
        no_hp: "081200000002"
      },
      orang_tua: {
        id: "demo-ortu-0004",
        nama: "Ibu Rahmawati (Orang Tua)",
        email: buildParentSyntheticEmail("081234567890"),
        no_hp: "081234567890"
      }
    };
    const def = definitions[role];
    const existing = this.users.get(def.id);
    if (existing) {
      return this.toPublicProfile(existing);
    }
    const record = {
      id: def.id,
      nama: def.nama,
      email: def.email,
      no_hp: def.no_hp,
      role,
      must_change_password: false,
      aktif: true,
      passwordHash: hashPasswordScrypt(crypto2.randomBytes(24).toString("hex"))
    };
    this.users.set(def.id, record);
    if (role === "orang_tua" && !this.parentLinks.some(
      (l) => l.user_id === def.id && l.sasaran_id === "10000000-0000-0000-0000-000000000001"
    )) {
      this.parentLinks.push({
        user_id: def.id,
        sasaran_id: "10000000-0000-0000-0000-000000000001"
      });
    }
    return this.toPublicProfile(record);
  }
  ensureDemoUserById(id) {
    if (id === "demo-admin-0001") return this.ensureDemoUser("admin");
    if (id === "demo-bidan-0002") return this.ensureDemoUser("bidan");
    if (id === "demo-kader-0003") return this.ensureDemoUser("kader");
    if (id === "demo-ortu-0004") return this.ensureDemoUser("orang_tua");
    return null;
  }
  changePassword(userId, currentPassword, newPassword) {
    const user = this.users.get(userId);
    if (!user || !user.aktif) {
      throw new Error("USER_NOT_FOUND");
    }
    if (!verifyPasswordScrypt(currentPassword, user.passwordHash)) {
      throw new Error("INVALID_CURRENT_PASSWORD");
    }
    user.passwordHash = hashPasswordScrypt(newPassword);
    user.must_change_password = false;
    this.addAuditLog(userId, "CHANGE_PASSWORD", "profiles", userId);
    return this.toPublicProfile(user);
  }
  getSettings() {
    return { ...this.settings };
  }
  updateSettings(userId, role, input) {
    if (role !== "admin") {
      throw new Error("FORBIDDEN");
    }
    this.settings = {
      ...this.settings,
      ...input,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.addAuditLog(userId, "UPDATE_SETTINGS", "posyandu_settings", this.settings.id);
    return { ...this.settings };
  }
  // ==========================================================================
  // SASARAN & AKUN ORANG TUA (FASE 2)
  // ==========================================================================
  hydrateSasaran(row) {
    const balita_detail = this.balitaDetails.get(row.id) ?? null;
    const ibu_detail = this.ibuDetails.get(row.id) ?? null;
    const link = this.parentLinks.find((pl) => pl.sasaran_id === row.id);
    let parent_account = null;
    if (link) {
      const parentUser = this.users.get(link.user_id);
      if (parentUser) {
        parent_account = {
          user_id: parentUser.id,
          nama: parentUser.nama,
          no_hp: parentUser.no_hp || "",
          must_change_password: parentUser.must_change_password,
          aktif: parentUser.aktif
        };
      }
    }
    return {
      ...row,
      balita_detail,
      ibu_detail,
      parent_account
    };
  }
  listSasaran(filters) {
    const allRows = Array.from(this.sasaran.values());
    const rtSet = /* @__PURE__ */ new Set();
    const rwSet = /* @__PURE__ */ new Set();
    const counts = {
      total_aktif: 0,
      balita: 0,
      ibu_hamil: 0,
      ibu_nifas: 0,
      lansia: 0
    };
    for (const r of allRows) {
      if (r.rt) rtSet.add(r.rt);
      if (r.rw) rwSet.add(r.rw);
      if (r.status_aktif) {
        counts.total_aktif += 1;
        counts[r.kategori] += 1;
      }
    }
    const q = (filters?.q || "").trim().toLowerCase();
    const filtered = allRows.filter((r) => {
      if (filters?.status === "aktif" && !r.status_aktif) return false;
      if (filters?.status === "nonaktif" && r.status_aktif) return false;
      if (filters?.kategori && filters.kategori !== "semua" && r.kategori !== filters.kategori) {
        return false;
      }
      if (filters?.rt && filters.rt !== "semua" && r.rt !== filters.rt) return false;
      if (filters?.rw && filters.rw !== "semua" && r.rw !== filters.rw) return false;
      if (q) {
        const matchNama = r.nama.toLowerCase().includes(q);
        const matchNik = r.nik.includes(q);
        const balita = this.balitaDetails.get(r.id);
        const matchIbu = balita ? balita.nama_ibu.toLowerCase().includes(q) : false;
        if (!matchNama && !matchNik && !matchIbu) return false;
      }
      return true;
    }).sort((a, b) => a.nama.localeCompare(b.nama, "id")).map((r) => this.hydrateSasaran(r));
    return {
      items: filtered,
      rtOptions: Array.from(rtSet).sort(),
      rwOptions: Array.from(rwSet).sort(),
      counts
    };
  }
  createSasaran(userId, input) {
    for (const existing of this.sasaran.values()) {
      if (existing.nik === input.nik) {
        throw new Error("DUPLICATE_NIK");
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = crypto2.randomUUID();
    const normalizedPhone = input.no_hp ? normalizePhoneNumber(input.no_hp) : null;
    const row = {
      id,
      kategori: input.kategori,
      nik: input.nik,
      nama: input.nama,
      jenis_kelamin: input.jenis_kelamin,
      tgl_lahir: input.tgl_lahir,
      alamat: input.alamat,
      rt: input.rt,
      rw: input.rw,
      no_hp: normalizedPhone || null,
      status_aktif: input.status_aktif ?? true,
      created_at: now,
      updated_at: now
    };
    this.sasaran.set(id, row);
    if (input.kategori === "balita" && input.balita_detail) {
      this.balitaDetails.set(id, {
        sasaran_id: id,
        nama_ibu: input.balita_detail.nama_ibu,
        nama_ayah: input.balita_detail.nama_ayah || "",
        no_kk: input.balita_detail.no_kk || "",
        anak_ke: input.balita_detail.anak_ke ?? null,
        bb_lahir_kg: input.balita_detail.bb_lahir_kg ?? null,
        pb_lahir_cm: input.balita_detail.pb_lahir_cm ?? null,
        punya_kms: input.balita_detail.punya_kms ?? true
      });
    }
    if ((input.kategori === "ibu_hamil" || input.kategori === "ibu_nifas") && input.ibu_detail) {
      this.ibuDetails.set(id, {
        sasaran_id: id,
        hpht: input.kategori === "ibu_hamil" ? input.ibu_detail.hpht ?? null : null,
        hpl: input.kategori === "ibu_hamil" ? input.ibu_detail.hpl ?? null : null,
        gravida: input.ibu_detail.gravida ?? null,
        para: input.ibu_detail.para ?? null,
        tgl_persalinan: input.kategori === "ibu_nifas" ? input.ibu_detail.tgl_persalinan ?? null : null,
        golongan_darah: input.ibu_detail.golongan_darah ?? null
      });
    }
    this.addAuditLog(userId, "CREATE_SASARAN", "sasaran", id);
    let parentAccount = null;
    if (input.kategori === "balita" && input.buat_akun_ortu && normalizedPhone) {
      parentAccount = this.createOrLinkParentAccount(userId, {
        sasaran_id: id,
        nama_orang_tua: input.balita_detail?.nama_ibu || `Orang Tua ${input.nama}`,
        no_hp: normalizedPhone
      });
    }
    return { item: this.hydrateSasaran(row), parentAccount };
  }
  updateSasaran(userId, id, input) {
    const existing = this.sasaran.get(id);
    if (!existing) {
      throw new Error("NOT_FOUND");
    }
    for (const other of this.sasaran.values()) {
      if (other.id !== id && other.nik === input.nik) {
        throw new Error("DUPLICATE_NIK");
      }
    }
    const normalizedPhone = input.no_hp ? normalizePhoneNumber(input.no_hp) : null;
    const updated = {
      ...existing,
      kategori: input.kategori,
      nik: input.nik,
      nama: input.nama,
      jenis_kelamin: input.jenis_kelamin,
      tgl_lahir: input.tgl_lahir,
      alamat: input.alamat,
      rt: input.rt,
      rw: input.rw,
      no_hp: normalizedPhone || null,
      status_aktif: input.status_aktif ?? existing.status_aktif,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.sasaran.set(id, updated);
    if (input.kategori === "balita" && input.balita_detail) {
      this.balitaDetails.set(id, {
        sasaran_id: id,
        nama_ibu: input.balita_detail.nama_ibu,
        nama_ayah: input.balita_detail.nama_ayah || "",
        no_kk: input.balita_detail.no_kk || "",
        anak_ke: input.balita_detail.anak_ke ?? null,
        bb_lahir_kg: input.balita_detail.bb_lahir_kg ?? null,
        pb_lahir_cm: input.balita_detail.pb_lahir_cm ?? null,
        punya_kms: input.balita_detail.punya_kms ?? true
      });
      this.ibuDetails.delete(id);
    } else if (input.kategori === "ibu_hamil" || input.kategori === "ibu_nifas") {
      this.balitaDetails.delete(id);
      if (input.ibu_detail) {
        this.ibuDetails.set(id, {
          sasaran_id: id,
          hpht: input.kategori === "ibu_hamil" ? input.ibu_detail.hpht ?? null : null,
          hpl: input.kategori === "ibu_hamil" ? input.ibu_detail.hpl ?? null : null,
          gravida: input.ibu_detail.gravida ?? null,
          para: input.ibu_detail.para ?? null,
          tgl_persalinan: input.kategori === "ibu_nifas" ? input.ibu_detail.tgl_persalinan ?? null : null,
          golongan_darah: input.ibu_detail.golongan_darah ?? null
        });
      }
    } else {
      this.balitaDetails.delete(id);
      this.ibuDetails.delete(id);
    }
    this.addAuditLog(userId, "UPDATE_SASARAN", "sasaran", id);
    return this.hydrateSasaran(updated);
  }
  deleteSasaran(userId, id) {
    const existing = this.sasaran.get(id);
    if (!existing) {
      throw new Error("NOT_FOUND");
    }
    const snapshot = this.hydrateSasaran(existing);
    const linkedParentIds = Array.from(
      new Set(
        this.parentLinks.filter((l) => l.sasaran_id === id).map((l) => l.user_id)
      )
    );
    this.sasaran.delete(id);
    this.balitaDetails.delete(id);
    this.ibuDetails.delete(id);
    this.parentLinks = this.parentLinks.filter((l) => l.sasaran_id !== id);
    for (const parentUserId of linkedParentIds) {
      const parentUser = this.users.get(parentUserId);
      if (parentUser && parentUser.role === "orang_tua") {
        const stillHasLinks = this.parentLinks.some((l) => l.user_id === parentUserId);
        if (!stillHasLinks) {
          this.users.delete(parentUserId);
          this.addAuditLog(userId, "DELETE_ORPHAN_PARENT_ACCOUNT", "profiles", parentUserId);
        }
      }
    }
    for (const [kId, k] of this.kunjungan.entries()) {
      if (k.sasaran_id === id) {
        this.kunjungan.delete(kId);
        this.pengukuran.delete(kId);
        this.hasilGizi.delete(kId);
        this.pemeriksaanIbu.delete(kId);
        this.konselingMeja4.delete(kId);
      }
    }
    for (const [imId, im] of this.imunisasiRiwayat.entries()) {
      if (im.sasaran_id === id) {
        this.imunisasiRiwayat.delete(imId);
      }
    }
    for (const [vitId, vit] of this.vitaminRiwayat.entries()) {
      if (vit.sasaran_id === id) {
        this.vitaminRiwayat.delete(vitId);
      }
    }
    for (const [perId, per] of this.peringatan.entries()) {
      if (per.sasaran_id === id) {
        this.peringatan.delete(perId);
      }
    }
    this.addAuditLog(userId, "DELETE_SASARAN", "sasaran", id);
    return snapshot;
  }
  setSasaranStatus(userId, id, status_aktif) {
    if (!status_aktif) {
      return this.deleteSasaran(userId, id);
    }
    const existing = this.sasaran.get(id);
    if (!existing) {
      throw new Error("NOT_FOUND");
    }
    const updated = {
      ...existing,
      status_aktif: true,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.sasaran.set(id, updated);
    this.addAuditLog(userId, "ACTIVATE_SASARAN", "sasaran", id);
    return this.hydrateSasaran(updated);
  }
  importSasaranBatch(userId, items) {
    const errors = [];
    let insertedCount = 0;
    items.forEach((item, index) => {
      try {
        this.createSasaran(userId, {
          kategori: item.kategori,
          nik: item.nik,
          nama: item.nama,
          jenis_kelamin: item.jenis_kelamin,
          tgl_lahir: item.tgl_lahir,
          alamat: item.alamat,
          rt: item.rt,
          rw: item.rw,
          no_hp: item.no_hp || "",
          status_aktif: true,
          buat_akun_ortu: false,
          balita_detail: item.kategori === "balita" ? {
            nama_ibu: item.nama_ibu,
            nama_ayah: item.nama_ayah || "",
            no_kk: item.no_kk || "",
            anak_ke: item.anak_ke ?? null,
            bb_lahir_kg: item.bb_lahir_kg ?? null,
            pb_lahir_cm: item.pb_lahir_cm ?? null,
            punya_kms: item.punya_kms ?? true
          } : null,
          ibu_detail: null
        });
        insertedCount += 1;
      } catch (err) {
        errors.push({
          row: index + 1,
          nik: item.nik,
          message: err instanceof Error && err.message === "DUPLICATE_NIK" ? "NIK sudah terdaftar di database" : "Gagal menyimpan baris ini"
        });
      }
    });
    return { insertedCount, errors };
  }
  createOrLinkParentAccount(staffUserId, input) {
    const child = this.sasaran.get(input.sasaran_id);
    if (!child) {
      throw new Error("SASARAN_NOT_FOUND");
    }
    const normalizedPhone = normalizePhoneNumber(input.no_hp);
    const syntheticEmail = buildParentSyntheticEmail(normalizedPhone);
    if (!child.no_hp) {
      child.no_hp = normalizedPhone;
      child.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    }
    let existingParent;
    for (const u of this.users.values()) {
      if (u.no_hp === normalizedPhone || u.email?.toLowerCase() === syntheticEmail) {
        if (u.role !== "orang_tua") {
          throw new Error("PHONE_USED_BY_STAFF");
        }
        existingParent = u;
        break;
      }
    }
    if (existingParent) {
      const hasAnyActiveChild = this.parentLinks.some(
        (pl) => pl.user_id === existingParent.id && Boolean(this.sasaran.get(pl.sasaran_id)?.status_aktif)
      );
      if (!hasAnyActiveChild) {
        this.parentLinks = this.parentLinks.filter((pl) => pl.user_id !== existingParent.id);
        this.users.delete(existingParent.id);
        existingParent = void 0;
      } else {
        const alreadyLinked = this.parentLinks.some(
          (pl) => pl.user_id === existingParent.id && pl.sasaran_id === child.id
        );
        if (!alreadyLinked) {
          this.parentLinks.push({ user_id: existingParent.id, sasaran_id: child.id });
        }
        this.addAuditLog(staffUserId, "LINK_PARENT_ACCOUNT", "parent_links", child.id);
        return {
          user_id: existingParent.id,
          nama: existingParent.nama,
          no_hp: normalizedPhone,
          sasaran_id: child.id,
          sasaran_nama: child.nama,
          sudah_ada_sebelumnya: true,
          pin_awal: null
        };
      }
    }
    const pinAwal = crypto2.randomInt(1e5, 1e6).toString();
    const newParentId = crypto2.randomUUID();
    const newParent = {
      id: newParentId,
      nama: input.nama_orang_tua,
      email: syntheticEmail,
      no_hp: normalizedPhone,
      role: "orang_tua",
      must_change_password: true,
      aktif: true,
      passwordHash: hashPasswordScrypt(pinAwal)
    };
    this.users.set(newParentId, newParent);
    this.parentLinks.push({ user_id: newParentId, sasaran_id: child.id });
    this.addAuditLog(staffUserId, "CREATE_PARENT_ACCOUNT", "profiles", newParentId);
    return {
      user_id: newParentId,
      nama: newParent.nama,
      no_hp: normalizedPhone,
      sasaran_id: child.id,
      sasaran_nama: child.nama,
      sudah_ada_sebelumnya: false,
      pin_awal: pinAwal
    };
  }
  // ==========================================================================
  // SESI POSYANDU & MEJA 1 (FASE 3)
  // ==========================================================================
  getSesiOverview() {
    const allSessions = Array.from(this.sesiPosyandu.values()).sort(
      (a, b) => b.tanggal.localeCompare(a.tanggal)
    );
    const activeSession = allSessions.find((s) => s.status === "dibuka") ?? null;
    const totalSasaranAktif = Array.from(this.sasaran.values()).filter((s) => s.status_aktif).length;
    const visits = activeSession ? Array.from(this.kunjungan.values()).filter((k) => k.sesi_id === activeSession.id).sort((a, b) => b.waktu_hadir.localeCompare(a.waktu_hadir)).map((k) => {
      const s = this.sasaran.get(k.sasaran_id);
      const balita = this.balitaDetails.get(k.sasaran_id);
      return {
        id: k.id,
        sesi_id: k.sesi_id,
        sasaran_id: k.sasaran_id,
        waktu_hadir: k.waktu_hadir,
        selesai_meja5: k.selesai_meja5,
        sudah_ditimbang: k.sudah_ditimbang,
        sudah_dicatat_kms: k.sudah_dicatat_kms,
        sudah_konseling: k.sudah_konseling,
        sudah_meja5: k.selesai_meja5,
        sasaran: {
          id: s.id,
          kategori: s.kategori,
          nik: s.nik,
          nama: s.nama,
          jenis_kelamin: s.jenis_kelamin,
          tgl_lahir: s.tgl_lahir,
          rt: s.rt,
          rw: s.rw,
          nama_ibu: balita?.nama_ibu ?? null
        }
      };
    }) : [];
    return {
      activeSession,
      recentSessions: allSessions.slice(0, 10),
      totalSasaranAktif,
      visits
    };
  }
  bukaSesi(userId, tanggal, keterangan) {
    for (const s of this.sesiPosyandu.values()) {
      if (s.status === "dibuka") {
        throw new Error("ACTIVE_SESSION_EXISTS");
      }
      if (s.tanggal === tanggal) {
        throw new Error("DUPLICATE_DATE");
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const newSession = {
      id: crypto2.randomUUID(),
      tanggal,
      status: "dibuka",
      keterangan,
      created_at: now,
      updated_at: now
    };
    this.sesiPosyandu.set(newSession.id, newSession);
    this.addAuditLog(userId, "OPEN_SESI", "sesi_posyandu", newSession.id);
    return newSession;
  }
  tutupSesi(userId, sesiId) {
    const existing = this.sesiPosyandu.get(sesiId);
    if (!existing) {
      throw new Error("NOT_FOUND");
    }
    const updated = {
      ...existing,
      status: "ditutup",
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.sesiPosyandu.set(sesiId, updated);
    this.addAuditLog(userId, "CLOSE_SESI", "sesi_posyandu", sesiId);
    return updated;
  }
  daftarHadir(userId, sesiId, sasaranId) {
    const sesi = this.sesiPosyandu.get(sesiId);
    if (!sesi || sesi.status !== "dibuka") {
      throw new Error("NO_ACTIVE_SESSION");
    }
    const sasaran = this.sasaran.get(sasaranId);
    if (!sasaran || !sasaran.status_aktif) {
      throw new Error("SASARAN_NOT_ACTIVE");
    }
    for (const k of this.kunjungan.values()) {
      if (k.sesi_id === sesiId && k.sasaran_id === sasaranId) {
        throw new Error("ALREADY_REGISTERED");
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const visit = {
      id: crypto2.randomUUID(),
      sesi_id: sesiId,
      sasaran_id: sasaranId,
      waktu_hadir: now,
      selesai_meja5: false,
      sudah_ditimbang: false,
      sudah_dicatat_kms: false,
      sudah_konseling: false
    };
    this.kunjungan.set(visit.id, visit);
    this.addAuditLog(userId, "REGISTER_MEJA1", "kunjungan", visit.id);
    const balita = this.balitaDetails.get(sasaranId);
    return {
      ...visit,
      sudah_meja5: false,
      sasaran: {
        id: sasaran.id,
        kategori: sasaran.kategori,
        nik: sasaran.nik,
        nama: sasaran.nama,
        jenis_kelamin: sasaran.jenis_kelamin,
        tgl_lahir: sasaran.tgl_lahir,
        rt: sasaran.rt,
        rw: sasaran.rw,
        nama_ibu: balita?.nama_ibu ?? null
      }
    };
  }
  batalHadir(userId, kunjunganId) {
    const visit = this.kunjungan.get(kunjunganId);
    if (!visit) {
      throw new Error("NOT_FOUND");
    }
    const sesi = this.sesiPosyandu.get(visit.sesi_id);
    if (!sesi || sesi.status !== "dibuka") {
      throw new Error("SESSION_CLOSED");
    }
    if (visit.sudah_ditimbang) {
      throw new Error("ALREADY_WEIGHED");
    }
    this.kunjungan.delete(kunjunganId);
    this.addAuditLog(userId, "CANCEL_MEJA1", "kunjungan", kunjunganId);
  }
  // ==========================================================================
  // MEJA 2: PENIMBANGAN, HASIL GIZI & REFERENSI (FASE 4)
  // ==========================================================================
  getPreviousBalitaMeasurement(sasaranId, currentSesiTanggal) {
    const candidates = [];
    for (const k of this.kunjungan.values()) {
      if (k.sasaran_id !== sasaranId) continue;
      const sesi = this.sesiPosyandu.get(k.sesi_id);
      if (!sesi || sesi.tanggal >= currentSesiTanggal) continue;
      const p = this.pengukuran.get(k.id);
      if (!p || p.bb_kg === null) continue;
      const hg = this.hasilGizi.get(k.id);
      candidates.push({
        tanggal: sesi.tanggal,
        bb_kg: p.bb_kg,
        tb_cm: p.tb_cm,
        status_nt: hg?.status_nt ?? null
      });
    }
    candidates.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return candidates[0] ?? null;
  }
  getMeja2Overview() {
    const activeSession = Array.from(this.sesiPosyandu.values()).find((s) => s.status === "dibuka") ?? null;
    if (!activeSession) {
      return {
        activeSession: null,
        whoLmsCount: this.whoLms.length,
        queue: []
      };
    }
    const visits = Array.from(this.kunjungan.values()).filter((k) => k.sesi_id === activeSession.id).sort((a, b) => a.waktu_hadir.localeCompare(b.waktu_hadir));
    const queue = visits.map((k) => {
      const s = this.sasaran.get(k.sasaran_id);
      const balita = this.balitaDetails.get(k.sasaran_id);
      const umur = hitungUmurBulan(s.tgl_lahir, activeSession.tanggal);
      const kbmKey = Math.min(60, Math.max(0, umur.bulanPenuh));
      const kbmGram = s.kategori === "balita" ? this.kbmRules.get(kbmKey) ?? 200 : null;
      return {
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        waktu_hadir: k.waktu_hadir,
        umur_bulan: umur.bulanPenuh,
        kbm_gram: kbmGram,
        sasaran: {
          id: s.id,
          kategori: s.kategori,
          nik: s.nik,
          nama: s.nama,
          jenis_kelamin: s.jenis_kelamin,
          tgl_lahir: s.tgl_lahir,
          rt: s.rt,
          rw: s.rw,
          nama_ibu: balita?.nama_ibu ?? null
        },
        previousMeasurement: s.kategori === "balita" ? this.getPreviousBalitaMeasurement(s.id, activeSession.tanggal) : null,
        currentMeasurement: this.pengukuran.get(k.id) ?? null,
        currentHasilGizi: this.hasilGizi.get(k.id) ?? null
      };
    });
    return {
      activeSession,
      whoLmsCount: this.whoLms.length,
      queue
    };
  }
  upsertPengukuran(userId, input) {
    const visit = this.kunjungan.get(input.kunjungan_id);
    if (!visit) {
      throw new Error("KUNJUNGAN_NOT_FOUND");
    }
    const sesi = this.sesiPosyandu.get(visit.sesi_id);
    if (!sesi || sesi.status !== "dibuka") {
      throw new Error("SESSION_CLOSED");
    }
    const sasaran = this.sasaran.get(visit.sasaran_id);
    if (!sasaran) {
      throw new Error("SASARAN_NOT_FOUND");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const existing = this.pengukuran.get(visit.id);
    const savedMeasurement = {
      id: existing?.id ?? crypto2.randomUUID(),
      kunjungan_id: visit.id,
      bb_kg: input.bb_kg ?? null,
      tb_cm: input.tb_cm ?? null,
      cara_ukur: input.cara_ukur ?? null,
      lingkar_kepala_cm: input.lingkar_kepala_cm ?? null,
      lila_cm: input.lila_cm ?? null,
      tekanan_darah_sistol: input.tekanan_darah_sistol ?? null,
      tekanan_darah_diastol: input.tekanan_darah_diastol ?? null,
      gula_darah: input.gula_darah ?? null,
      tfu_cm: input.tfu_cm ?? null,
      djj: input.djj ?? null,
      catatan: input.catatan ?? "",
      created_at: existing?.created_at ?? now,
      updated_at: now
    };
    this.pengukuran.set(visit.id, savedMeasurement);
    visit.sudah_ditimbang = true;
    let savedHasil = null;
    if (sasaran.kategori === "balita") {
      const { bulanPenuh } = hitungUmurBulan(sasaran.tgl_lahir, sesi.tanggal);
      const lmsGender = this.whoLms.filter((r) => r.jenis_kelamin === sasaran.jenis_kelamin);
      let z_bbu = null;
      let z_tbu = null;
      let z_bbtb = null;
      if (lmsGender.length > 0 && savedMeasurement.bb_kg !== null) {
        const bbuLms = interpolasiLms(
          lmsGender.filter((r) => r.indikator === "bbu" && r.acuan === "umur_bulan"),
          bulanPenuh
        );
        if (bbuLms) z_bbu = hitungZScoreLMS(savedMeasurement.bb_kg, bbuLms);
      }
      if (lmsGender.length > 0 && savedMeasurement.tb_cm !== null) {
        const tbAdj = sesuaikanTinggiUntukLms(
          savedMeasurement.tb_cm,
          bulanPenuh,
          savedMeasurement.cara_ukur
        );
        const tbuLms = interpolasiLms(
          lmsGender.filter((r) => r.indikator === "tbu" && r.acuan === "umur_bulan"),
          bulanPenuh
        );
        if (tbuLms) z_tbu = hitungZScoreLMS(tbAdj, tbuLms);
        if (savedMeasurement.bb_kg !== null) {
          const bbtbLms = interpolasiLms(
            lmsGender.filter((r) => r.indikator === "bbtb" && r.acuan === "tinggi_cm"),
            tbAdj
          );
          if (bbtbLms) z_bbtb = hitungZScoreLMS(savedMeasurement.bb_kg, bbtbLms);
        }
      }
      const prev = this.getPreviousBalitaMeasurement(sasaran.id, sesi.tanggal);
      const kbmKey = Math.min(60, Math.max(0, bulanPenuh));
      const kbmGram = this.kbmRules.get(kbmKey) ?? 200;
      const nt = savedMeasurement.bb_kg !== null ? evaluasiStatusNT({
        bbSekarangKg: savedMeasurement.bb_kg,
        tanggalSekarang: sesi.tanggal,
        umurBulanSekarang: bulanPenuh,
        kbmGram,
        pengukuranSebelumnya: prev
      }) : null;
      const existingHg = this.hasilGizi.get(visit.id);
      savedHasil = {
        id: existingHg?.id ?? crypto2.randomUUID(),
        kunjungan_id: visit.id,
        umur_bulan: bulanPenuh,
        z_bbu,
        z_tbu,
        z_bbtb,
        status_bbu: klasifikasiBBU(z_bbu),
        status_tbu: klasifikasiTBU(z_tbu),
        status_bbtb: klasifikasiBBTB(z_bbtb),
        kenaikan_bb_gram: nt?.kenaikan_bb_gram ?? null,
        status_nt: nt?.status_nt ?? null,
        flag_2t: nt?.flag_2t ?? false,
        flag_bgm: isBGM(z_bbu),
        dihitung_at: now
      };
      this.hasilGizi.set(visit.id, savedHasil);
      visit.sudah_dicatat_kms = true;
    }
    this.addAuditLog(userId, "RECORD_PENGUKURAN", "pengukuran", savedMeasurement.id);
    return {
      pengukuran: savedMeasurement,
      hasilGizi: savedHasil,
      whoLmsMissing: this.whoLms.length === 0
    };
  }
  isParentLinkedToSasaran(userId, sasaranId) {
    return this.parentLinks.some((pl) => pl.user_id === userId && pl.sasaran_id === sasaranId);
  }
  computeBalitaZScores(lmsGender, umurBulan, bbKg, tbCm, caraUkur) {
    let z_bbu = null;
    let z_tbu = null;
    let z_bbtb = null;
    if (lmsGender.length > 0 && bbKg !== null) {
      const bbuLms = interpolasiLms(
        lmsGender.filter((r) => r.indikator === "bbu" && r.acuan === "umur_bulan"),
        umurBulan
      );
      if (bbuLms) z_bbu = hitungZScoreLMS(bbKg, bbuLms);
    }
    if (lmsGender.length > 0 && tbCm !== null) {
      const tbAdj = sesuaikanTinggiUntukLms(tbCm, umurBulan, caraUkur);
      const tbuLms = interpolasiLms(
        lmsGender.filter((r) => r.indikator === "tbu" && r.acuan === "umur_bulan"),
        umurBulan
      );
      if (tbuLms) z_tbu = hitungZScoreLMS(tbAdj, tbuLms);
      if (bbKg !== null) {
        const bbtbLms = interpolasiLms(
          lmsGender.filter((r) => r.indikator === "bbtb" && r.acuan === "tinggi_cm"),
          tbAdj
        );
        if (bbtbLms) z_bbtb = hitungZScoreLMS(bbKg, bbtbLms);
      }
    }
    return {
      z_bbu,
      z_tbu,
      z_bbtb,
      status_bbu: klasifikasiBBU(z_bbu),
      status_tbu: klasifikasiTBU(z_tbu),
      status_bbtb: klasifikasiBBTB(z_bbtb),
      flag_bgm: isBGM(z_bbu)
    };
  }
  getKmsDetail(sasaranId) {
    const raw = this.sasaran.get(sasaranId);
    if (!raw || raw.kategori !== "balita") {
      throw new Error("NOT_FOUND");
    }
    const child = this.hydrateSasaran(raw);
    const lmsGender = this.whoLms.filter((r) => r.jenis_kelamin === child.jenis_kelamin);
    const history = [];
    for (const k of this.kunjungan.values()) {
      if (k.sasaran_id !== sasaranId) continue;
      const sesi = this.sesiPosyandu.get(k.sesi_id);
      const peng = this.pengukuran.get(k.id);
      if (!sesi || !peng) continue;
      const hg = this.hasilGizi.get(k.id);
      const umurBulan = hg?.umur_bulan ?? hitungUmurBulan(child.tgl_lahir, sesi.tanggal).bulanPenuh;
      const kbmKey = Math.min(60, Math.max(0, umurBulan));
      const fallbackZ = lmsGender.length > 0 && (peng.bb_kg !== null && hg?.z_bbu == null || peng.tb_cm !== null && (hg?.z_tbu == null || peng.bb_kg !== null && hg?.z_bbtb == null)) ? this.computeBalitaZScores(lmsGender, umurBulan, peng.bb_kg, peng.tb_cm, peng.cara_ukur) : null;
      const z_bbu = hg?.z_bbu ?? fallbackZ?.z_bbu ?? null;
      const z_tbu = hg?.z_tbu ?? fallbackZ?.z_tbu ?? null;
      const z_bbtb = hg?.z_bbtb ?? fallbackZ?.z_bbtb ?? null;
      history.push({
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        tanggal: sesi.tanggal,
        umur_bulan: umurBulan,
        bb_kg: peng.bb_kg,
        tb_cm: peng.tb_cm,
        cara_ukur: peng.cara_ukur,
        lingkar_kepala_cm: peng.lingkar_kepala_cm,
        lila_cm: peng.lila_cm,
        catatan: peng.catatan,
        kbm_gram: this.kbmRules.get(kbmKey) ?? 200,
        z_bbu,
        z_tbu,
        z_bbtb,
        status_bbu: hg?.status_bbu ?? (z_bbu !== null ? klasifikasiBBU(z_bbu) : null),
        status_tbu: hg?.status_tbu ?? (z_tbu !== null ? klasifikasiTBU(z_tbu) : null),
        status_bbtb: hg?.status_bbtb ?? (z_bbtb !== null ? klasifikasiBBTB(z_bbtb) : null),
        kenaikan_bb_gram: hg?.kenaikan_bb_gram ?? null,
        status_nt: hg?.status_nt ?? null,
        flag_2t: hg?.flag_2t ?? false,
        flag_bgm: (hg?.flag_bgm ?? false) || isBGM(z_bbu)
      });
    }
    history.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    return {
      child,
      whoLmsCount: lmsGender.length,
      lmsBands: {
        bbu: hitungKurvaReferensiLms(
          lmsGender.filter((r) => r.indikator === "bbu" && r.acuan === "umur_bulan")
        ),
        tbu: hitungKurvaReferensiLms(
          lmsGender.filter((r) => r.indikator === "tbu" && r.acuan === "umur_bulan")
        ),
        bbtb: hitungKurvaReferensiLms(
          lmsGender.filter((r) => r.indikator === "bbtb" && r.acuan === "tinggi_cm")
        )
      },
      history
    };
  }
  getReferensiStatus() {
    const kbmRules = Array.from(this.kbmRules.entries()).map(([umur_bulan, kbm_gram]) => ({ umur_bulan, kbm_gram })).sort((a, b) => a.umur_bulan - b.umur_bulan);
    const whoLmsBreakdown = {
      bbu_L: 0,
      bbu_P: 0,
      tbu_L: 0,
      tbu_P: 0,
      bbtb_L: 0,
      bbtb_P: 0
    };
    for (const r of this.whoLms) {
      const key = `${r.indikator}_${r.jenis_kelamin}`;
      if (key in whoLmsBreakdown) {
        whoLmsBreakdown[key] += 1;
      }
    }
    return {
      whoLmsCount: this.whoLms.length,
      whoLmsBreakdown,
      kbmRules,
      imunisasiCount: this.imunisasiMaster.size
    };
  }
  // ==========================================================================
  // MEJA 5 & IMUNISASI (FASE 6)
  // ==========================================================================
  getMeja5Overview() {
    const master = Array.from(this.imunisasiMaster.values()).sort((a, b) => a.urutan - b.urutan);
    const activeSession = Array.from(this.sesiPosyandu.values()).find((s) => s.status === "dibuka") ?? null;
    if (!activeSession) {
      return { activeSession: null, imunisasiMaster: master, queue: [] };
    }
    const visits = Array.from(this.kunjungan.values()).filter((k) => k.sesi_id === activeSession.id).sort((a, b) => a.waktu_hadir.localeCompare(b.waktu_hadir));
    const queue = visits.map((k) => {
      const s = this.sasaran.get(k.sasaran_id);
      const balita = this.balitaDetails.get(k.sasaran_id);
      const umur = hitungUmurBulan(s.tgl_lahir, activeSession.tanggal);
      const imHistory = Array.from(this.imunisasiRiwayat.values()).filter((r) => r.sasaran_id === s.id).sort((a, b) => b.tanggal_diberikan.localeCompare(a.tanggal_diberikan));
      const vitHistory = Array.from(this.vitaminRiwayat.values()).filter((r) => r.sasaran_id === s.id).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      return {
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        waktu_hadir: k.waktu_hadir,
        selesai_meja5: k.selesai_meja5,
        umur_bulan: umur.bulanPenuh,
        sasaran: {
          id: s.id,
          kategori: s.kategori,
          nik: s.nik,
          nama: s.nama,
          jenis_kelamin: s.jenis_kelamin,
          tgl_lahir: s.tgl_lahir,
          rt: s.rt,
          rw: s.rw,
          nama_ibu: balita?.nama_ibu ?? null
        },
        pengukuran: this.pengukuran.get(k.id) ?? null,
        hasilGizi: this.hasilGizi.get(k.id) ?? null,
        imunisasiRiwayat: imHistory,
        vitaminRiwayat: vitHistory,
        pemeriksaanIbu: this.pemeriksaanIbu.get(k.id) ?? null
      };
    });
    return { activeSession, imunisasiMaster: master, queue };
  }
  catatImunisasi(userId, role, input) {
    if (role !== "admin" && role !== "bidan") {
      throw new Error("FORBIDDEN");
    }
    const sasaran = this.sasaran.get(input.sasaran_id);
    if (!sasaran) throw new Error("SASARAN_NOT_FOUND");
    if (!this.imunisasiMaster.has(input.imunisasi_id)) throw new Error("IMUNISASI_NOT_FOUND");
    const record = {
      id: crypto2.randomUUID(),
      sasaran_id: input.sasaran_id,
      imunisasi_id: input.imunisasi_id,
      tanggal_diberikan: input.tanggal_diberikan,
      kunjungan_id: input.kunjungan_id ?? null,
      diberikan_oleh: userId,
      batch_no: input.batch_no || null
    };
    this.imunisasiRiwayat.set(record.id, record);
    if (input.kunjungan_id) {
      const k = this.kunjungan.get(input.kunjungan_id);
      if (k) k.selesai_meja5 = true;
    }
    this.addAuditLog(userId, "RECORD_IMUNISASI", "imunisasi_riwayat", record.id);
    return record;
  }
  hapusImunisasi(userId, role, id) {
    if (role !== "admin" && role !== "bidan") {
      throw new Error("FORBIDDEN");
    }
    if (!this.imunisasiRiwayat.has(id)) throw new Error("NOT_FOUND");
    this.imunisasiRiwayat.delete(id);
    this.addAuditLog(userId, "DELETE_IMUNISASI", "imunisasi_riwayat", id);
  }
  catatVitamin(userId, role, input) {
    if (role !== "admin" && role !== "bidan") {
      throw new Error("FORBIDDEN");
    }
    if (!this.sasaran.has(input.sasaran_id)) throw new Error("SASARAN_NOT_FOUND");
    const record = {
      id: crypto2.randomUUID(),
      sasaran_id: input.sasaran_id,
      jenis: input.jenis,
      tanggal: input.tanggal,
      kunjungan_id: input.kunjungan_id ?? null
    };
    this.vitaminRiwayat.set(record.id, record);
    if (input.kunjungan_id) {
      const k = this.kunjungan.get(input.kunjungan_id);
      if (k) k.selesai_meja5 = true;
    }
    this.addAuditLog(userId, "RECORD_VITAMIN", "vitamin_riwayat", record.id);
    return record;
  }
  hapusVitamin(userId, role, id) {
    if (role !== "admin" && role !== "bidan") {
      throw new Error("FORBIDDEN");
    }
    if (!this.vitaminRiwayat.has(id)) throw new Error("NOT_FOUND");
    this.vitaminRiwayat.delete(id);
    this.addAuditLog(userId, "DELETE_VITAMIN", "vitamin_riwayat", id);
  }
  catatPemeriksaanIbu(userId, role, input) {
    if (role !== "admin" && role !== "bidan") {
      throw new Error("FORBIDDEN");
    }
    const visit = this.kunjungan.get(input.kunjungan_id);
    if (!visit) throw new Error("KUNJUNGAN_NOT_FOUND");
    const existing = this.pemeriksaanIbu.get(visit.id);
    const record = {
      id: existing?.id ?? crypto2.randomUUID(),
      kunjungan_id: visit.id,
      jenis: input.jenis,
      data_hasil: input.data_hasil,
      tablet_fe_diberikan: input.tablet_fe_diberikan,
      rujukan: input.rujukan,
      tujuan_rujukan: input.tujuan_rujukan || "",
      created_at: existing?.created_at ?? (/* @__PURE__ */ new Date()).toISOString()
    };
    this.pemeriksaanIbu.set(visit.id, record);
    visit.selesai_meja5 = true;
    this.addAuditLog(userId, "RECORD_PEMERIKSAAN_IBU", "pemeriksaan_ibu", record.id);
    return record;
  }
  setSelesaiMeja5(userId, role, kunjunganId, selesai) {
    if (role !== "admin" && role !== "bidan") {
      throw new Error("FORBIDDEN");
    }
    const visit = this.kunjungan.get(kunjunganId);
    if (!visit) throw new Error("KUNJUNGAN_NOT_FOUND");
    visit.selesai_meja5 = selesai;
    this.addAuditLog(userId, "TOGGLE_SELESAI_MEJA5", "kunjungan", kunjunganId);
  }
  getImunisasiOverview() {
    const master = Array.from(this.imunisasiMaster.values()).sort((a, b) => a.urutan - b.urutan);
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const balitaList = Array.from(this.sasaran.values()).filter((s) => s.kategori === "balita" && s.status_aktif).sort((a, b) => a.nama.localeCompare(b.nama, "id")).map((s) => ({
      sasaran: this.hydrateSasaran(s),
      umur_bulan: hitungUmurBulan(s.tgl_lahir, today).bulanPenuh,
      riwayat: Array.from(this.imunisasiRiwayat.values()).filter((r) => r.sasaran_id === s.id).sort((a, b) => b.tanggal_diberikan.localeCompare(a.tanggal_diberikan))
    }));
    return { master, balitaList };
  }
  upsertImunisasiMaster(userId, input) {
    const id = input.id || crypto2.randomUUID();
    const record = {
      id,
      kode: input.kode.toUpperCase(),
      nama: input.nama,
      umur_min_bulan: input.umur_min_bulan,
      umur_maks_bulan: Math.max(input.umur_min_bulan, input.umur_maks_bulan),
      urutan: input.urutan,
      keterangan: input.keterangan ?? ""
    };
    this.imunisasiMaster.set(id, record);
    this.addAuditLog(userId, "UPSERT_IMUNISASI_MASTER", "imunisasi_master", id);
    return record;
  }
  importWhoLms(userId, rows) {
    const keyOf = (r) => `${r.indikator}|${r.jenis_kelamin}|${r.acuan}|${Math.round(r.nilai_acuan * 100) / 100}`;
    const map = /* @__PURE__ */ new Map();
    for (const existing of this.whoLms) {
      map.set(keyOf(existing), existing);
    }
    for (const row of rows) {
      map.set(keyOf(row), row);
    }
    this.whoLms = Array.from(map.values());
    let recalculatedCount = 0;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const k of this.kunjungan.values()) {
      const sasaran = this.sasaran.get(k.sasaran_id);
      const sesi = this.sesiPosyandu.get(k.sesi_id);
      const peng = this.pengukuran.get(k.id);
      if (!sasaran || sasaran.kategori !== "balita" || !sesi || !peng) continue;
      const lmsGender = this.whoLms.filter((r) => r.jenis_kelamin === sasaran.jenis_kelamin);
      const { bulanPenuh } = hitungUmurBulan(sasaran.tgl_lahir, sesi.tanggal);
      const computed = this.computeBalitaZScores(
        lmsGender,
        bulanPenuh,
        peng.bb_kg,
        peng.tb_cm,
        peng.cara_ukur
      );
      const existingHg = this.hasilGizi.get(k.id);
      const nextHg = {
        id: existingHg?.id ?? crypto2.randomUUID(),
        kunjungan_id: k.id,
        umur_bulan: existingHg?.umur_bulan ?? bulanPenuh,
        z_bbu: computed.z_bbu ?? existingHg?.z_bbu ?? null,
        z_tbu: computed.z_tbu ?? existingHg?.z_tbu ?? null,
        z_bbtb: computed.z_bbtb ?? existingHg?.z_bbtb ?? null,
        status_bbu: computed.status_bbu ?? existingHg?.status_bbu ?? null,
        status_tbu: computed.status_tbu ?? existingHg?.status_tbu ?? null,
        status_bbtb: computed.status_bbtb ?? existingHg?.status_bbtb ?? null,
        kenaikan_bb_gram: existingHg?.kenaikan_bb_gram ?? null,
        status_nt: existingHg?.status_nt ?? null,
        flag_2t: existingHg?.flag_2t ?? false,
        flag_bgm: computed.z_bbu !== null ? computed.flag_bgm : existingHg?.flag_bgm ?? false,
        dihitung_at: now
      };
      this.hasilGizi.set(k.id, nextHg);
      recalculatedCount += 1;
    }
    this.addAuditLog(userId, "IMPORT_WHO_LMS", "who_lms", null);
    return { importedCount: rows.length, recalculatedCount };
  }
  updateKbmRules(userId, rules) {
    for (const r of rules) {
      this.kbmRules.set(r.umur_bulan, r.kbm_gram);
    }
    this.addAuditLog(userId, "UPDATE_KBM_RULES", "kbm_rules", null);
    return this.getReferensiStatus().kbmRules;
  }
  // ==========================================================================
  // MEJA 4 KONSELING, ARTIKEL & PENGUMUMAN (FASE 7)
  // ==========================================================================
  getMeja4Overview() {
    const activeSession = Array.from(this.sesiPosyandu.values()).find((s) => s.status === "dibuka") ?? null;
    if (!activeSession) {
      return { activeSession: null, queue: [] };
    }
    const publishedArticles = Array.from(this.artikel.values()).filter((a) => a.terbit);
    const masterList = Array.from(this.imunisasiMaster.values()).sort((a, b) => a.urutan - b.urutan);
    const visits = Array.from(this.kunjungan.values()).filter((k) => k.sesi_id === activeSession.id).sort((a, b) => a.waktu_hadir.localeCompare(b.waktu_hadir));
    const queue = visits.map((k) => {
      const s = this.sasaran.get(k.sasaran_id);
      const balita = this.balitaDetails.get(k.sasaran_id);
      const umur = hitungUmurBulan(s.tgl_lahir, activeSession.tanggal);
      const peng = this.pengukuran.get(k.id) ?? null;
      const hg = this.hasilGizi.get(k.id) ?? null;
      let adaImunisasiTerlewatAtauDue = false;
      if (s.kategori === "balita") {
        const imRiw = Array.from(this.imunisasiRiwayat.values()).filter(
          (r) => r.sasaran_id === s.id
        );
        const ev = evaluasiStatusImunisasi(umur.bulanPenuh, masterList, imRiw);
        adaImunisasiTerlewatAtauDue = ev.some(
          (e) => e.status === "terlewat" || e.status === "direkomendasikan_sekarang"
        );
      }
      const { alasanRekomendasi, rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
        kategoriSasaran: s.kategori,
        umurBulan: umur.bulanPenuh,
        pengukuran: peng,
        hasilGizi: hg,
        adaImunisasiTerlewatAtauDue,
        artikelTerbit: publishedArticles
      });
      return {
        kunjungan_id: k.id,
        sesi_id: k.sesi_id,
        waktu_hadir: k.waktu_hadir,
        umur_bulan: umur.bulanPenuh,
        sasaran: {
          id: s.id,
          kategori: s.kategori,
          nik: s.nik,
          nama: s.nama,
          jenis_kelamin: s.jenis_kelamin,
          tgl_lahir: s.tgl_lahir,
          rt: s.rt,
          rw: s.rw,
          nama_ibu: balita?.nama_ibu ?? null
        },
        pengukuran: peng,
        hasilGizi: hg,
        konseling: this.konselingMeja4.get(k.id) ?? null,
        alasanRekomendasi,
        rekomendasiArtikel
      };
    });
    return { activeSession, queue };
  }
  upsertKonselingMeja4(userId, input) {
    const visit = this.kunjungan.get(input.kunjungan_id);
    if (!visit) throw new Error("KUNJUNGAN_NOT_FOUND");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const existing = this.konselingMeja4.get(visit.id);
    const record = {
      id: existing?.id ?? crypto2.randomUUID(),
      kunjungan_id: visit.id,
      topik: input.topik,
      catatan: input.catatan ?? "",
      rujukan: input.rujukan,
      tujuan_rujukan: input.rujukan ? input.tujuan_rujukan ?? "" : "",
      created_at: existing?.created_at ?? now,
      updated_at: now
    };
    this.konselingMeja4.set(visit.id, record);
    visit.sudah_konseling = true;
    this.addAuditLog(userId, "RECORD_KONSELING_MEJA4", "konseling_meja4", record.id);
    return record;
  }
  listArtikel(includeDrafts) {
    return Array.from(this.artikel.values()).filter((a) => includeDrafts || a.terbit).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }
  createArtikel(userId, role, input) {
    if (role !== "admin" && role !== "bidan") throw new Error("FORBIDDEN");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const baseSlug = input.slug || buatSlugArtikel(input.judul);
    let uniqueSlug = baseSlug;
    let counter = 2;
    while (Array.from(this.artikel.values()).some((a) => a.slug === uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }
    const record = {
      id: crypto2.randomUUID(),
      judul: input.judul,
      slug: uniqueSlug,
      kategori: input.kategori,
      isi: input.isi,
      gambar_url: input.gambar_url ?? null,
      terbit: input.terbit,
      created_at: now,
      updated_at: now
    };
    this.artikel.set(record.id, record);
    this.addAuditLog(userId, "CREATE_ARTIKEL", "artikel", record.id);
    return record;
  }
  updateArtikel(userId, role, id, input) {
    if (role !== "admin" && role !== "bidan") throw new Error("FORBIDDEN");
    const existing = this.artikel.get(id);
    if (!existing) throw new Error("NOT_FOUND");
    const baseSlug = input.slug || buatSlugArtikel(input.judul);
    let uniqueSlug = baseSlug;
    let counter = 2;
    while (Array.from(this.artikel.values()).some((a) => a.id !== id && a.slug === uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }
    const updated = {
      ...existing,
      judul: input.judul,
      slug: uniqueSlug,
      kategori: input.kategori,
      isi: input.isi,
      gambar_url: input.gambar_url ?? null,
      terbit: input.terbit,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.artikel.set(id, updated);
    this.addAuditLog(userId, "UPDATE_ARTIKEL", "artikel", id);
    return updated;
  }
  deleteArtikel(userId, role, id) {
    if (role !== "admin" && role !== "bidan") throw new Error("FORBIDDEN");
    if (!this.artikel.has(id)) throw new Error("NOT_FOUND");
    this.artikel.delete(id);
    this.addAuditLog(userId, "DELETE_ARTIKEL", "artikel", id);
  }
  listPengumuman() {
    return Array.from(this.pengumuman.values()).sort(
      (a, b) => b.created_at.localeCompare(a.created_at)
    );
  }
  createPengumuman(userId, input) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      id: crypto2.randomUUID(),
      judul: input.judul,
      isi: input.isi,
      jenis: input.jenis,
      tanggal_kegiatan: input.tanggal_kegiatan ?? null,
      tampil_sampai: input.tampil_sampai ?? null,
      created_at: now,
      updated_at: now
    };
    this.pengumuman.set(record.id, record);
    this.addAuditLog(userId, "CREATE_PENGUMUMAN", "pengumuman", record.id);
    return record;
  }
  updatePengumuman(userId, id, input) {
    const existing = this.pengumuman.get(id);
    if (!existing) throw new Error("NOT_FOUND");
    const updated = {
      ...existing,
      judul: input.judul,
      isi: input.isi,
      jenis: input.jenis,
      tanggal_kegiatan: input.tanggal_kegiatan ?? null,
      tampil_sampai: input.tampil_sampai ?? null,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.pengumuman.set(id, updated);
    this.addAuditLog(userId, "UPDATE_PENGUMUMAN", "pengumuman", id);
    return updated;
  }
  deletePengumuman(userId, id) {
    if (!this.pengumuman.has(id)) throw new Error("NOT_FOUND");
    this.pengumuman.delete(id);
    this.addAuditLog(userId, "DELETE_PENGUMUMAN", "pengumuman", id);
  }
  // ==========================================================================
  // PERINGATAN OTOMATIS, MANAJEMEN PENGGUNA & DASHBOARD (FASE 8)
  // ==========================================================================
  syncAndListPeringatan() {
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const allSessionsDesc = Array.from(this.sesiPosyandu.values()).map((s) => ({ id: s.id, tanggal: s.tanggal })).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    const imunMaster = Array.from(this.imunisasiMaster.values()).sort(
      (a, b) => a.urutan - b.urutan
    );
    const activeBalita = Array.from(this.sasaran.values()).filter(
      (s) => s.kategori === "balita" && s.status_aktif
    );
    for (const s of activeBalita) {
      const visits = Array.from(this.kunjungan.values()).filter((k) => k.sasaran_id === s.id);
      const attendedSessionIds = new Set(visits.map((v) => v.sesi_id));
      const weighedVisitsDesc = visits.map((v) => {
        const sesi = this.sesiPosyandu.get(v.sesi_id);
        const hg = this.hasilGizi.get(v.id);
        if (!sesi || !hg) return null;
        return {
          sesi_id: sesi.id,
          tanggal: sesi.tanggal,
          status_nt: hg.status_nt,
          flag_2t: hg.flag_2t,
          flag_bgm: hg.flag_bgm,
          z_bbu: hg.z_bbu,
          z_tbu: hg.z_tbu,
          z_bbtb: hg.z_bbtb
        };
      }).filter((x) => Boolean(x)).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      const imRiw = Array.from(this.imunisasiRiwayat.values()).filter(
        (r) => r.sasaran_id === s.id
      );
      const candidates = evaluasiPeringatanBalita({
        sasaran: {
          id: s.id,
          nama: s.nama,
          kategori: s.kategori,
          tgl_lahir: s.tgl_lahir,
          status_aktif: s.status_aktif
        },
        weighedVisitsDesc,
        attendedSessionIds,
        allSessionsDesc,
        imunisasiMaster: imunMaster,
        imunisasiRiwayat: imRiw,
        referenceDate: today
      });
      for (const c of candidates) {
        const existingOpen = Array.from(this.peringatan.values()).find(
          (p) => p.sasaran_id === c.sasaran_id && p.tipe === c.tipe && p.status === "baru"
        );
        if (existingOpen) {
          if (existingOpen.pesan !== c.pesan) {
            existingOpen.pesan = c.pesan;
            existingOpen.updated_at = now;
          }
          continue;
        }
        const recentlyHandledToday = Array.from(this.peringatan.values()).some(
          (p) => p.sasaran_id === c.sasaran_id && p.tipe === c.tipe && p.status === "ditangani" && p.updated_at.slice(0, 10) === today
        );
        if (recentlyHandledToday) continue;
        const id = crypto2.randomUUID();
        this.peringatan.set(id, {
          id,
          sasaran_id: c.sasaran_id,
          tipe: c.tipe,
          pesan: c.pesan,
          status: "baru",
          dibuat_oleh_sistem: true,
          ditangani_oleh: null,
          catatan_penanganan: "",
          created_at: now,
          updated_at: now
        });
      }
    }
    return Array.from(this.peringatan.values()).map((p) => {
      const s = this.sasaran.get(p.sasaran_id);
      const handler2 = p.ditangani_oleh ? this.users.get(p.ditangani_oleh) : null;
      return {
        ...p,
        sasaran_nama: s?.nama ?? "Sasaran",
        sasaran_kategori: s?.kategori,
        sasaran_rt: s?.rt,
        sasaran_rw: s?.rw,
        ditangani_oleh_nama: handler2?.nama ?? null
      };
    }).sort((a, b) => {
      if (a.status !== b.status) return a.status === "baru" ? -1 : 1;
      return b.created_at.localeCompare(a.created_at);
    });
  }
  updatePeringatanStatus(userId, id, status, catatanPenanganan) {
    const existing = this.peringatan.get(id);
    if (!existing) throw new Error("NOT_FOUND");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updated = {
      ...existing,
      status,
      ditangani_oleh: status === "ditangani" ? userId : null,
      catatan_penanganan: catatanPenanganan,
      updated_at: now
    };
    this.peringatan.set(id, updated);
    this.addAuditLog(userId, "HANDLE_PERINGATAN", "peringatan", id);
    return updated;
  }
  listManagedUsers() {
    return Array.from(this.users.values()).map((u) => {
      const linked = this.parentLinks.filter((pl) => pl.user_id === u.id).map((pl) => {
        const s = this.sasaran.get(pl.sasaran_id);
        return s ? { id: s.id, nama: s.nama } : null;
      }).filter((x) => Boolean(x));
      return {
        ...this.toPublicProfile(u),
        linked_children: linked
      };
    }).sort((a, b) => a.role.localeCompare(b.role) || a.nama.localeCompare(b.nama, "id"));
  }
  createManagedUser(adminId, input) {
    const normPhone = input.no_hp ? normalizePhoneNumber(input.no_hp) : null;
    const email = input.role === "orang_tua" ? buildParentSyntheticEmail(normPhone) : input.email.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email?.toLowerCase() === email) {
        throw new Error("EMAIL_EXISTS");
      }
      if (normPhone && u.no_hp && normalizePhoneNumber(u.no_hp) === normPhone) {
        throw new Error("PHONE_EXISTS");
      }
    }
    const generatedSecret = input.password && input.password.trim().length >= 6 ? input.password.trim() : input.role === "orang_tua" ? String(crypto2.randomInt(1e5, 999999)) : crypto2.randomBytes(5).toString("hex");
    const record = {
      id: crypto2.randomUUID(),
      nama: input.nama,
      role: input.role,
      no_hp: normPhone,
      email,
      must_change_password: input.must_change_password,
      aktif: true,
      passwordHash: hashPasswordScrypt(generatedSecret)
    };
    this.users.set(record.id, record);
    this.addAuditLog(adminId, "CREATE_USER", "profiles", record.id);
    return {
      user: this.toPublicProfile(record),
      temporarySecret: input.password?.trim() ? null : generatedSecret
    };
  }
  toggleUserStatus(adminId, targetId, aktif) {
    if (adminId === targetId && !aktif) {
      throw new Error("CANNOT_DEACTIVATE_SELF");
    }
    const existing = this.users.get(targetId);
    if (!existing) throw new Error("NOT_FOUND");
    existing.aktif = aktif;
    this.users.set(targetId, existing);
    this.addAuditLog(adminId, aktif ? "ACTIVATE_USER" : "DEACTIVATE_USER", "profiles", targetId);
    return this.toPublicProfile(existing);
  }
  resetUserPassword(adminId, targetId, newPassword) {
    const existing = this.users.get(targetId);
    if (!existing) throw new Error("NOT_FOUND");
    const secret = newPassword && newPassword.trim().length >= 6 ? newPassword.trim() : existing.role === "orang_tua" ? String(crypto2.randomInt(1e5, 999999)) : crypto2.randomBytes(5).toString("hex");
    existing.passwordHash = hashPasswordScrypt(secret);
    existing.must_change_password = true;
    this.users.set(targetId, existing);
    this.addAuditLog(adminId, "RESET_USER_PASSWORD", "profiles", targetId);
    return {
      user: this.toPublicProfile(existing),
      temporarySecret: secret
    };
  }
  getDashboardData() {
    const activeSession = Array.from(this.sesiPosyandu.values()).find((s) => s.status === "dibuka") ?? null;
    const allActiveSasaran = Array.from(this.sasaran.values()).filter((s) => s.status_aktif);
    const totalBalita = allActiveSasaran.filter((s) => s.kategori === "balita").length;
    const totalIbu = allActiveSasaran.filter(
      (s) => s.kategori === "ibu_hamil" || s.kategori === "ibu_nifas"
    ).length;
    const totalLansia = allActiveSasaran.filter((s) => s.kategori === "lansia").length;
    const sessionVisits = activeSession ? Array.from(this.kunjungan.values()).filter((k) => k.sesi_id === activeSession.id) : [];
    const alerts = this.syncAndListPeringatan();
    const recentBaru = alerts.filter((a) => a.status === "baru");
    const imunTerlewatSet = new Set(
      recentBaru.filter((a) => a.tipe === "imunisasi_terlewat").map((a) => a.sasaran_id)
    );
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const upcomingPengumuman = this.listPengumuman().filter((p) => !p.tampil_sampai || p.tampil_sampai >= today).slice(0, 3);
    return {
      activeSession,
      counts: {
        totalSasaranAktif: allActiveSasaran.length,
        totalBalita,
        totalIbu,
        totalLansia,
        hadirSesiIni: sessionVisits.length,
        sudahTimbangSesiIni: sessionVisits.filter((v) => v.sudah_ditimbang).length,
        sudahKonselingSesiIni: sessionVisits.filter((v) => v.sudah_konseling).length,
        selesaiMeja5SesiIni: sessionVisits.filter((v) => v.selesai_meja5).length,
        peringatanBaru: recentBaru.length,
        imunisasiTerlewatBalita: imunTerlewatSet.size,
        penggunaAktif: Array.from(this.users.values()).filter((u) => u.aktif).length,
        whoLmsCount: this.whoLms.length
      },
      recentPeringatan: recentBaru.slice(0, 6),
      upcomingPengumuman
    };
  }
  getLaporanSkdn(bulanRaw) {
    const bidan = Array.from(this.users.values()).find((u) => u.role === "bidan" && u.aktif) ?? Array.from(this.users.values()).find((u) => u.role === "admin" && u.aktif);
    const sasaranList = Array.from(this.sasaran.values()).map((s) => this.hydrateSasaran(s));
    const sesiList = Array.from(this.sesiPosyandu.values());
    const kunjunganList = Array.from(this.kunjungan.values()).map((k) => ({
      id: k.id,
      sesi_id: k.sesi_id,
      sasaran_id: k.sasaran_id,
      pengukuran: this.pengukuran.get(k.id) ?? null,
      hasilGizi: this.hasilGizi.get(k.id) ?? null,
      pemeriksaanIbu: this.pemeriksaanIbu.get(k.id) ?? null,
      konselingRujukan: Boolean(this.konselingMeja4.get(k.id)?.rujukan)
    }));
    return buildLaporanSkdn({
      bulan: bulanRaw || (/* @__PURE__ */ new Date()).toISOString().slice(0, 7),
      bidanNama: bidan?.nama || "Bidan Desa",
      sasaranList,
      sesiList,
      kunjunganList,
      imunisasiMaster: Array.from(this.imunisasiMaster.values()),
      imunisasiRiwayat: Array.from(this.imunisasiRiwayat.values()),
      vitaminRiwayat: Array.from(this.vitaminRiwayat.values())
    });
  }
  getParentPortalSummary(userId) {
    const linkedIds = new Set(
      this.parentLinks.filter((pl) => pl.user_id === userId).map((pl) => pl.sasaran_id)
    );
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const masterList = Array.from(this.imunisasiMaster.values()).sort(
      (a, b) => a.urutan - b.urutan
    );
    const masterMap = new Map(masterList.map((m) => [m.id, m]));
    const publishedArticles = this.listArtikel(false);
    const sesiMap = new Map(Array.from(this.sesiPosyandu.values()).map((s) => [s.id, s]));
    const children = [];
    for (const s of this.sasaran.values()) {
      if (!linkedIds.has(s.id) || s.kategori !== "balita") continue;
      const bd = this.balitaDetails.get(s.id);
      const umur = hitungUmurBulan(s.tgl_lahir, today);
      const childVisits = Array.from(this.kunjungan.values()).filter((k) => k.sasaran_id === s.id).map((k) => ({
        kunjungan: k,
        tanggal: sesiMap.get(k.sesi_id)?.tanggal ?? k.waktu_hadir.slice(0, 10)
      })).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      let latestMeasurement = null;
      let latestPengObj = null;
      let latestHgObj = null;
      for (const cv of childVisits) {
        const p = this.pengukuran.get(cv.kunjungan.id);
        if (p) {
          const hg = this.hasilGizi.get(cv.kunjungan.id) ?? null;
          latestPengObj = p;
          latestHgObj = hg;
          latestMeasurement = {
            tanggal: cv.tanggal,
            bb_kg: p.bb_kg,
            tb_cm: p.tb_cm,
            kenaikan_bb_gram: hg?.kenaikan_bb_gram ?? null,
            status_nt: hg?.status_nt ?? null,
            z_bbu: hg?.z_bbu ?? null,
            z_tbu: hg?.z_tbu ?? null,
            z_bbtb: hg?.z_bbtb ?? null,
            status_bbu: hg?.status_bbu ?? null,
            status_tbu: hg?.status_tbu ?? null,
            status_bbtb: hg?.status_bbtb ?? null,
            flag_2t: Boolean(hg?.flag_2t),
            flag_bgm: Boolean(hg?.flag_bgm)
          };
          break;
        }
      }
      let latestKonseling = null;
      for (const cv of childVisits) {
        const kons = this.konselingMeja4.get(cv.kunjungan.id);
        if (kons) {
          latestKonseling = {
            tanggal: cv.tanggal,
            topik: kons.topik,
            catatan: kons.catatan,
            rujukan: kons.rujukan,
            tujuan_rujukan: kons.tujuan_rujukan
          };
          break;
        }
      }
      const imRiw = Array.from(this.imunisasiRiwayat.values()).filter((r) => r.sasaran_id === s.id).sort((a, b) => b.tanggal_diberikan.localeCompare(a.tanggal_diberikan));
      const imEval = evaluasiStatusImunisasi(umur.bulanPenuh, masterList, imRiw);
      const terlewatList = imEval.filter((e) => e.status === "terlewat").map((e) => e.nama);
      const berikutnyaList = imEval.filter((e) => e.status === "direkomendasikan_sekarang").map((e) => e.nama);
      const sudahCount = imEval.filter((e) => e.status === "sudah_diberikan").length;
      const vitRiw = Array.from(this.vitaminRiwayat.values()).filter((v) => v.sasaran_id === s.id).sort((a, b) => b.tanggal.localeCompare(a.tanggal)).slice(0, 4).map((v) => ({ jenis: v.jenis, tanggal: v.tanggal }));
      const { rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
        kategoriSasaran: s.kategori,
        umurBulan: umur.bulanPenuh,
        pengukuran: latestPengObj,
        hasilGizi: latestHgObj,
        adaImunisasiTerlewatAtauDue: terlewatList.length > 0 || berikutnyaList.length > 0,
        artikelTerbit: publishedArticles
      });
      children.push({
        id: s.id,
        nama: s.nama,
        jenis_kelamin: s.jenis_kelamin,
        tgl_lahir: s.tgl_lahir,
        umur_bulan: umur.bulanPenuh,
        rt: s.rt,
        rw: s.rw,
        nama_ibu: bd?.nama_ibu ?? null,
        nik_masked: maskNik(s.nik),
        punya_kms: Boolean(bd?.punya_kms),
        latestMeasurement,
        latestKonseling,
        imunisasiSummary: {
          sudahCount,
          totalMaster: masterList.length,
          terlewatList,
          berikutnyaList,
          riwayatTerbaru: imRiw.slice(0, 5).map((r) => {
            const m = masterMap.get(r.imunisasi_id);
            return {
              kode: m?.kode ?? "-",
              nama: m?.nama ?? "Imunisasi",
              tanggal_diberikan: r.tanggal_diberikan
            };
          })
        },
        vitaminTerbaru: vitRiw,
        rekomendasiArtikel
      });
    }
    children.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    const activeSession = Array.from(this.sesiPosyandu.values()).find((s) => s.status === "dibuka") ?? null;
    return {
      children,
      activeSession,
      pengumuman: this.listPengumuman(),
      artikel: publishedArticles
    };
  }
  addAuditLog(userId, aksi, tabel, recordId) {
    this.auditLogs.unshift({
      id: crypto2.randomUUID(),
      user_id: userId,
      aksi,
      tabel,
      record_id: recordId,
      waktu: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
  }
  toPublicProfile(record) {
    const { passwordHash: _ignored, ...profile } = record;
    return profile;
  }
};
var previewStore = new PreviewMemoryStore();

// src/lib/supabase/server.ts
import { createClient } from "@supabase/supabase-js";
function normalizeSupabaseUrl(raw) {
  const cleaned = raw.trim().replace(/^["']|["']$/g, "");
  if (!cleaned) return "";
  try {
    const parsed = new URL(cleaned);
    return parsed.origin;
  } catch {
    return cleaned.replace(/\/+$/, "");
  }
}
function cleanSecret(raw) {
  return (raw || "").trim().replace(/^["']|["']$/g, "");
}
function getSupabaseEnv() {
  const rawUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = cleanSecret(
    process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  );
  const serviceRoleKey = cleanSecret(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  );
  return {
    url,
    anonKey,
    serviceRoleKey,
    isConfigured: Boolean(url && anonKey && serviceRoleKey)
  };
}
function createSupabaseAdminClient() {
  const { url, serviceRoleKey, isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    throw new Error("Supabase server environment variables are not configured.");
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}
function createSupabaseAnonServerClient() {
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) {
    throw new Error("Supabase URL / Anon Key are not configured.");
  }
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

// src/lib/validators/posyandu.ts
import { z as z3 } from "zod";
var posyanduSettingsSchema = z3.object({
  nama_posyandu: z3.string().trim().min(3, "Nama posyandu minimal 3 karakter").max(120, "Nama posyandu maksimal 120 karakter"),
  alamat: z3.string().trim().min(5, "Alamat lengkap wajib diisi").max(250, "Alamat maksimal 250 karakter"),
  desa: z3.string().trim().min(2, "Nama desa/kelurahan wajib diisi").max(100, "Nama desa maksimal 100 karakter"),
  kecamatan: z3.string().trim().min(2, "Nama kecamatan wajib diisi").max(100, "Nama kecamatan maksimal 100 karakter"),
  puskesmas_pembina: z3.string().trim().min(3, "Nama puskesmas pembina wajib diisi").max(120, "Nama puskesmas maksimal 120 karakter")
});

// src/lib/validators/sasaran.ts
import { z as z4 } from "zod";
var KATEGORI_SASARAN_VALUES = ["balita", "ibu_hamil", "ibu_nifas", "lansia"];
var nikSchema = z4.string().trim().regex(/^[0-9]{16}$/, "NIK harus tepat 16 digit angka");
var optionalPhoneSchema = z4.string().trim().optional().nullable().transform((v) => v ? v.trim() : "").refine(
  (v) => {
    if (!v) return true;
    const norm = normalizePhoneNumber(v);
    return /^08[0-9]{7,13}$/.test(norm);
  },
  { message: "Format nomor HP tidak valid (contoh: 081234567890)" }
);
var balitaDetailInputSchema = z4.object({
  nama_ibu: z4.string().trim().min(2, "Nama ibu wajib diisi (minimal 2 karakter)").max(120),
  nama_ayah: z4.string().trim().max(120).optional().default(""),
  no_kk: z4.string().trim().optional().default("").refine((v) => v === "" || /^[0-9]{16}$/.test(v), {
    message: "Nomor KK harus 16 digit angka atau dikosongkan"
  }),
  anak_ke: z4.union([z4.number().int().min(1).max(20), z4.nan(), z4.null()]).optional().transform((v) => typeof v === "number" && !Number.isNaN(v) ? v : null),
  bb_lahir_kg: z4.union([
    z4.number().min(0.5, "Berat lahir minimal 0,5 kg").max(7, "Berat lahir maksimal 7,0 kg"),
    z4.nan(),
    z4.null()
  ]).optional().transform((v) => typeof v === "number" && !Number.isNaN(v) ? v : null),
  pb_lahir_cm: z4.union([
    z4.number().min(30, "Panjang lahir minimal 30 cm").max(65, "Panjang lahir maksimal 65 cm"),
    z4.nan(),
    z4.null()
  ]).optional().transform((v) => typeof v === "number" && !Number.isNaN(v) ? v : null),
  punya_kms: z4.boolean().default(true)
});
var ibuDetailInputSchema = z4.object({
  hpht: z4.string().trim().optional().nullable().transform((v) => v ? v : null),
  hpl: z4.string().trim().optional().nullable().transform((v) => v ? v : null),
  gravida: z4.union([z4.number().int().min(1).max(20), z4.nan(), z4.null()]).optional().transform((v) => typeof v === "number" && !Number.isNaN(v) ? v : null),
  para: z4.union([z4.number().int().min(0).max(20), z4.nan(), z4.null()]).optional().transform((v) => typeof v === "number" && !Number.isNaN(v) ? v : null),
  tgl_persalinan: z4.string().trim().optional().nullable().transform((v) => v ? v : null),
  golongan_darah: z4.enum(["", "A", "B", "AB", "O"]).optional().nullable().transform((v) => v ? v : null)
});
var sasaranInputSchema = z4.object({
  kategori: z4.enum(KATEGORI_SASARAN_VALUES),
  nik: nikSchema,
  nama: z4.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(120),
  jenis_kelamin: z4.enum(["L", "P"]),
  tgl_lahir: z4.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal lahir harus berformat YYYY-MM-DD").refine((v) => {
    const d = /* @__PURE__ */ new Date(`${v}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return false;
    const today = /* @__PURE__ */ new Date();
    return d <= today && d.getUTCFullYear() >= 1915;
  }, "Tanggal lahir tidak valid atau berada di masa depan"),
  alamat: z4.string().trim().min(3, "Alamat minimal 3 karakter").max(250),
  rt: z4.string().trim().min(1, "RT wajib diisi").max(5),
  rw: z4.string().trim().min(1, "RW wajib diisi").max(5),
  no_hp: optionalPhoneSchema,
  status_aktif: z4.boolean().default(true),
  balita_detail: balitaDetailInputSchema.optional().nullable(),
  ibu_detail: ibuDetailInputSchema.optional().nullable(),
  buat_akun_ortu: z4.boolean().optional().default(false)
}).superRefine((val, ctx) => {
  if ((val.kategori === "ibu_hamil" || val.kategori === "ibu_nifas") && val.jenis_kelamin !== "P") {
    ctx.addIssue({
      code: z4.ZodIssueCode.custom,
      path: ["jenis_kelamin"],
      message: "Kategori ibu hamil/nifas harus berjenis kelamin Perempuan (P)"
    });
  }
  if (val.kategori === "balita" && !val.balita_detail) {
    ctx.addIssue({
      code: z4.ZodIssueCode.custom,
      path: ["balita_detail"],
      message: "Detail balita (minimal nama ibu) wajib diisi"
    });
  }
  if (val.buat_akun_ortu && val.kategori === "balita") {
    if (!val.no_hp || !/^08[0-9]{7,13}$/.test(normalizePhoneNumber(val.no_hp))) {
      ctx.addIssue({
        code: z4.ZodIssueCode.custom,
        path: ["no_hp"],
        message: "Nomor HP orang tua wajib diisi dengan benar untuk membuat akun"
      });
    }
  }
}).transform((val) => {
  if (val.kategori === "ibu_nifas" && val.ibu_detail) {
    return {
      ...val,
      ibu_detail: {
        ...val.ibu_detail,
        hpht: null,
        hpl: null
      }
    };
  }
  if (val.kategori === "ibu_hamil" && val.ibu_detail) {
    return {
      ...val,
      ibu_detail: {
        ...val.ibu_detail,
        tgl_persalinan: null
      }
    };
  }
  return val;
});
var createParentAccountSchema = z4.object({
  sasaran_id: z4.string().trim().min(1, "Sasaran balita wajib dipilih"),
  nama_orang_tua: z4.string().trim().min(2, "Nama orang tua minimal 2 karakter").max(120),
  no_hp: z4.string().trim().refine(
    (v) => /^08[0-9]{7,13}$/.test(normalizePhoneNumber(v)),
    "Format nomor HP tidak valid (contoh: 081234567890)"
  )
});
var sasaranImportItemSchema = z4.object({
  kategori: z4.enum(KATEGORI_SASARAN_VALUES),
  nik: nikSchema,
  nama: z4.string().trim().min(2, "Nama wajib diisi").max(120),
  jenis_kelamin: z4.enum(["L", "P"]),
  tgl_lahir: z4.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir harus YYYY-MM-DD"),
  alamat: z4.string().trim().min(2, "Alamat wajib diisi").max(250),
  rt: z4.string().trim().min(1, "RT wajib diisi").max(5),
  rw: z4.string().trim().min(1, "RW wajib diisi").max(5),
  no_hp: optionalPhoneSchema,
  nama_ibu: z4.string().trim().max(120).optional().default(""),
  nama_ayah: z4.string().trim().max(120).optional().default(""),
  no_kk: z4.string().trim().optional().default("").refine((v) => v === "" || /^[0-9]{16}$/.test(v), "No KK harus 16 digit atau kosong"),
  anak_ke: z4.number().int().min(1).max(20).nullable().optional().default(null),
  bb_lahir_kg: z4.number().min(0.5).max(7).nullable().optional().default(null),
  pb_lahir_cm: z4.number().min(30).max(65).nullable().optional().default(null),
  punya_kms: z4.boolean().optional().default(true)
}).superRefine((val, ctx) => {
  if ((val.kategori === "ibu_hamil" || val.kategori === "ibu_nifas") && val.jenis_kelamin !== "P") {
    ctx.addIssue({
      code: z4.ZodIssueCode.custom,
      path: ["jenis_kelamin"],
      message: "Ibu hamil/nifas harus berjenis kelamin P"
    });
  }
  if (val.kategori === "balita" && val.nama_ibu.trim().length < 2) {
    ctx.addIssue({
      code: z4.ZodIssueCode.custom,
      path: ["nama_ibu"],
      message: "Nama ibu wajib diisi untuk sasaran balita"
    });
  }
});

// src/lib/validators/sesi.ts
import { z as z5 } from "zod";
var bukaSesiSchema = z5.object({
  tanggal: z5.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal sesi harus berformat YYYY-MM-DD"),
  keterangan: z5.string().trim().max(250, "Keterangan maksimal 250 karakter").optional().default("")
});
var daftarHadirSchema = z5.object({
  sesi_id: z5.string().trim().min(1, "Sesi Posyandu wajib dipilih"),
  sasaran_id: z5.string().trim().min(1, "Sasaran wajib dipilih")
});

// src/lib/validators/pengukuran.ts
import { z as z6 } from "zod";
var optionalNumber = (min, max, label) => z6.preprocess(
  (val) => {
    if (val === "" || val === null || val === void 0 || Number.isNaN(val)) {
      return null;
    }
    return typeof val === "string" ? Number(val) : val;
  },
  z6.number({ message: `${label} harus berupa angka` }).min(min, `${label} minimal ${min}`).max(max, `${label} maksimal ${max}`).nullable()
);
var pengukuranInputSchema = z6.object({
  kunjungan_id: z6.string().trim().min(1, "Kunjungan wajib dipilih"),
  bb_kg: optionalNumber(0.5, 200, "Berat badan (kg)"),
  tb_cm: optionalNumber(30, 220, "Tinggi/panjang badan (cm)"),
  cara_ukur: z6.enum(["berbaring", "berdiri"]).nullable().optional().default(null),
  lingkar_kepala_cm: optionalNumber(20, 65, "Lingkar kepala (cm)"),
  lila_cm: optionalNumber(8, 60, "LiLA (cm)"),
  tekanan_darah_sistol: optionalNumber(50, 280, "Tekanan darah sistol"),
  tekanan_darah_diastol: optionalNumber(30, 180, "Tekanan darah diastol"),
  gula_darah: optionalNumber(20, 800, "Gula darah"),
  tfu_cm: optionalNumber(5, 50, "Tinggi fundus uteri (cm)"),
  djj: optionalNumber(60, 220, "Detak jantung janin (bpm)"),
  catatan: z6.string().trim().max(500, "Catatan maksimal 500 karakter").optional().default("")
});
var whoLmsRowSchema = z6.object({
  indikator: z6.enum(["bbu", "tbu", "bbtb"]),
  jenis_kelamin: z6.enum(["L", "P"]),
  acuan: z6.enum(["umur_bulan", "tinggi_cm"]),
  nilai_acuan: z6.coerce.number().min(0).max(200),
  L: z6.coerce.number().finite(),
  M: z6.coerce.number().positive(),
  S: z6.coerce.number().positive()
});
var whoLmsImportSchema = z6.object({
  rows: z6.array(whoLmsRowSchema).min(1, "Minimal 1 baris data WHO LMS").max(5e3)
});
var updateKbmRuleSchema = z6.object({
  rules: z6.array(
    z6.object({
      umur_bulan: z6.number().int().min(0).max(60),
      kbm_gram: z6.number().int().min(0).max(3e3)
    })
  ).min(1)
});

// src/lib/validators/meja5.ts
import { z as z7 } from "zod";
var catatImunisasiSchema = z7.object({
  sasaran_id: z7.string().trim().min(1, "Sasaran wajib dipilih"),
  imunisasi_id: z7.string().trim().min(1, "Jenis imunisasi wajib dipilih"),
  tanggal_diberikan: z7.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal pemberian harus berformat YYYY-MM-DD"),
  kunjungan_id: z7.string().trim().nullable().optional().default(null),
  batch_no: z7.string().trim().max(60, "Nomor batch maksimal 60 karakter").nullable().optional().default(null)
});
var catatVitaminSchema = z7.object({
  sasaran_id: z7.string().trim().min(1, "Sasaran wajib dipilih"),
  jenis: z7.enum(["vit_a_biru", "vit_a_merah", "obat_cacing", "tablet_fe", "vit_a_nifas"]),
  tanggal: z7.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal pemberian harus berformat YYYY-MM-DD"),
  kunjungan_id: z7.string().trim().nullable().optional().default(null)
});
var catatPemeriksaanIbuSchema = z7.object({
  kunjungan_id: z7.string().trim().min(1, "Kunjungan wajib dipilih"),
  jenis: z7.enum(["anc", "nifas"]),
  tablet_fe_diberikan: z7.coerce.number().int().min(0).max(180).default(0),
  rujukan: z7.boolean().default(false),
  tujuan_rujukan: z7.string().trim().max(150).optional().default(""),
  data_hasil: z7.object({
    keluhan: z7.string().trim().max(300).optional().default(""),
    hb_gdl: z7.preprocess(
      (v) => v === "" || v === null || v === void 0 || Number.isNaN(v) ? null : Number(v),
      z7.number().min(3).max(22).nullable().optional().default(null)
    ),
    protein_urin: z7.string().trim().max(30).optional().default(""),
    kondisi_ibu: z7.string().trim().max(300).optional().default(""),
    tindakan: z7.string().trim().max(300).optional().default("")
  }).default({
    keluhan: "",
    hb_gdl: null,
    protein_urin: "",
    kondisi_ibu: "",
    tindakan: ""
  })
});
var selesaiMeja5Schema = z7.object({
  kunjungan_id: z7.string().trim().min(1, "Kunjungan wajib dipilih"),
  selesai: z7.boolean()
});
var imunisasiMasterInputSchema = z7.object({
  id: z7.string().trim().optional(),
  kode: z7.string().trim().min(2, "Kode minimal 2 karakter").max(20),
  nama: z7.string().trim().min(2, "Nama imunisasi minimal 2 karakter").max(120),
  umur_min_bulan: z7.coerce.number().int().min(0).max(120),
  umur_maks_bulan: z7.coerce.number().int().min(0).max(120),
  urutan: z7.coerce.number().int().min(1).max(200),
  keterangan: z7.string().trim().max(300).optional().default("")
});

// src/lib/validators/fase8.ts
import { z as z8 } from "zod";
var handlePeringatanSchema = z8.object({
  status: z8.enum(["baru", "ditangani"]),
  catatan_penanganan: z8.string().trim().max(500).optional().default("")
});
var adminCreateUserSchema = z8.object({
  nama: z8.string().trim().min(2, "Nama minimal 2 karakter").max(100),
  role: z8.enum(["admin", "kader", "bidan", "orang_tua"]),
  email: z8.string().trim().email("Format email tidak valid").optional().or(z8.literal("")),
  no_hp: z8.string().trim().max(25).optional().or(z8.literal("")),
  password: z8.string().min(6, "Kata sandi / PIN minimal 6 karakter").max(100).optional().or(z8.literal("")),
  must_change_password: z8.boolean().default(true)
}).superRefine((val, ctx) => {
  if (val.role !== "orang_tua" && !val.email) {
    ctx.addIssue({
      code: z8.ZodIssueCode.custom,
      path: ["email"],
      message: "Email wajib diisi untuk akun staf (Admin, Kader, atau Bidan)."
    });
  }
  if (val.role === "orang_tua" && !val.no_hp) {
    ctx.addIssue({
      code: z8.ZodIssueCode.custom,
      path: ["no_hp"],
      message: "Nomor HP wajib diisi untuk akun Orang Tua."
    });
  }
});
var toggleUserStatusSchema = z8.object({
  aktif: z8.boolean()
});
var resetUserPasswordSchema = z8.object({
  newPassword: z8.string().min(6, "Kata sandi / PIN baru minimal 6 karakter").max(100).optional().or(z8.literal(""))
});

// server/app.ts
async function fetchAllWhoLmsRows(admin, jenisKelamin) {
  const pageSize = 1e3;
  const allRows = [];
  let offset = 0;
  while (true) {
    let query = admin.from("who_lms").select("id, indikator, jenis_kelamin, acuan, nilai_acuan, L, M, S").order("id", { ascending: true }).range(offset, offset + pageSize - 1);
    if (jenisKelamin) {
      query = query.eq("jenis_kelamin", jenisKelamin);
    }
    const { data, error } = await query;
    if (error) {
      throw new Error(`Gagal membaca tabel who_lms: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    for (const r of data) {
      allRows.push({
        indikator: r.indikator,
        jenis_kelamin: r.jenis_kelamin,
        acuan: r.acuan,
        nilai_acuan: Number(r.nilai_acuan),
        L: Number(r.L),
        M: Number(r.M),
        S: Number(r.S)
      });
    }
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return allRows;
}
var OFFICIAL_WHO_LMS_SOURCES = [
  {
    indikator: "bbu",
    jenis_kelamin: "L",
    acuan: "umur_bulan",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-age/wfa_boys_0-to-5-years_zscores.xlsx"
  },
  {
    indikator: "bbu",
    jenis_kelamin: "P",
    acuan: "umur_bulan",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-age/wfa_girls_0-to-5-years_zscores.xlsx"
  },
  {
    indikator: "tbu",
    jenis_kelamin: "L",
    acuan: "umur_bulan",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_boys_0-to-2-years_zscores.xlsx"
  },
  {
    indikator: "tbu",
    jenis_kelamin: "L",
    acuan: "umur_bulan",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_boys_2-to-5-years_zscores.xlsx"
  },
  {
    indikator: "tbu",
    jenis_kelamin: "P",
    acuan: "umur_bulan",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_girls_0-to-2-years_zscores.xlsx"
  },
  {
    indikator: "tbu",
    jenis_kelamin: "P",
    acuan: "umur_bulan",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/length-height-for-age/lhfa_girls_2-to-5-years_zscores.xlsx"
  },
  {
    indikator: "bbtb",
    jenis_kelamin: "L",
    acuan: "tinggi_cm",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfl_boys_0-to-2-years_zscores.xlsx"
  },
  {
    indikator: "bbtb",
    jenis_kelamin: "L",
    acuan: "tinggi_cm",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfh_boys_2-to-5-years_zscores.xlsx"
  },
  {
    indikator: "bbtb",
    jenis_kelamin: "P",
    acuan: "tinggi_cm",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfl_girls_0-to-2-years_zscores.xlsx"
  },
  {
    indikator: "bbtb",
    jenis_kelamin: "P",
    acuan: "tinggi_cm",
    url: "https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/weight-for-length-height/wfh_girls_2-to-5-years_zscores.xlsx"
  }
];
async function fetchOfficialWhoLmsFromWhoInt() {
  const dedup = /* @__PURE__ */ new Map();
  await Promise.all(
    OFFICIAL_WHO_LMS_SOURCES.map(async (src) => {
      const response = await fetch(src.url);
      if (!response.ok) {
        throw new Error(`WHO server merespons ${response.status} untuk ${src.url.split("/").pop()}`);
      }
      const buffer = await response.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) return;
      const headerRow = sheet.getRow(1);
      const colCount = Math.max(headerRow.cellCount, sheet.columnCount || 0);
      let iX = -1;
      let iL = -1;
      let iM = -1;
      let iS = -1;
      for (let c = 1; c <= colCount; c++) {
        const name = String(headerRow.getCell(c).value ?? "").trim().toLowerCase();
        if (name === "month" || name === "length" || name === "height") iX = c;
        else if (name === "l") iL = c;
        else if (name === "m") iM = c;
        else if (name === "s") iS = c;
      }
      if (iX === -1 || iL === -1 || iM === -1 || iS === -1) return;
      for (let r = 2; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const x = Number(row.getCell(iX).value);
        const L = Number(row.getCell(iL).value);
        const M = Number(row.getCell(iM).value);
        const S = Number(row.getCell(iS).value);
        if (![x, L, M, S].every(Number.isFinite) || M <= 0 || S <= 0) continue;
        if (src.acuan === "umur_bulan" && (x < 0 || x > 60)) continue;
        const roundedAcuan = Math.round(x * 100) / 100;
        const key = `${src.indikator}|${src.jenis_kelamin}|${src.acuan}|${roundedAcuan.toFixed(2)}`;
        dedup.set(key, {
          indikator: src.indikator,
          jenis_kelamin: src.jenis_kelamin,
          acuan: src.acuan,
          nilai_acuan: roundedAcuan,
          L,
          M,
          S
        });
      }
    })
  );
  return Array.from(dedup.values());
}
function computeBalitaZScoresFromLms(lmsGender, umurBulan, bbKg, tbCm, caraUkur) {
  let z_bbu = null;
  let z_tbu = null;
  let z_bbtb = null;
  if (lmsGender.length > 0 && bbKg !== null) {
    const bbuLms = interpolasiLms(
      lmsGender.filter((r) => r.indikator === "bbu" && r.acuan === "umur_bulan"),
      umurBulan
    );
    if (bbuLms) z_bbu = hitungZScoreLMS(bbKg, bbuLms);
  }
  if (lmsGender.length > 0 && tbCm !== null) {
    const tbAdj = sesuaikanTinggiUntukLms(tbCm, umurBulan, caraUkur);
    const tbuLms = interpolasiLms(
      lmsGender.filter((r) => r.indikator === "tbu" && r.acuan === "umur_bulan"),
      umurBulan
    );
    if (tbuLms) z_tbu = hitungZScoreLMS(tbAdj, tbuLms);
    if (bbKg !== null) {
      const bbtbLms = interpolasiLms(
        lmsGender.filter((r) => r.indikator === "bbtb" && r.acuan === "tinggi_cm"),
        tbAdj
      );
      if (bbtbLms) z_bbtb = hitungZScoreLMS(bbKg, bbtbLms);
    }
  }
  return {
    z_bbu,
    z_tbu,
    z_bbtb,
    status_bbu: klasifikasiBBU(z_bbu),
    status_tbu: klasifikasiTBU(z_tbu),
    status_bbtb: klasifikasiBBTB(z_bbtb),
    flag_bgm: isBGM(z_bbu)
  };
}
var bootstrapSchema = z9.object({
  nama: z9.string().trim().min(3, "Nama lengkap minimal 3 karakter").max(100),
  email: z9.string().trim().email("Format email tidak valid"),
  password: z9.string().min(8, "Kata sandi minimal 8 karakter").max(72),
  includeDemoRoles: z9.boolean().default(true)
});
var statusUpdateSchema = z9.object({
  status_aktif: z9.boolean()
});
var importBatchSchema = z9.object({
  rows: z9.array(sasaranImportItemSchema).min(1, "Minimal 1 baris data valid untuk diimpor").max(500)
});
var DEFAULT_SETTINGS = {
  id: "00000000-0000-0000-0000-000000000001",
  nama_posyandu: "Posyandu Melati 01",
  alamat: "Jl. Balai Desa No. 12, RT 02 / RW 01",
  desa: "Sukamaju",
  kecamatan: "Cibeunying",
  puskesmas_pembina: "Puskesmas Sukamaju",
  logo_url: null
};
async function fetchSettings() {
  const env = getSupabaseEnv();
  if (!env.isConfigured) {
    return previewStore.getSettings();
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("posyandu_settings").select("id, nama_posyandu, alamat, desa, kecamatan, puskesmas_pembina, logo_url, updated_at").limit(1).maybeSingle();
  if (error || !data) {
    return DEFAULT_SETTINGS;
  }
  return data;
}
async function resolveSessionUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  const session = verifySessionToken(token);
  if (!session) return null;
  req.session = session;
  const env = getSupabaseEnv();
  if (!env.isConfigured) {
    if (session.mode !== "preview") return null;
    const profile2 = previewStore.getUserById(session.userId) ?? previewStore.ensureDemoUserById(session.userId);
    req.userProfile = profile2 ?? void 0;
    return profile2;
  }
  if (session.mode !== "supabase") return null;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("profiles").select("id, nama, role, no_hp, must_change_password, aktif").eq("id", session.userId).maybeSingle();
  if (error || !data || !data.aktif) {
    return null;
  }
  const profile = {
    id: data.id,
    nama: data.nama,
    role: data.role,
    no_hp: data.no_hp,
    email: null,
    must_change_password: Boolean(data.must_change_password),
    aktif: Boolean(data.aktif)
  };
  req.userProfile = profile;
  return profile;
}
function requireAuth(allowedRoles) {
  return async (req, res, next) => {
    try {
      const user = await resolveSessionUser(req);
      if (!user) {
        res.status(401).json({ error: "Sesi tidak valid atau telah berakhir. Silakan masuk kembali." });
        return;
      }
      if (allowedRoles && !allowedRoles.includes(user.role)) {
        res.status(403).json({ error: "Anda tidak memiliki hak akses untuk tindakan ini." });
        return;
      }
      next();
    } catch {
      res.status(500).json({ error: "Terjadi kesalahan saat memverifikasi sesi." });
    }
  };
}
async function createOrLinkParentSupabase(staffUserId, input) {
  const admin = createSupabaseAdminClient();
  const normalizedPhone = normalizePhoneNumber(input.no_hp);
  const syntheticEmail = buildParentSyntheticEmail(normalizedPhone);
  const { data: child, error: childErr } = await admin.from("sasaran").select("id, nama, no_hp").eq("id", input.sasaran_id).maybeSingle();
  if (childErr || !child) {
    throw new Error("SASARAN_NOT_FOUND");
  }
  if (!child.no_hp) {
    await admin.from("sasaran").update({ no_hp: normalizedPhone }).eq("id", child.id);
  }
  const { data: existingProfile } = await admin.from("profiles").select("id, nama, role, no_hp").eq("no_hp", normalizedPhone).maybeSingle();
  if (existingProfile) {
    if (existingProfile.role !== "orang_tua") {
      throw new Error("PHONE_USED_BY_STAFF");
    }
    const { data: existingLinks } = await admin.from("parent_links").select("id, sasaran_id, sasaran(status_aktif)").eq("user_id", existingProfile.id);
    const hasAnyActiveChild = (existingLinks ?? []).some((row) => {
      const s = Array.isArray(row.sasaran) ? row.sasaran[0] : row.sasaran;
      return Boolean(s?.status_aktif);
    });
    if (!hasAnyActiveChild) {
      await admin.from("parent_links").delete().eq("user_id", existingProfile.id);
      await admin.from("profiles").delete().eq("id", existingProfile.id);
      await admin.auth.admin.deleteUser(existingProfile.id);
    } else {
      await admin.from("parent_links").upsert(
        {
          user_id: existingProfile.id,
          sasaran_id: child.id,
          created_by: staffUserId
        },
        { onConflict: "user_id,sasaran_id" }
      );
      await admin.from("audit_log").insert({
        user_id: staffUserId,
        aksi: "LINK_PARENT_ACCOUNT",
        tabel: "parent_links",
        record_id: child.id,
        created_by: staffUserId
      });
      return {
        user_id: existingProfile.id,
        nama: existingProfile.nama,
        no_hp: normalizedPhone,
        sasaran_id: child.id,
        sasaran_nama: child.nama,
        sudah_ada_sebelumnya: true,
        pin_awal: null
      };
    }
  }
  const pinAwal = crypto3.randomInt(1e5, 1e6).toString();
  let { data: createdAuth, error: createAuthErr } = await admin.auth.admin.createUser({
    email: syntheticEmail,
    password: pinAwal,
    email_confirm: true,
    user_metadata: {
      nama: input.nama_orang_tua,
      role: "orang_tua"
    }
  });
  if ((createAuthErr || !createdAuth.user) && createAuthErr?.message?.toLowerCase().includes("already")) {
    let page = 1;
    let orphanAuthId = null;
    while (!orphanAuthId) {
      const { data: listData } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      const batch = listData?.users ?? [];
      const found = batch.find((u) => u.email?.toLowerCase() === syntheticEmail);
      if (found) {
        orphanAuthId = found.id;
        break;
      }
      if (batch.length < 200) break;
      page += 1;
    }
    if (orphanAuthId) {
      const { count: linkCount } = await admin.from("parent_links").select("id", { count: "exact", head: true }).eq("user_id", orphanAuthId);
      if ((linkCount ?? 0) === 0) {
        await admin.from("profiles").delete().eq("id", orphanAuthId);
        await admin.auth.admin.deleteUser(orphanAuthId);
        const retryRes = await admin.auth.admin.createUser({
          email: syntheticEmail,
          password: pinAwal,
          email_confirm: true,
          user_metadata: {
            nama: input.nama_orang_tua,
            role: "orang_tua"
          }
        });
        createdAuth = retryRes.data;
        createAuthErr = retryRes.error;
      }
    }
  }
  if (createAuthErr || !createdAuth.user) {
    throw new Error("SUPABASE_CREATE_USER_FAILED");
  }
  const newUserId = createdAuth.user.id;
  const { error: profErr } = await admin.from("profiles").insert({
    id: newUserId,
    nama: input.nama_orang_tua,
    role: "orang_tua",
    no_hp: normalizedPhone,
    must_change_password: true,
    aktif: true,
    created_by: staffUserId
  });
  if (profErr) {
    await admin.auth.admin.deleteUser(newUserId);
    throw new Error("SUPABASE_PROFILE_INSERT_FAILED");
  }
  await admin.from("parent_links").insert({
    user_id: newUserId,
    sasaran_id: child.id,
    created_by: staffUserId
  });
  await admin.from("audit_log").insert({
    user_id: staffUserId,
    aksi: "CREATE_PARENT_ACCOUNT",
    tabel: "profiles",
    record_id: newUserId,
    created_by: staffUserId
  });
  return {
    user_id: newUserId,
    nama: input.nama_orang_tua,
    no_hp: normalizedPhone,
    sasaran_id: child.id,
    sasaran_nama: child.nama,
    sudah_ada_sebelumnya: false,
    pin_awal: pinAwal
  };
}
async function cleanupOrphanParentUsersSupabase(admin, staffUserId, candidateUserIds) {
  const uniqueIds = Array.from(new Set(candidateUserIds.filter(Boolean)));
  for (const parentUserId of uniqueIds) {
    const { data: prof } = await admin.from("profiles").select("id, role").eq("id", parentUserId).maybeSingle();
    if (!prof || prof.role !== "orang_tua") continue;
    const { count } = await admin.from("parent_links").select("id", { count: "exact", head: true }).eq("user_id", parentUserId);
    if ((count ?? 0) === 0) {
      await admin.from("profiles").delete().eq("id", parentUserId);
      await admin.auth.admin.deleteUser(parentUserId);
      await admin.from("audit_log").insert({
        user_id: staffUserId,
        aksi: "DELETE_ORPHAN_PARENT_ACCOUNT",
        tabel: "profiles",
        record_id: parentUserId,
        created_by: staffUserId
      });
    }
  }
}
function createApiApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use(express.json({ limit: "2mb" }));
  const authRateLimiter = createRateLimiter(12, 5 * 60 * 1e3);
  const accountCreateRateLimiter = createRateLimiter(30, 5 * 60 * 1e3);
  app2.use("/api", verifyMutationOrigin);
  app2.get("/api/auth/me", async (req, res) => {
    try {
      const env = getSupabaseEnv();
      const user = await resolveSessionUser(req);
      const settings = await fetchSettings();
      let needsInitialAdminSetup = !env.isConfigured && !previewStore.hasAnyAdmin();
      let supabaseSchemaMissing = false;
      let supabaseUrlWarning = null;
      if (env.isConfigured) {
        const admin = createSupabaseAdminClient();
        const { count, error } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
        if (error) {
          console.error("[auth/me] profiles query error:", error.code, error.message);
          supabaseSchemaMissing = true;
          needsInitialAdminSetup = false;
        } else {
          needsInitialAdminSetup = (count ?? 0) === 0;
        }
        const { error: authHealthErr } = await admin.auth.admin.listUsers({
          page: 1,
          perPage: 1
        });
        if (authHealthErr) {
          console.error("[auth/me] auth admin error:", authHealthErr.message);
          supabaseUrlWarning = authHealthErr.message;
        }
      }
      res.json({
        user,
        settings,
        mode: env.isConfigured ? "supabase" : "preview",
        needsInitialAdminSetup,
        supabaseSchemaMissing,
        supabaseUrlWarning
      });
    } catch {
      res.status(500).json({ error: "Gagal memuat status aplikasi." });
    }
  });
  app2.post("/api/auth/bootstrap", authRateLimiter, async (req, res) => {
    const env = getSupabaseEnv();
    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Data aktivasi tidak valid."
      });
      return;
    }
    if (!env.isConfigured) {
      try {
        const { admin, sampleCreated } = previewStore.bootstrapInitialAdmin(parsed.data);
        const token = signSessionToken({
          userId: admin.id,
          role: admin.role,
          mode: "preview",
          exp: Date.now() + 7 * 24 * 60 * 60 * 1e3
        });
        setSessionCookie(res, token);
        res.status(201).json({ user: admin, sampleCreated });
      } catch (err) {
        if (err instanceof Error && err.message === "ADMIN_ALREADY_EXISTS") {
          res.status(403).json({ error: "Akun admin awal sudah dibuat sebelumnya." });
          return;
        }
        res.status(500).json({ error: "Gagal menyiapkan akun admin awal." });
      }
      return;
    }
    try {
      const admin = createSupabaseAdminClient();
      const { count, error: countErr } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
      if (countErr) {
        res.status(400).json({
          error: "Tabel Supabase belum siap. Jalankan /supabase/migrations/001_init.sql di SQL Editor Supabase terlebih dahulu."
        });
        return;
      }
      if ((count ?? 0) > 0) {
        res.status(403).json({ error: "Akun admin awal sudah ada di Supabase." });
        return;
      }
      const createRoleUser = async (params) => {
        const { data: created, error: authErr } = await admin.auth.admin.createUser({
          email: params.email,
          password: params.password,
          email_confirm: true,
          user_metadata: { nama: params.nama, role: params.role }
        });
        if (authErr || !created.user) {
          throw new Error(authErr?.message || "Gagal membuat user Supabase Auth.");
        }
        const { error: profErr } = await admin.from("profiles").upsert(
          {
            id: created.user.id,
            nama: params.nama,
            role: params.role,
            no_hp: params.no_hp,
            must_change_password: params.must_change_password,
            aktif: true
          },
          { onConflict: "id" }
        );
        if (profErr) {
          throw new Error("Gagal menyimpan profil pengguna di tabel profiles.");
        }
        return {
          id: created.user.id,
          nama: params.nama,
          role: params.role,
          no_hp: params.no_hp,
          email: params.email,
          must_change_password: params.must_change_password,
          aktif: true
        };
      };
      const adminProfile = await createRoleUser({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
        nama: parsed.data.nama,
        role: "admin",
        no_hp: "081200000001",
        must_change_password: false
      });
      let sampleCreated = false;
      if (parsed.data.includeDemoRoles) {
        try {
          await createRoleUser({
            email: "kader@posyandu.local",
            password: parsed.data.password,
            nama: "Ibu Siti Aminah",
            role: "kader",
            no_hp: "081200000002",
            must_change_password: false
          });
          await createRoleUser({
            email: "bidan@posyandu.local",
            password: parsed.data.password,
            nama: "Bidan Ratna Dewi, A.Md.Keb",
            role: "bidan",
            no_hp: "081200000003",
            must_change_password: false
          });
          await createRoleUser({
            email: buildParentSyntheticEmail("081234567890"),
            password: parsed.data.password,
            nama: "Ibu Rahmawati (Orang Tua)",
            role: "orang_tua",
            no_hp: "081234567890",
            must_change_password: true
          });
          sampleCreated = true;
        } catch {
        }
      }
      const anonClient = createSupabaseAnonServerClient();
      const { data: loginData } = await anonClient.auth.signInWithPassword({
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password
      });
      const token = signSessionToken({
        userId: adminProfile.id,
        role: adminProfile.role,
        mode: "supabase",
        supabaseAccessToken: loginData.session?.access_token,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1e3
      });
      setSessionCookie(res, token);
      res.status(201).json({ user: adminProfile, sampleCreated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Gagal menyiapkan akun admin awal di Supabase."
      });
    }
  });
  app2.post("/api/auth/login", authRateLimiter, async (req, res) => {
    const loginType = req.body?.loginType === "orang_tua" ? "orang_tua" : "staff";
    const env = getSupabaseEnv();
    if (loginType === "staff") {
      const parsed2 = staffLoginSchema.safeParse(req.body);
      if (!parsed2.success) {
        res.status(400).json({ error: parsed2.error.issues[0]?.message || "Data masuk tidak valid." });
        return;
      }
      if (!env.isConfigured) {
        const user = previewStore.authenticateByEmail(parsed2.data.email, parsed2.data.password);
        if (!user || user.role === "orang_tua") {
          res.status(401).json({ error: "Email atau kata sandi staf tidak sesuai." });
          return;
        }
        const token = signSessionToken({
          userId: user.id,
          role: user.role,
          mode: "preview",
          exp: Date.now() + 7 * 24 * 60 * 60 * 1e3
        });
        setSessionCookie(res, token);
        res.json({ user });
        return;
      }
      try {
        const anonClient = createSupabaseAnonServerClient();
        const { data: authData, error: authErr } = await anonClient.auth.signInWithPassword({
          email: parsed2.data.email,
          password: parsed2.data.password
        });
        if (authErr || !authData.user || !authData.session) {
          res.status(401).json({ error: "Email atau kata sandi staf tidak sesuai." });
          return;
        }
        const admin = createSupabaseAdminClient();
        const { data: profile, error: profErr } = await admin.from("profiles").select("id, nama, role, no_hp, must_change_password, aktif").eq("id", authData.user.id).maybeSingle();
        if (profErr || !profile || !profile.aktif || profile.role === "orang_tua") {
          res.status(403).json({ error: "Akun ini tidak memiliki akses staf aktif." });
          return;
        }
        const userProfile = {
          id: profile.id,
          nama: profile.nama,
          role: profile.role,
          no_hp: profile.no_hp,
          email: authData.user.email ?? null,
          must_change_password: Boolean(profile.must_change_password),
          aktif: Boolean(profile.aktif)
        };
        const token = signSessionToken({
          userId: userProfile.id,
          role: userProfile.role,
          mode: "supabase",
          supabaseAccessToken: authData.session.access_token,
          exp: Date.now() + 7 * 24 * 60 * 60 * 1e3
        });
        setSessionCookie(res, token);
        res.json({ user: userProfile });
      } catch {
        res.status(500).json({ error: "Gagal menghubungi layanan autentikasi." });
      }
      return;
    }
    const parsed = parentLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Data masuk tidak valid." });
      return;
    }
    if (!env.isConfigured) {
      const user = previewStore.authenticateParentByPhone(parsed.data.no_hp, parsed.data.password);
      if (!user) {
        res.status(401).json({ error: "Nomor HP atau PIN/kata sandi tidak sesuai." });
        return;
      }
      const token = signSessionToken({
        userId: user.id,
        role: user.role,
        mode: "preview",
        exp: Date.now() + 7 * 24 * 60 * 60 * 1e3
      });
      setSessionCookie(res, token);
      res.json({ user });
      return;
    }
    try {
      const syntheticEmail = buildParentSyntheticEmail(parsed.data.no_hp);
      const anonClient = createSupabaseAnonServerClient();
      const { data: authData, error: authErr } = await anonClient.auth.signInWithPassword({
        email: syntheticEmail,
        password: parsed.data.password
      });
      if (authErr || !authData.user || !authData.session) {
        res.status(401).json({ error: "Nomor HP atau PIN/kata sandi tidak sesuai." });
        return;
      }
      const admin = createSupabaseAdminClient();
      const { data: profile, error: profErr } = await admin.from("profiles").select("id, nama, role, no_hp, must_change_password, aktif").eq("id", authData.user.id).maybeSingle();
      if (profErr || !profile || !profile.aktif || profile.role !== "orang_tua") {
        res.status(403).json({ error: "Akun orang tua tidak aktif atau tidak ditemukan." });
        return;
      }
      const userProfile = {
        id: profile.id,
        nama: profile.nama,
        role: "orang_tua",
        no_hp: profile.no_hp,
        email: null,
        must_change_password: Boolean(profile.must_change_password),
        aktif: Boolean(profile.aktif)
      };
      const token = signSessionToken({
        userId: userProfile.id,
        role: userProfile.role,
        mode: "supabase",
        supabaseAccessToken: authData.session.access_token,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1e3
      });
      setSessionCookie(res, token);
      res.json({ user: userProfile });
    } catch {
      res.status(500).json({ error: "Gagal menghubungi layanan autentikasi." });
    }
  });
  const demoLoginSchema = z9.object({
    role: z9.enum(["admin", "bidan", "kader", "orang_tua"])
  });
  app2.post("/api/auth/demo-login", authRateLimiter, async (req, res) => {
    const env = getSupabaseEnv();
    if (env.isConfigured) {
      res.status(403).json({
        error: "Login demo instan dinonaktifkan saat aplikasi terhubung ke Supabase."
      });
      return;
    }
    const parsed = demoLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Peran demo tidak valid." });
      return;
    }
    const user = previewStore.ensureDemoUser(parsed.data.role);
    const token = signSessionToken({
      userId: user.id,
      role: user.role,
      mode: "preview",
      exp: Date.now() + 7 * 24 * 60 * 60 * 1e3
    });
    setSessionCookie(res, token);
    res.json({ user });
  });
  app2.post(
    "/api/auth/change-password",
    authRateLimiter,
    requireAuth(),
    async (req, res) => {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Kata sandi baru tidak memenuhi syarat."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const updated = previewStore.changePassword(
            user.id,
            parsed.data.currentPassword,
            parsed.data.newPassword
          );
          res.json({ user: updated });
        } catch (err) {
          if (err instanceof Error && err.message === "INVALID_CURRENT_PASSWORD") {
            res.status(400).json({ error: "Kata sandi saat ini tidak sesuai." });
            return;
          }
          res.status(500).json({ error: "Gagal memperbarui kata sandi." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: authUserData, error: authUserErr } = await admin.auth.admin.getUserById(user.id);
        if (authUserErr || !authUserData.user?.email) {
          res.status(404).json({ error: "Akun pengguna tidak ditemukan." });
          return;
        }
        const anonClient = createSupabaseAnonServerClient();
        const { error: verifyErr } = await anonClient.auth.signInWithPassword({
          email: authUserData.user.email,
          password: parsed.data.currentPassword
        });
        if (verifyErr) {
          res.status(400).json({ error: "Kata sandi saat ini tidak sesuai." });
          return;
        }
        const { error: updateAuthErr } = await admin.auth.admin.updateUserById(user.id, {
          password: parsed.data.newPassword
        });
        if (updateAuthErr) {
          res.status(500).json({ error: "Gagal memperbarui kata sandi di autentikasi." });
          return;
        }
        await admin.from("profiles").update({ must_change_password: false }).eq("id", user.id);
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "CHANGE_PASSWORD",
          tabel: "profiles",
          record_id: user.id,
          created_by: user.id
        });
        res.json({ user: { ...user, must_change_password: false } });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui kata sandi." });
      }
    }
  );
  app2.post("/api/auth/logout", (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });
  app2.get("/api/settings", requireAuth(), async (_req, res) => {
    try {
      const settings = await fetchSettings();
      res.json({ settings });
    } catch {
      res.status(500).json({ error: "Gagal memuat pengaturan posyandu." });
    }
  });
  app2.put(
    "/api/settings",
    requireAuth(["admin"]),
    async (req, res) => {
      const parsed = posyanduSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pengaturan posyandu tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        const updated = previewStore.updateSettings(user.id, user.role, parsed.data);
        res.json({ settings: updated });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const current = await fetchSettings();
        const { data, error } = await admin.from("posyandu_settings").update({ ...parsed.data }).eq("id", current.id).select("id, nama_posyandu, alamat, desa, kecamatan, puskesmas_pembina, logo_url, updated_at").single();
        if (error || !data) {
          res.status(500).json({ error: "Gagal menyimpan pengaturan posyandu." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "UPDATE_SETTINGS",
          tabel: "posyandu_settings",
          record_id: data.id,
          created_by: user.id
        });
        res.json({ settings: data });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan pengaturan posyandu." });
      }
    }
  );
  app2.get(
    "/api/sasaran",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q : "";
      const kategori = typeof req.query.kategori === "string" ? req.query.kategori : "semua";
      const rt = typeof req.query.rt === "string" ? req.query.rt : "semua";
      const rw = typeof req.query.rw === "string" ? req.query.rw : "semua";
      const status = typeof req.query.status === "string" ? req.query.status : "aktif";
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.listSasaran({ q, kategori, rt, rw, status }));
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: rows, error } = await admin.from("sasaran").select(
          `
            id, kategori, nik, nama, jenis_kelamin, tgl_lahir, alamat, rt, rw, no_hp, status_aktif, created_at, updated_at,
            balita_detail (*),
            ibu_detail (*),
            parent_links (
              user_id,
              profiles ( id, nama, no_hp, must_change_password, aktif )
            )
          `
        ).order("nama", { ascending: true });
        if (error || !rows) {
          res.status(500).json({ error: "Gagal memuat data sasaran." });
          return;
        }
        const rtSet = /* @__PURE__ */ new Set();
        const rwSet = /* @__PURE__ */ new Set();
        const counts = { total_aktif: 0, balita: 0, ibu_hamil: 0, ibu_nifas: 0, lansia: 0 };
        const hydrated = rows.map((raw) => {
          if (raw.rt) rtSet.add(raw.rt);
          if (raw.rw) rwSet.add(raw.rw);
          if (raw.status_aktif) {
            counts.total_aktif += 1;
            const kat = raw.kategori;
            if (kat in counts) counts[kat] += 1;
          }
          const balitaArr = Array.isArray(raw.balita_detail) ? raw.balita_detail : raw.balita_detail ? [raw.balita_detail] : [];
          const ibuArr = Array.isArray(raw.ibu_detail) ? raw.ibu_detail : raw.ibu_detail ? [raw.ibu_detail] : [];
          const links = Array.isArray(raw.parent_links) ? raw.parent_links : [];
          const firstLink = links[0];
          const profileObj = firstLink?.profiles ? Array.isArray(firstLink.profiles) ? firstLink.profiles[0] : firstLink.profiles : null;
          return {
            id: raw.id,
            kategori: raw.kategori,
            nik: raw.nik,
            nama: raw.nama,
            jenis_kelamin: raw.jenis_kelamin,
            tgl_lahir: raw.tgl_lahir,
            alamat: raw.alamat,
            rt: raw.rt,
            rw: raw.rw,
            no_hp: raw.no_hp,
            status_aktif: raw.status_aktif,
            created_at: raw.created_at,
            updated_at: raw.updated_at,
            balita_detail: balitaArr[0] ?? null,
            ibu_detail: ibuArr[0] ?? null,
            parent_account: profileObj ? {
              user_id: profileObj.id,
              nama: profileObj.nama,
              no_hp: profileObj.no_hp || "",
              must_change_password: Boolean(profileObj.must_change_password),
              aktif: Boolean(profileObj.aktif)
            } : null
          };
        });
        const ql = q.trim().toLowerCase();
        const items = hydrated.filter((r) => {
          if (status === "aktif" && !r.status_aktif) return false;
          if (status === "nonaktif" && r.status_aktif) return false;
          if (kategori !== "semua" && r.kategori !== kategori) return false;
          if (rt !== "semua" && r.rt !== rt) return false;
          if (rw !== "semua" && r.rw !== rw) return false;
          if (ql) {
            const mNama = r.nama.toLowerCase().includes(ql);
            const mNik = r.nik.includes(ql);
            const mIbu = r.balita_detail?.nama_ibu.toLowerCase().includes(ql) ?? false;
            if (!mNama && !mNik && !mIbu) return false;
          }
          return true;
        });
        res.json({
          items,
          rtOptions: Array.from(rtSet).sort(),
          rwOptions: Array.from(rwSet).sort(),
          counts
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat data sasaran." });
      }
    }
  );
  app2.post(
    "/api/sasaran",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const normalizedBody = req.body && typeof req.body === "object" ? {
        ...req.body,
        balita_detail: req.body.kategori === "balita" ? req.body.balita_detail : null,
        ibu_detail: req.body.kategori === "ibu_hamil" || req.body.kategori === "ibu_nifas" ? req.body.ibu_detail : null
      } : req.body;
      const parsed = sasaranInputSchema.safeParse(normalizedBody);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data sasaran tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const result = previewStore.createSasaran(user.id, parsed.data);
          res.status(201).json(result);
        } catch (err) {
          if (err instanceof Error && err.message === "DUPLICATE_NIK") {
            res.status(409).json({ error: "NIK sudah terdaftar pada sistem." });
            return;
          }
          if (err instanceof Error && err.message === "PHONE_USED_BY_STAFF") {
            res.status(409).json({ error: "Nomor HP sudah digunakan oleh akun staf." });
            return;
          }
          res.status(500).json({ error: "Gagal menyimpan data sasaran." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const normalizedPhone = parsed.data.no_hp ? normalizePhoneNumber(parsed.data.no_hp) : null;
        const { data: inserted, error: insertErr } = await admin.from("sasaran").insert({
          kategori: parsed.data.kategori,
          nik: parsed.data.nik,
          nama: parsed.data.nama,
          jenis_kelamin: parsed.data.jenis_kelamin,
          tgl_lahir: parsed.data.tgl_lahir,
          alamat: parsed.data.alamat,
          rt: parsed.data.rt,
          rw: parsed.data.rw,
          no_hp: normalizedPhone || null,
          status_aktif: parsed.data.status_aktif,
          created_by: user.id
        }).select().single();
        if (insertErr || !inserted) {
          if (insertErr?.code === "23505") {
            res.status(409).json({ error: "NIK sudah terdaftar pada sistem." });
            return;
          }
          console.error("[POST /api/sasaran] sasaran insert error:", insertErr?.code, insertErr?.message);
          res.status(500).json({ error: "Gagal menyimpan data sasaran." });
          return;
        }
        if (parsed.data.kategori === "balita" && parsed.data.balita_detail) {
          const { error: balitaErr } = await admin.from("balita_detail").insert({
            sasaran_id: inserted.id,
            ...parsed.data.balita_detail,
            created_by: user.id
          });
          if (balitaErr) {
            console.error("[POST /api/sasaran] balita_detail insert error:", balitaErr.code, balitaErr.message);
            await admin.from("sasaran").delete().eq("id", inserted.id);
            res.status(500).json({ error: "Gagal menyimpan detail data balita." });
            return;
          }
        } else if ((parsed.data.kategori === "ibu_hamil" || parsed.data.kategori === "ibu_nifas") && parsed.data.ibu_detail) {
          const { error: ibuErr } = await admin.from("ibu_detail").insert({
            sasaran_id: inserted.id,
            ...parsed.data.ibu_detail,
            created_by: user.id
          });
          if (ibuErr) {
            console.error("[POST /api/sasaran] ibu_detail insert error:", ibuErr.code, ibuErr.message);
            await admin.from("sasaran").delete().eq("id", inserted.id);
            res.status(500).json({ error: "Gagal menyimpan detail data kehamilan/nifas." });
            return;
          }
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "CREATE_SASARAN",
          tabel: "sasaran",
          record_id: inserted.id,
          created_by: user.id
        });
        let parentAccount = null;
        if (parsed.data.kategori === "balita" && parsed.data.buat_akun_ortu && normalizedPhone) {
          parentAccount = await createOrLinkParentSupabase(user.id, {
            sasaran_id: inserted.id,
            nama_orang_tua: parsed.data.balita_detail?.nama_ibu || `Orang Tua ${inserted.nama}`,
            no_hp: normalizedPhone
          });
        }
        res.status(201).json({ item: inserted, parentAccount });
      } catch (err) {
        if (err instanceof Error && err.message === "PHONE_USED_BY_STAFF") {
          res.status(409).json({ error: "Nomor HP sudah digunakan oleh akun staf." });
          return;
        }
        res.status(500).json({ error: "Gagal menyimpan data sasaran." });
      }
    }
  );
  app2.put(
    "/api/sasaran/:id",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const sasaranId = req.params.id;
      const normalizedBody = req.body && typeof req.body === "object" ? {
        ...req.body,
        balita_detail: req.body.kategori === "balita" ? req.body.balita_detail : null,
        ibu_detail: req.body.kategori === "ibu_hamil" || req.body.kategori === "ibu_nifas" ? req.body.ibu_detail : null
      } : req.body;
      const parsed = sasaranInputSchema.safeParse(normalizedBody);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data sasaran tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const item = previewStore.updateSasaran(user.id, sasaranId, parsed.data);
          res.json({ item });
        } catch (err) {
          if (err instanceof Error && err.message === "NOT_FOUND") {
            res.status(404).json({ error: "Data sasaran tidak ditemukan." });
            return;
          }
          if (err instanceof Error && err.message === "DUPLICATE_NIK") {
            res.status(409).json({ error: "NIK sudah digunakan oleh sasaran lain." });
            return;
          }
          res.status(500).json({ error: "Gagal memperbarui data sasaran." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const normalizedPhone = parsed.data.no_hp ? normalizePhoneNumber(parsed.data.no_hp) : null;
        const { data: updated, error: updErr } = await admin.from("sasaran").update({
          kategori: parsed.data.kategori,
          nik: parsed.data.nik,
          nama: parsed.data.nama,
          jenis_kelamin: parsed.data.jenis_kelamin,
          tgl_lahir: parsed.data.tgl_lahir,
          alamat: parsed.data.alamat,
          rt: parsed.data.rt,
          rw: parsed.data.rw,
          no_hp: normalizedPhone || null,
          status_aktif: parsed.data.status_aktif
        }).eq("id", sasaranId).select().single();
        if (updErr) {
          if (updErr.code === "23505") {
            res.status(409).json({ error: "NIK sudah digunakan oleh sasaran lain." });
            return;
          }
          res.status(500).json({ error: "Gagal memperbarui data sasaran." });
          return;
        }
        if (parsed.data.kategori === "balita" && parsed.data.balita_detail) {
          const { error: balitaErr } = await admin.from("balita_detail").upsert(
            {
              sasaran_id: sasaranId,
              ...parsed.data.balita_detail
            },
            { onConflict: "sasaran_id" }
          );
          if (balitaErr) {
            console.error("[PUT /api/sasaran] balita_detail upsert error:", balitaErr.code, balitaErr.message);
            res.status(500).json({ error: "Gagal memperbarui detail data balita." });
            return;
          }
        } else if ((parsed.data.kategori === "ibu_hamil" || parsed.data.kategori === "ibu_nifas") && parsed.data.ibu_detail) {
          const { error: ibuErr } = await admin.from("ibu_detail").upsert(
            {
              sasaran_id: sasaranId,
              ...parsed.data.ibu_detail
            },
            { onConflict: "sasaran_id" }
          );
          if (ibuErr) {
            console.error("[PUT /api/sasaran] ibu_detail upsert error:", ibuErr.code, ibuErr.message);
            res.status(500).json({ error: "Gagal memperbarui detail data kehamilan/nifas." });
            return;
          }
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "UPDATE_SASARAN",
          tabel: "sasaran",
          record_id: sasaranId,
          created_by: user.id
        });
        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui data sasaran." });
      }
    }
  );
  app2.patch(
    "/api/sasaran/:id/status",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = statusUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Status aktif harus berupa boolean." });
        return;
      }
      const user = req.userProfile;
      const sasaranId = req.params.id;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          if (!parsed.data.status_aktif) {
            const item2 = previewStore.deleteSasaran(user.id, sasaranId);
            res.json({ deleted: true, item: item2 });
            return;
          }
          const item = previewStore.setSasaranStatus(user.id, sasaranId, true);
          res.json({ deleted: false, item });
        } catch {
          res.status(404).json({ error: "Data sasaran tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        if (!parsed.data.status_aktif) {
          const { data: linkedParents } = await admin.from("parent_links").select("user_id").eq("sasaran_id", sasaranId);
          const { data: deleted, error: delErr } = await admin.from("sasaran").delete().eq("id", sasaranId).select().maybeSingle();
          if (delErr) {
            console.error("[PATCH /api/sasaran/:id/status delete] error:", delErr.code, delErr.message);
            res.status(500).json({ error: "Gagal menghapus data sasaran dari database." });
            return;
          }
          if (!deleted) {
            res.status(404).json({ error: "Data sasaran tidak ditemukan." });
            return;
          }
          await cleanupOrphanParentUsersSupabase(
            admin,
            user.id,
            (linkedParents ?? []).map((r) => r.user_id)
          );
          await admin.from("audit_log").insert({
            user_id: user.id,
            aksi: "DELETE_SASARAN",
            tabel: "sasaran",
            record_id: sasaranId,
            created_by: user.id
          });
          res.json({ deleted: true, item: deleted });
          return;
        }
        const { data, error } = await admin.from("sasaran").update({ status_aktif: true }).eq("id", sasaranId).select().single();
        if (error || !data) {
          res.status(404).json({ error: "Data sasaran tidak ditemukan." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "ACTIVATE_SASARAN",
          tabel: "sasaran",
          record_id: sasaranId,
          created_by: user.id
        });
        res.json({ deleted: false, item: data });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui status sasaran." });
      }
    }
  );
  app2.delete(
    "/api/sasaran/:id",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const user = req.userProfile;
      const sasaranId = req.params.id;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const item = previewStore.deleteSasaran(user.id, sasaranId);
          res.json({ deleted: true, item });
        } catch {
          res.status(404).json({ error: "Data sasaran tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: linkedParents } = await admin.from("parent_links").select("user_id").eq("sasaran_id", sasaranId);
        const { data: deleted, error: delErr } = await admin.from("sasaran").delete().eq("id", sasaranId).select().maybeSingle();
        if (delErr) {
          console.error("[DELETE /api/sasaran/:id] error:", delErr.code, delErr.message);
          res.status(500).json({ error: "Gagal menghapus data sasaran dari database." });
          return;
        }
        if (!deleted) {
          res.status(404).json({ error: "Data sasaran tidak ditemukan." });
          return;
        }
        await cleanupOrphanParentUsersSupabase(
          admin,
          user.id,
          (linkedParents ?? []).map((r) => r.user_id)
        );
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "DELETE_SASARAN",
          tabel: "sasaran",
          record_id: sasaranId,
          created_by: user.id
        });
        res.json({ deleted: true, item: deleted });
      } catch {
        res.status(500).json({ error: "Gagal menghapus data sasaran." });
      }
    }
  );
  app2.post(
    "/api/sasaran/import",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = importBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data import tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        const result = previewStore.importSasaranBatch(user.id, parsed.data.rows);
        res.json(result);
        return;
      }
      const admin = createSupabaseAdminClient();
      const errors = [];
      let insertedCount = 0;
      for (let i = 0; i < parsed.data.rows.length; i++) {
        const row = parsed.data.rows[i];
        const normalizedPhone = row.no_hp ? normalizePhoneNumber(row.no_hp) : null;
        const { data: inserted, error: insErr } = await admin.from("sasaran").insert({
          kategori: row.kategori,
          nik: row.nik,
          nama: row.nama,
          jenis_kelamin: row.jenis_kelamin,
          tgl_lahir: row.tgl_lahir,
          alamat: row.alamat,
          rt: row.rt,
          rw: row.rw,
          no_hp: normalizedPhone || null,
          status_aktif: true,
          created_by: user.id
        }).select("id").single();
        if (insErr || !inserted) {
          errors.push({
            row: i + 1,
            nik: row.nik,
            message: insErr?.code === "23505" ? "NIK sudah terdaftar di database" : "Gagal menyimpan baris"
          });
          continue;
        }
        if (row.kategori === "balita") {
          await admin.from("balita_detail").insert({
            sasaran_id: inserted.id,
            nama_ibu: row.nama_ibu,
            nama_ayah: row.nama_ayah || "",
            no_kk: row.no_kk || "",
            anak_ke: row.anak_ke ?? null,
            bb_lahir_kg: row.bb_lahir_kg ?? null,
            pb_lahir_cm: row.pb_lahir_cm ?? null,
            punya_kms: row.punya_kms ?? true,
            created_by: user.id
          });
        }
        insertedCount += 1;
      }
      await admin.from("audit_log").insert({
        user_id: user.id,
        aksi: "IMPORT_SASARAN_EXCEL",
        tabel: "sasaran",
        record_id: null,
        created_by: user.id
      });
      res.json({ insertedCount, errors });
    }
  );
  app2.post(
    "/api/ortu/buat-akun",
    accountCreateRateLimiter,
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = createParentAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pembuatan akun orang tua tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const result = previewStore.createOrLinkParentAccount(user.id, parsed.data);
          res.status(201).json(result);
        } catch (err) {
          if (err instanceof Error && err.message === "SASARAN_NOT_FOUND") {
            res.status(404).json({ error: "Data anak tidak ditemukan." });
            return;
          }
          if (err instanceof Error && err.message === "PHONE_USED_BY_STAFF") {
            res.status(409).json({ error: "Nomor HP ini sudah terdaftar untuk akun staf." });
            return;
          }
          res.status(500).json({ error: "Gagal membuat akun orang tua." });
        }
        return;
      }
      try {
        const result = await createOrLinkParentSupabase(user.id, parsed.data);
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof Error && err.message === "SASARAN_NOT_FOUND") {
          res.status(404).json({ error: "Data anak tidak ditemukan." });
          return;
        }
        if (err instanceof Error && err.message === "PHONE_USED_BY_STAFF") {
          res.status(409).json({ error: "Nomor HP ini sudah terdaftar untuk akun staf." });
          return;
        }
        res.status(500).json({ error: "Gagal membuat akun orang tua di Supabase." });
      }
    }
  );
  app2.get(
    "/api/sesi",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getSesiOverview());
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: sessions, error: sesiErr } = await admin.from("sesi_posyandu").select("id, tanggal, status, keterangan, created_at, updated_at").order("tanggal", { ascending: false }).limit(10);
        if (sesiErr) {
          res.status(500).json({ error: "Gagal memuat daftar sesi Posyandu." });
          return;
        }
        const recentSessions = sessions ?? [];
        const activeSession = recentSessions.find((s) => s.status === "dibuka") ?? null;
        const { count: totalSasaranAktif } = await admin.from("sasaran").select("id", { count: "exact", head: true }).eq("status_aktif", true);
        let visits = [];
        if (activeSession) {
          const { data: rawVisits, error: visitErr } = await admin.from("kunjungan").select(
            `
              id, sesi_id, sasaran_id, waktu_hadir, selesai_meja5,
              sasaran (
                id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
                balita_detail ( nama_ibu )
              ),
              pengukuran ( id ),
              hasil_gizi ( id ),
              konseling_meja4 ( id ),
              imunisasi_riwayat ( id ),
              vitamin_riwayat ( id ),
              pemeriksaan_ibu ( id )
            `
          ).eq("sesi_id", activeSession.id).order("waktu_hadir", { ascending: false });
          if (!visitErr && rawVisits) {
            visits = rawVisits.map((rv) => {
              const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
              const balitaObj = sObj?.balita_detail ? Array.isArray(sObj.balita_detail) ? sObj.balita_detail[0] : sObj.balita_detail : null;
              const hasPengukuran = Array.isArray(rv.pengukuran) ? rv.pengukuran.length > 0 : Boolean(rv.pengukuran);
              const hasHasilGizi = Array.isArray(rv.hasil_gizi) ? rv.hasil_gizi.length > 0 : Boolean(rv.hasil_gizi);
              const hasKonseling = Array.isArray(rv.konseling_meja4) ? rv.konseling_meja4.length > 0 : Boolean(rv.konseling_meja4);
              const hasImun = Array.isArray(rv.imunisasi_riwayat) && rv.imunisasi_riwayat.length > 0;
              const hasVit = Array.isArray(rv.vitamin_riwayat) && rv.vitamin_riwayat.length > 0;
              const hasIbu = Array.isArray(rv.pemeriksaan_ibu) && rv.pemeriksaan_ibu.length > 0;
              return {
                id: rv.id,
                sesi_id: rv.sesi_id,
                sasaran_id: rv.sasaran_id,
                waktu_hadir: rv.waktu_hadir,
                selesai_meja5: Boolean(rv.selesai_meja5),
                sudah_ditimbang: hasPengukuran,
                sudah_dicatat_kms: hasHasilGizi || hasPengukuran,
                sudah_konseling: hasKonseling,
                sudah_meja5: Boolean(rv.selesai_meja5) || hasImun || hasVit || hasIbu,
                sasaran: {
                  id: sObj.id,
                  kategori: sObj.kategori,
                  nik: sObj.nik,
                  nama: sObj.nama,
                  jenis_kelamin: sObj.jenis_kelamin,
                  tgl_lahir: sObj.tgl_lahir,
                  rt: sObj.rt,
                  rw: sObj.rw,
                  nama_ibu: balitaObj?.nama_ibu ?? null
                }
              };
            });
          }
        }
        res.json({
          activeSession,
          recentSessions,
          totalSasaranAktif: totalSasaranAktif ?? 0,
          visits
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat ringkasan sesi Posyandu." });
      }
    }
  );
  app2.post(
    "/api/sesi/buka",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = bukaSesiSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pembukaan sesi tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const session = previewStore.bukaSesi(user.id, parsed.data.tanggal, parsed.data.keterangan);
          res.status(201).json({ session });
        } catch (err) {
          if (err instanceof Error && err.message === "ACTIVE_SESSION_EXISTS") {
            res.status(409).json({
              error: "Masih ada sesi Posyandu yang dibuka. Tutup sesi tersebut terlebih dahulu."
            });
            return;
          }
          if (err instanceof Error && err.message === "DUPLICATE_DATE") {
            res.status(409).json({
              error: "Sesi Posyandu untuk tanggal ini sudah pernah dibuat."
            });
            return;
          }
          res.status(500).json({ error: "Gagal membuka sesi Posyandu." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: openCheck } = await admin.from("sesi_posyandu").select("id, tanggal").eq("status", "dibuka").maybeSingle();
        if (openCheck) {
          res.status(409).json({
            error: `Masih ada sesi tanggal ${openCheck.tanggal} yang berstatus dibuka. Tutup sesi tersebut terlebih dahulu.`
          });
          return;
        }
        const { data: created, error } = await admin.from("sesi_posyandu").insert({
          tanggal: parsed.data.tanggal,
          status: "dibuka",
          keterangan: parsed.data.keterangan || "",
          created_by: user.id
        }).select().single();
        if (error || !created) {
          if (error?.code === "23505") {
            res.status(409).json({
              error: "Sesi Posyandu untuk tanggal tersebut sudah pernah dibuat atau masih ada sesi dibuka."
            });
            return;
          }
          res.status(500).json({ error: "Gagal membuka sesi Posyandu." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "OPEN_SESI",
          tabel: "sesi_posyandu",
          record_id: created.id,
          created_by: user.id
        });
        res.status(201).json({ session: created });
      } catch {
        res.status(500).json({ error: "Gagal membuka sesi Posyandu." });
      }
    }
  );
  app2.post(
    "/api/sesi/:id/tutup",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const sesiId = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const session = previewStore.tutupSesi(user.id, sesiId);
          res.json({ session });
        } catch {
          res.status(404).json({ error: "Sesi Posyandu tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data, error } = await admin.from("sesi_posyandu").update({ status: "ditutup" }).eq("id", sesiId).select().single();
        if (error || !data) {
          res.status(404).json({ error: "Sesi Posyandu tidak ditemukan." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "CLOSE_SESI",
          tabel: "sesi_posyandu",
          record_id: sesiId,
          created_by: user.id
        });
        res.json({ session: data });
      } catch {
        res.status(500).json({ error: "Gagal menutup sesi Posyandu." });
      }
    }
  );
  app2.post(
    "/api/kunjungan",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = daftarHadirSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pendaftaran kehadiran tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const visit = previewStore.daftarHadir(
            user.id,
            parsed.data.sesi_id,
            parsed.data.sasaran_id
          );
          res.status(201).json({ visit });
        } catch (err) {
          if (err instanceof Error && err.message === "NO_ACTIVE_SESSION") {
            res.status(400).json({ error: "Belum ada sesi posyandu dibuka." });
            return;
          }
          if (err instanceof Error && err.message === "SASARAN_NOT_ACTIVE") {
            res.status(400).json({ error: "Sasaran tidak ditemukan atau berstatus nonaktif." });
            return;
          }
          if (err instanceof Error && err.message === "ALREADY_REGISTERED") {
            res.status(409).json({ error: "Sasaran sudah tercatat hadir pada sesi ini." });
            return;
          }
          res.status(500).json({ error: "Gagal mencatat kehadiran." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: sesi } = await admin.from("sesi_posyandu").select("id, status").eq("id", parsed.data.sesi_id).maybeSingle();
        if (!sesi || sesi.status !== "dibuka") {
          res.status(400).json({ error: "Belum ada sesi posyandu dibuka." });
          return;
        }
        const { data: sasaran } = await admin.from("sasaran").select("id, status_aktif").eq("id", parsed.data.sasaran_id).maybeSingle();
        if (!sasaran || !sasaran.status_aktif) {
          res.status(400).json({ error: "Sasaran tidak ditemukan atau berstatus nonaktif." });
          return;
        }
        const { data: created, error } = await admin.from("kunjungan").insert({
          sesi_id: parsed.data.sesi_id,
          sasaran_id: parsed.data.sasaran_id,
          created_by: user.id
        }).select().single();
        if (error || !created) {
          if (error?.code === "23505") {
            res.status(409).json({ error: "Sasaran sudah tercatat hadir pada sesi ini." });
            return;
          }
          res.status(500).json({ error: "Gagal mencatat kehadiran." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "REGISTER_MEJA1",
          tabel: "kunjungan",
          record_id: created.id,
          created_by: user.id
        });
        res.status(201).json({ visit: created });
      } catch {
        res.status(500).json({ error: "Gagal mencatat kehadiran." });
      }
    }
  );
  app2.delete(
    "/api/kunjungan/:id",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const kunjunganId = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          previewStore.batalHadir(user.id, kunjunganId);
          res.json({ ok: true });
        } catch (err) {
          if (err instanceof Error && err.message === "NOT_FOUND") {
            res.status(404).json({ error: "Catatan kehadiran tidak ditemukan." });
            return;
          }
          if (err instanceof Error && err.message === "SESSION_CLOSED") {
            res.status(400).json({ error: "Sesi Posyandu sudah ditutup." });
            return;
          }
          if (err instanceof Error && err.message === "ALREADY_WEIGHED") {
            res.status(409).json({
              error: "Kehadiran tidak dapat dibatalkan karena sudah ditimbang di Meja 2."
            });
            return;
          }
          res.status(500).json({ error: "Gagal membatalkan kehadiran." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: visit } = await admin.from("kunjungan").select("id, sesi_id, sesi_posyandu ( status )").eq("id", kunjunganId).maybeSingle();
        if (!visit) {
          res.status(404).json({ error: "Catatan kehadiran tidak ditemukan." });
          return;
        }
        const sesiObj = Array.isArray(visit.sesi_posyandu) ? visit.sesi_posyandu[0] : visit.sesi_posyandu;
        if (!sesiObj || sesiObj.status !== "dibuka") {
          res.status(400).json({ error: "Sesi Posyandu sudah ditutup." });
          return;
        }
        const { count: pengukuranCount } = await admin.from("pengukuran").select("id", { count: "exact", head: true }).eq("kunjungan_id", kunjunganId);
        if ((pengukuranCount ?? 0) > 0) {
          res.status(409).json({
            error: "Kehadiran tidak dapat dibatalkan karena sudah ditimbang di Meja 2."
          });
          return;
        }
        await admin.from("kunjungan").delete().eq("id", kunjunganId);
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "CANCEL_MEJA1",
          tabel: "kunjungan",
          record_id: kunjunganId,
          created_by: user.id
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: "Gagal membatalkan kehadiran." });
      }
    }
  );
  app2.get(
    "/api/meja-2",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getMeja2Overview());
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: activeSession } = await admin.from("sesi_posyandu").select("id, tanggal, status, keterangan, created_at, updated_at").eq("status", "dibuka").maybeSingle();
        const { count: whoLmsCount } = await admin.from("who_lms").select("id", { count: "exact", head: true });
        if (!activeSession) {
          res.json({
            activeSession: null,
            whoLmsCount: whoLmsCount ?? 0,
            queue: []
          });
          return;
        }
        const { data: kbmRows } = await admin.from("kbm_rules").select("umur_bulan, kbm_gram");
        const kbmMap = /* @__PURE__ */ new Map();
        for (const r of kbmRows ?? []) {
          kbmMap.set(r.umur_bulan, r.kbm_gram);
        }
        const { data: rawVisits, error: visitErr } = await admin.from("kunjungan").select(
          `
            id, sesi_id, sasaran_id, waktu_hadir,
            sasaran (
              id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
              balita_detail ( nama_ibu )
            ),
            pengukuran (*),
            hasil_gizi (*)
          `
        ).eq("sesi_id", activeSession.id).order("waktu_hadir", { ascending: true });
        if (visitErr || !rawVisits) {
          res.status(500).json({ error: "Gagal memuat antrean Meja 2." });
          return;
        }
        const balitaIds = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          return sObj?.kategori === "balita" ? sObj.id : null;
        }).filter((id) => Boolean(id));
        const prevBySasaran = /* @__PURE__ */ new Map();
        if (balitaIds.length > 0) {
          const { data: prevVisits } = await admin.from("kunjungan").select(
            `
              sasaran_id,
              sesi_posyandu!inner ( tanggal ),
              pengukuran ( bb_kg, tb_cm ),
              hasil_gizi ( status_nt )
            `
          ).in("sasaran_id", balitaIds).neq("sesi_id", activeSession.id);
          for (const pv of prevVisits ?? []) {
            const sesiObj = Array.isArray(pv.sesi_posyandu) ? pv.sesi_posyandu[0] : pv.sesi_posyandu;
            const pengObj = Array.isArray(pv.pengukuran) ? pv.pengukuran[0] : pv.pengukuran;
            const hgObj = Array.isArray(pv.hasil_gizi) ? pv.hasil_gizi[0] : pv.hasil_gizi;
            if (!sesiObj?.tanggal || sesiObj.tanggal >= activeSession.tanggal) continue;
            if (!pengObj || pengObj.bb_kg === null || pengObj.bb_kg === void 0) continue;
            const existingBest = prevBySasaran.get(pv.sasaran_id);
            if (!existingBest || sesiObj.tanggal > existingBest.tanggal) {
              prevBySasaran.set(pv.sasaran_id, {
                tanggal: sesiObj.tanggal,
                bb_kg: Number(pengObj.bb_kg),
                tb_cm: pengObj.tb_cm !== null && pengObj.tb_cm !== void 0 ? Number(pengObj.tb_cm) : null,
                status_nt: hgObj?.status_nt ?? null
              });
            }
          }
        }
        const queue = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          const balitaObj = sObj?.balita_detail ? Array.isArray(sObj.balita_detail) ? sObj.balita_detail[0] : sObj.balita_detail : null;
          const pengObj = Array.isArray(rv.pengukuran) ? rv.pengukuran[0] : rv.pengukuran;
          const hgObj = Array.isArray(rv.hasil_gizi) ? rv.hasil_gizi[0] : rv.hasil_gizi;
          const umur = hitungUmurBulan(sObj.tgl_lahir, activeSession.tanggal);
          const kbmKey = Math.min(60, Math.max(0, umur.bulanPenuh));
          const kbmGram = sObj.kategori === "balita" ? kbmMap.get(kbmKey) ?? 200 : null;
          return {
            kunjungan_id: rv.id,
            sesi_id: rv.sesi_id,
            waktu_hadir: rv.waktu_hadir,
            umur_bulan: umur.bulanPenuh,
            kbm_gram: kbmGram,
            sasaran: {
              id: sObj.id,
              kategori: sObj.kategori,
              nik: sObj.nik,
              nama: sObj.nama,
              jenis_kelamin: sObj.jenis_kelamin,
              tgl_lahir: sObj.tgl_lahir,
              rt: sObj.rt,
              rw: sObj.rw,
              nama_ibu: balitaObj?.nama_ibu ?? null
            },
            previousMeasurement: sObj.kategori === "balita" ? prevBySasaran.get(sObj.id) ?? null : null,
            currentMeasurement: pengObj ? {
              ...pengObj,
              bb_kg: pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null,
              tb_cm: pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null,
              lingkar_kepala_cm: pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
              lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
              tfu_cm: pengObj.tfu_cm !== null ? Number(pengObj.tfu_cm) : null
            } : null,
            currentHasilGizi: hgObj ? {
              ...hgObj,
              z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
              z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
              z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null
            } : null
          };
        });
        res.json({
          activeSession,
          whoLmsCount: whoLmsCount ?? 0,
          queue
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat data Meja 2." });
      }
    }
  );
  app2.post(
    "/api/pengukuran",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = pengukuranInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pengukuran tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const result = previewStore.upsertPengukuran(user.id, parsed.data);
          res.json(result);
        } catch (err) {
          if (err instanceof Error && err.message === "KUNJUNGAN_NOT_FOUND") {
            res.status(404).json({ error: "Data kunjungan Meja 1 tidak ditemukan." });
            return;
          }
          if (err instanceof Error && err.message === "SESSION_CLOSED") {
            res.status(400).json({ error: "Sesi Posyandu sudah ditutup." });
            return;
          }
          res.status(500).json({ error: "Gagal menyimpan hasil pengukuran." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: visit, error: visitErr } = await admin.from("kunjungan").select(
          `
            id, sesi_id, sasaran_id,
            sesi_posyandu ( id, tanggal, status ),
            sasaran ( id, kategori, jenis_kelamin, tgl_lahir )
          `
        ).eq("id", parsed.data.kunjungan_id).maybeSingle();
        if (visitErr || !visit) {
          res.status(404).json({ error: "Data kunjungan Meja 1 tidak ditemukan." });
          return;
        }
        const sesiObj = Array.isArray(visit.sesi_posyandu) ? visit.sesi_posyandu[0] : visit.sesi_posyandu;
        const sasaranObj = Array.isArray(visit.sasaran) ? visit.sasaran[0] : visit.sasaran;
        if (!sesiObj || sesiObj.status !== "dibuka") {
          res.status(400).json({ error: "Sesi Posyandu sudah ditutup." });
          return;
        }
        if (!sasaranObj) {
          res.status(404).json({ error: "Data sasaran tidak ditemukan." });
          return;
        }
        const { data: savedPengukuran, error: upsertErr } = await admin.from("pengukuran").upsert(
          {
            kunjungan_id: visit.id,
            bb_kg: parsed.data.bb_kg,
            tb_cm: parsed.data.tb_cm,
            cara_ukur: parsed.data.cara_ukur,
            lingkar_kepala_cm: parsed.data.lingkar_kepala_cm,
            lila_cm: parsed.data.lila_cm,
            tekanan_darah_sistol: parsed.data.tekanan_darah_sistol,
            tekanan_darah_diastol: parsed.data.tekanan_darah_diastol,
            gula_darah: parsed.data.gula_darah,
            tfu_cm: parsed.data.tfu_cm,
            djj: parsed.data.djj,
            catatan: parsed.data.catatan ?? "",
            created_by: user.id
          },
          { onConflict: "kunjungan_id" }
        ).select().single();
        if (upsertErr || !savedPengukuran) {
          res.status(500).json({ error: "Gagal menyimpan hasil pengukuran." });
          return;
        }
        let savedHasilGizi = null;
        let whoLmsMissing = false;
        if (sasaranObj.kategori === "balita") {
          const { bulanPenuh } = hitungUmurBulan(sasaranObj.tgl_lahir, sesiObj.tanggal);
          const typedLms = await fetchAllWhoLmsRows(
            admin,
            sasaranObj.jenis_kelamin
          );
          whoLmsMissing = typedLms.length === 0;
          const { z_bbu, z_tbu, z_bbtb } = computeBalitaZScoresFromLms(
            typedLms,
            bulanPenuh,
            parsed.data.bb_kg,
            parsed.data.tb_cm,
            parsed.data.cara_ukur
          );
          const { data: prevVisits } = await admin.from("kunjungan").select(
            `
              id,
              sesi_posyandu!inner ( tanggal ),
              pengukuran ( bb_kg ),
              hasil_gizi ( status_nt )
            `
          ).eq("sasaran_id", sasaranObj.id).neq("id", visit.id);
          let prevBest = null;
          for (const pv of prevVisits ?? []) {
            const ps = Array.isArray(pv.sesi_posyandu) ? pv.sesi_posyandu[0] : pv.sesi_posyandu;
            const pp = Array.isArray(pv.pengukuran) ? pv.pengukuran[0] : pv.pengukuran;
            const ph = Array.isArray(pv.hasil_gizi) ? pv.hasil_gizi[0] : pv.hasil_gizi;
            if (!ps?.tanggal || ps.tanggal >= sesiObj.tanggal) continue;
            if (!pp || pp.bb_kg === null || pp.bb_kg === void 0) continue;
            if (!prevBest || ps.tanggal > prevBest.tanggal) {
              prevBest = {
                tanggal: ps.tanggal,
                bb_kg: Number(pp.bb_kg),
                status_nt: ph?.status_nt ?? null
              };
            }
          }
          const kbmKey = Math.min(60, Math.max(0, bulanPenuh));
          const { data: kbmRow } = await admin.from("kbm_rules").select("kbm_gram").eq("umur_bulan", kbmKey).maybeSingle();
          const nt = parsed.data.bb_kg !== null ? evaluasiStatusNT({
            bbSekarangKg: parsed.data.bb_kg,
            tanggalSekarang: sesiObj.tanggal,
            umurBulanSekarang: bulanPenuh,
            kbmGram: kbmRow?.kbm_gram ?? 200,
            pengukuranSebelumnya: prevBest
          }) : null;
          const { data: upsertedHg, error: hgErr } = await admin.from("hasil_gizi").upsert(
            {
              kunjungan_id: visit.id,
              umur_bulan: bulanPenuh,
              z_bbu,
              z_tbu,
              z_bbtb,
              status_bbu: klasifikasiBBU(z_bbu),
              status_tbu: klasifikasiTBU(z_tbu),
              status_bbtb: klasifikasiBBTB(z_bbtb),
              kenaikan_bb_gram: nt?.kenaikan_bb_gram ?? null,
              status_nt: nt?.status_nt ?? null,
              flag_2t: nt?.flag_2t ?? false,
              flag_bgm: isBGM(z_bbu),
              dihitung_at: (/* @__PURE__ */ new Date()).toISOString(),
              created_by: user.id
            },
            { onConflict: "kunjungan_id" }
          ).select().single();
          if (!hgErr && upsertedHg) {
            savedHasilGizi = {
              ...upsertedHg,
              z_bbu: upsertedHg.z_bbu !== null ? Number(upsertedHg.z_bbu) : null,
              z_tbu: upsertedHg.z_tbu !== null ? Number(upsertedHg.z_tbu) : null,
              z_bbtb: upsertedHg.z_bbtb !== null ? Number(upsertedHg.z_bbtb) : null
            };
          }
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "RECORD_PENGUKURAN",
          tabel: "pengukuran",
          record_id: savedPengukuran.id,
          created_by: user.id
        });
        res.json({
          pengukuran: savedPengukuran,
          hasilGizi: savedHasilGizi,
          whoLmsMissing
        });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan hasil pengukuran." });
      }
    }
  );
  app2.get(
    "/api/referensi/status",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getReferensiStatus());
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const [
          { count: whoLmsCount },
          { data: kbmRules },
          { count: imunisasiCount },
          { count: bbuL },
          { count: bbuP },
          { count: tbuL },
          { count: tbuP },
          { count: bbtbL },
          { count: bbtbP }
        ] = await Promise.all([
          admin.from("who_lms").select("id", { count: "exact", head: true }),
          admin.from("kbm_rules").select("umur_bulan, kbm_gram").order("umur_bulan", { ascending: true }),
          admin.from("imunisasi_master").select("id", { count: "exact", head: true }),
          admin.from("who_lms").select("id", { count: "exact", head: true }).eq("indikator", "bbu").eq("jenis_kelamin", "L"),
          admin.from("who_lms").select("id", { count: "exact", head: true }).eq("indikator", "bbu").eq("jenis_kelamin", "P"),
          admin.from("who_lms").select("id", { count: "exact", head: true }).eq("indikator", "tbu").eq("jenis_kelamin", "L"),
          admin.from("who_lms").select("id", { count: "exact", head: true }).eq("indikator", "tbu").eq("jenis_kelamin", "P"),
          admin.from("who_lms").select("id", { count: "exact", head: true }).eq("indikator", "bbtb").eq("jenis_kelamin", "L"),
          admin.from("who_lms").select("id", { count: "exact", head: true }).eq("indikator", "bbtb").eq("jenis_kelamin", "P")
        ]);
        const whoLmsBreakdown = {
          bbu_L: bbuL ?? 0,
          bbu_P: bbuP ?? 0,
          tbu_L: tbuL ?? 0,
          tbu_P: tbuP ?? 0,
          bbtb_L: bbtbL ?? 0,
          bbtb_P: bbtbP ?? 0
        };
        res.json({
          whoLmsCount: whoLmsCount ?? 0,
          whoLmsBreakdown,
          kbmRules: kbmRules ?? [],
          imunisasiCount: imunisasiCount ?? 0
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat status tabel referensi medis." });
      }
    }
  );
  async function upsertWhoLmsAndRecalculateSupabase(admin, userId, rows) {
    const dedupMap = /* @__PURE__ */ new Map();
    for (const r of rows) {
      const roundedAcuan = Math.round(r.nilai_acuan * 100) / 100;
      const key = `${r.indikator}|${r.jenis_kelamin}|${r.acuan}|${roundedAcuan.toFixed(2)}`;
      dedupMap.set(key, { ...r, nilai_acuan: roundedAcuan });
    }
    const uniqueRows = Array.from(dedupMap.values());
    const chunkSize = 500;
    for (let i = 0; i < uniqueRows.length; i += chunkSize) {
      const chunk = uniqueRows.slice(i, i + chunkSize).map((r) => ({
        indikator: r.indikator,
        jenis_kelamin: r.jenis_kelamin,
        acuan: r.acuan,
        nilai_acuan: r.nilai_acuan,
        L: r.L,
        M: r.M,
        S: r.S,
        created_by: userId
      }));
      const { error } = await admin.from("who_lms").upsert(chunk, { onConflict: "indikator,jenis_kelamin,acuan,nilai_acuan" });
      if (error) {
        throw new Error(`Gagal menyimpan baris WHO LMS: ${error.message}`);
      }
    }
    let recalculatedCount = 0;
    const allLms = await fetchAllWhoLmsRows(admin);
    const { data: visitRows } = await admin.from("kunjungan").select(
      `
        id,
        sasaran!inner ( kategori, jenis_kelamin, tgl_lahir ),
        sesi_posyandu!inner ( tanggal ),
        pengukuran!inner ( bb_kg, tb_cm, cara_ukur ),
        hasil_gizi ( id, umur_bulan, z_bbu, z_tbu, z_bbtb, status_bbu, status_tbu, status_bbtb, kenaikan_bb_gram, status_nt, flag_2t, flag_bgm )
      `
    ).eq("sasaran.kategori", "balita");
    if (visitRows && visitRows.length > 0 && allLms.length > 0) {
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const hgUpserts = [];
      for (const vr of visitRows) {
        const sasObj = Array.isArray(vr.sasaran) ? vr.sasaran[0] : vr.sasaran;
        const sesiObj = Array.isArray(vr.sesi_posyandu) ? vr.sesi_posyandu[0] : vr.sesi_posyandu;
        const pengObj = Array.isArray(vr.pengukuran) ? vr.pengukuran[0] : vr.pengukuran;
        const hgObj = Array.isArray(vr.hasil_gizi) ? vr.hasil_gizi[0] : vr.hasil_gizi;
        if (!sasObj || !sesiObj?.tanggal || !pengObj) continue;
        const lmsGender = allLms.filter((r) => r.jenis_kelamin === sasObj.jenis_kelamin);
        if (lmsGender.length === 0) continue;
        const { bulanPenuh } = hitungUmurBulan(sasObj.tgl_lahir, sesiObj.tanggal);
        const bbKg = pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null;
        const tbCm = pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null;
        const computed = computeBalitaZScoresFromLms(
          lmsGender,
          bulanPenuh,
          bbKg,
          tbCm,
          pengObj.cara_ukur ?? null
        );
        const nextZ_bbu = computed.z_bbu ?? (hgObj?.z_bbu !== null && hgObj?.z_bbu !== void 0 ? Number(hgObj.z_bbu) : null);
        const nextZ_tbu = computed.z_tbu ?? (hgObj?.z_tbu !== null && hgObj?.z_tbu !== void 0 ? Number(hgObj.z_tbu) : null);
        const nextZ_bbtb = computed.z_bbtb ?? (hgObj?.z_bbtb !== null && hgObj?.z_bbtb !== void 0 ? Number(hgObj.z_bbtb) : null);
        hgUpserts.push({
          kunjungan_id: vr.id,
          umur_bulan: hgObj?.umur_bulan ?? bulanPenuh,
          z_bbu: nextZ_bbu,
          z_tbu: nextZ_tbu,
          z_bbtb: nextZ_bbtb,
          status_bbu: computed.status_bbu ?? hgObj?.status_bbu ?? null,
          status_tbu: computed.status_tbu ?? hgObj?.status_tbu ?? null,
          status_bbtb: computed.status_bbtb ?? hgObj?.status_bbtb ?? null,
          kenaikan_bb_gram: hgObj?.kenaikan_bb_gram ?? null,
          status_nt: hgObj?.status_nt ?? null,
          flag_2t: Boolean(hgObj?.flag_2t),
          flag_bgm: nextZ_bbu !== null ? isBGM(nextZ_bbu) : Boolean(hgObj?.flag_bgm),
          dihitung_at: nowIso,
          created_by: userId
        });
      }
      for (let i = 0; i < hgUpserts.length; i += 200) {
        const batch = hgUpserts.slice(i, i + 200);
        const { error: hgUpsertErr } = await admin.from("hasil_gizi").upsert(batch, { onConflict: "kunjungan_id" });
        if (!hgUpsertErr) {
          recalculatedCount += batch.length;
        }
      }
    }
    await admin.from("audit_log").insert({
      user_id: userId,
      aksi: "IMPORT_WHO_LMS",
      tabel: "who_lms",
      record_id: null,
      created_by: userId
    });
    return { importedCount: uniqueRows.length, recalculatedCount };
  }
  app2.post(
    "/api/referensi/who-lms/import",
    requireAuth(["admin"]),
    async (req, res) => {
      const parsed = whoLmsImportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Format baris WHO LMS tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        const result = previewStore.importWhoLms(user.id, parsed.data.rows);
        res.json(result);
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const result = await upsertWhoLmsAndRecalculateSupabase(admin, user.id, parsed.data.rows);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Gagal mengimpor data WHO LMS."
        });
      }
    }
  );
  app2.post(
    "/api/referensi/who-lms/sync-official",
    requireAuth(["admin"]),
    async (req, res) => {
      const user = req.userProfile;
      const env = getSupabaseEnv();
      try {
        const officialRows = await fetchOfficialWhoLmsFromWhoInt();
        if (officialRows.length === 0) {
          res.status(502).json({ error: "Tidak ada baris valid dari tabel resmi WHO." });
          return;
        }
        if (!env.isConfigured) {
          const result2 = previewStore.importWhoLms(user.id, officialRows);
          res.json(result2);
          return;
        }
        const admin = createSupabaseAdminClient();
        const result = await upsertWhoLmsAndRecalculateSupabase(admin, user.id, officialRows);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : "Gagal mengunduh dan menyinkronkan standar WHO resmi."
        });
      }
    }
  );
  app2.put(
    "/api/referensi/kbm-rules",
    requireAuth(["admin"]),
    async (req, res) => {
      const parsed = updateKbmRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Aturan KBM tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        const updated = previewStore.updateKbmRules(user.id, parsed.data.rules);
        res.json({ kbmRules: updated });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const rows = parsed.data.rules.map((r) => ({
          umur_bulan: r.umur_bulan,
          kbm_gram: r.kbm_gram,
          created_by: user.id
        }));
        const { error } = await admin.from("kbm_rules").upsert(rows, { onConflict: "umur_bulan" });
        if (error) {
          res.status(500).json({ error: "Gagal memperbarui aturan KBM." });
          return;
        }
        const { data: latest } = await admin.from("kbm_rules").select("umur_bulan, kbm_gram").order("umur_bulan", { ascending: true });
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "UPDATE_KBM_RULES",
          tabel: "kbm_rules",
          record_id: null,
          created_by: user.id
        });
        res.json({ kbmRules: latest ?? [] });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui aturan KBM." });
      }
    }
  );
  app2.get(
    "/api/kms/:id",
    requireAuth(["admin", "kader", "bidan", "orang_tua"]),
    async (req, res) => {
      const sasaranId = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        if (user.role === "orang_tua" && !previewStore.isParentLinkedToSasaran(user.id, sasaranId)) {
          res.status(403).json({ error: "Anda tidak memiliki akses ke KMS anak ini." });
          return;
        }
        try {
          res.json(previewStore.getKmsDetail(sasaranId));
        } catch {
          res.status(404).json({ error: "Data KMS balita tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        if (user.role === "orang_tua") {
          const { data: linkRow } = await admin.from("parent_links").select("id").eq("user_id", user.id).eq("sasaran_id", sasaranId).maybeSingle();
          if (!linkRow) {
            res.status(403).json({ error: "Anda tidak memiliki akses ke KMS anak ini." });
            return;
          }
        }
        const { data: childRow, error: childErr } = await admin.from("sasaran").select(
          `
            id, kategori, nik, nama, jenis_kelamin, tgl_lahir, alamat, rt, rw, no_hp, status_aktif, created_at, updated_at,
            balita_detail (*)
          `
        ).eq("id", sasaranId).maybeSingle();
        if (childErr || !childRow || childRow.kategori !== "balita") {
          res.status(404).json({ error: "Data KMS balita tidak ditemukan." });
          return;
        }
        const balitaObj = Array.isArray(childRow.balita_detail) ? childRow.balita_detail[0] : childRow.balita_detail;
        const child = {
          id: childRow.id,
          kategori: childRow.kategori,
          nik: childRow.nik,
          nama: childRow.nama,
          jenis_kelamin: childRow.jenis_kelamin,
          tgl_lahir: childRow.tgl_lahir,
          alamat: childRow.alamat,
          rt: childRow.rt,
          rw: childRow.rw,
          no_hp: childRow.no_hp,
          status_aktif: childRow.status_aktif,
          created_at: childRow.created_at,
          updated_at: childRow.updated_at,
          balita_detail: balitaObj ?? null,
          ibu_detail: null
        };
        const [typedLms, { data: kbmRows }, { data: visitRows }] = await Promise.all([
          fetchAllWhoLmsRows(admin, child.jenis_kelamin),
          admin.from("kbm_rules").select("umur_bulan, kbm_gram"),
          admin.from("kunjungan").select(
            `
              id, sesi_id,
              sesi_posyandu!inner ( tanggal ),
              pengukuran (*),
              hasil_gizi (*)
            `
          ).eq("sasaran_id", sasaranId)
        ]);
        const kbmMap = /* @__PURE__ */ new Map();
        for (const r of kbmRows ?? []) {
          kbmMap.set(r.umur_bulan, r.kbm_gram);
        }
        const history = [];
        for (const vr of visitRows ?? []) {
          const sesiObj = Array.isArray(vr.sesi_posyandu) ? vr.sesi_posyandu[0] : vr.sesi_posyandu;
          const pengObj = Array.isArray(vr.pengukuran) ? vr.pengukuran[0] : vr.pengukuran;
          const hgObj = Array.isArray(vr.hasil_gizi) ? vr.hasil_gizi[0] : vr.hasil_gizi;
          if (!sesiObj?.tanggal || !pengObj) continue;
          const umurBulan = hgObj?.umur_bulan ?? hitungUmurBulan(child.tgl_lahir, sesiObj.tanggal).bulanPenuh;
          const kbmKey = Math.min(60, Math.max(0, umurBulan));
          const bbKg = pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null;
          const tbCm = pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null;
          const caraUkur = pengObj.cara_ukur ?? null;
          const storedZ_bbu = hgObj?.z_bbu !== null && hgObj?.z_bbu !== void 0 ? Number(hgObj.z_bbu) : null;
          const storedZ_tbu = hgObj?.z_tbu !== null && hgObj?.z_tbu !== void 0 ? Number(hgObj.z_tbu) : null;
          const storedZ_bbtb = hgObj?.z_bbtb !== null && hgObj?.z_bbtb !== void 0 ? Number(hgObj.z_bbtb) : null;
          const fallbackZ = typedLms.length > 0 && (bbKg !== null && storedZ_bbu === null || tbCm !== null && (storedZ_tbu === null || bbKg !== null && storedZ_bbtb === null)) ? computeBalitaZScoresFromLms(typedLms, umurBulan, bbKg, tbCm, caraUkur) : null;
          const z_bbu = storedZ_bbu ?? fallbackZ?.z_bbu ?? null;
          const z_tbu = storedZ_tbu ?? fallbackZ?.z_tbu ?? null;
          const z_bbtb = storedZ_bbtb ?? fallbackZ?.z_bbtb ?? null;
          history.push({
            kunjungan_id: vr.id,
            sesi_id: vr.sesi_id,
            tanggal: sesiObj.tanggal,
            umur_bulan: umurBulan,
            bb_kg: bbKg,
            tb_cm: tbCm,
            cara_ukur: caraUkur,
            lingkar_kepala_cm: pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
            lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
            catatan: pengObj.catatan ?? "",
            kbm_gram: kbmMap.get(kbmKey) ?? 200,
            z_bbu,
            z_tbu,
            z_bbtb,
            status_bbu: hgObj?.status_bbu ?? (z_bbu !== null ? klasifikasiBBU(z_bbu) : null),
            status_tbu: hgObj?.status_tbu ?? (z_tbu !== null ? klasifikasiTBU(z_tbu) : null),
            status_bbtb: hgObj?.status_bbtb ?? (z_bbtb !== null ? klasifikasiBBTB(z_bbtb) : null),
            kenaikan_bb_gram: hgObj?.kenaikan_bb_gram ?? null,
            status_nt: hgObj?.status_nt ?? null,
            flag_2t: Boolean(hgObj?.flag_2t),
            flag_bgm: Boolean(hgObj?.flag_bgm) || isBGM(z_bbu)
          });
        }
        history.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
        res.json({
          child,
          whoLmsCount: typedLms.length,
          lmsBands: {
            bbu: hitungKurvaReferensiLms(
              typedLms.filter((r) => r.indikator === "bbu" && r.acuan === "umur_bulan")
            ),
            tbu: hitungKurvaReferensiLms(
              typedLms.filter((r) => r.indikator === "tbu" && r.acuan === "umur_bulan")
            ),
            bbtb: hitungKurvaReferensiLms(
              typedLms.filter((r) => r.indikator === "bbtb" && r.acuan === "tinggi_cm")
            )
          },
          history
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat data KMS Digital." });
      }
    }
  );
  app2.get(
    "/api/meja-5",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getMeja5Overview());
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const [{ data: masterRows }, { data: activeSession }] = await Promise.all([
          admin.from("imunisasi_master").select("id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan").order("urutan", { ascending: true }),
          admin.from("sesi_posyandu").select("id, tanggal, status, keterangan, created_at, updated_at").eq("status", "dibuka").maybeSingle()
        ]);
        const imunisasiMaster = masterRows ?? [];
        if (!activeSession) {
          res.json({ activeSession: null, imunisasiMaster, queue: [] });
          return;
        }
        const { data: rawVisits, error: visitErr } = await admin.from("kunjungan").select(
          `
            id, sesi_id, sasaran_id, waktu_hadir, selesai_meja5,
            sasaran (
              id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
              balita_detail ( nama_ibu )
            ),
            pengukuran (*),
            hasil_gizi (*),
            pemeriksaan_ibu (*)
          `
        ).eq("sesi_id", activeSession.id).order("waktu_hadir", { ascending: true });
        if (visitErr || !rawVisits) {
          res.status(500).json({ error: "Gagal memuat antrean Meja 5." });
          return;
        }
        const sasaranIds = rawVisits.map((rv) => rv.sasaran_id);
        let imHistoryAll = [];
        let vitHistoryAll = [];
        if (sasaranIds.length > 0) {
          const [{ data: imRows }, { data: vitRows }] = await Promise.all([
            admin.from("imunisasi_riwayat").select("id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no").in("sasaran_id", sasaranIds).order("tanggal_diberikan", { ascending: false }),
            admin.from("vitamin_riwayat").select("id, sasaran_id, jenis, tanggal, kunjungan_id").in("sasaran_id", sasaranIds).order("tanggal", { ascending: false })
          ]);
          imHistoryAll = imRows ?? [];
          vitHistoryAll = vitRows ?? [];
        }
        const queue = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          const balitaObj = sObj?.balita_detail ? Array.isArray(sObj.balita_detail) ? sObj.balita_detail[0] : sObj.balita_detail : null;
          const pengObj = Array.isArray(rv.pengukuran) ? rv.pengukuran[0] : rv.pengukuran;
          const hgObj = Array.isArray(rv.hasil_gizi) ? rv.hasil_gizi[0] : rv.hasil_gizi;
          const ibuObj = Array.isArray(rv.pemeriksaan_ibu) ? rv.pemeriksaan_ibu[0] : rv.pemeriksaan_ibu;
          const umur = hitungUmurBulan(sObj.tgl_lahir, activeSession.tanggal);
          return {
            kunjungan_id: rv.id,
            sesi_id: rv.sesi_id,
            waktu_hadir: rv.waktu_hadir,
            selesai_meja5: Boolean(rv.selesai_meja5),
            umur_bulan: umur.bulanPenuh,
            sasaran: {
              id: sObj.id,
              kategori: sObj.kategori,
              nik: sObj.nik,
              nama: sObj.nama,
              jenis_kelamin: sObj.jenis_kelamin,
              tgl_lahir: sObj.tgl_lahir,
              rt: sObj.rt,
              rw: sObj.rw,
              nama_ibu: balitaObj?.nama_ibu ?? null
            },
            pengukuran: pengObj ? {
              ...pengObj,
              bb_kg: pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null,
              tb_cm: pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null,
              lingkar_kepala_cm: pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
              lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
              tfu_cm: pengObj.tfu_cm !== null ? Number(pengObj.tfu_cm) : null
            } : null,
            hasilGizi: hgObj ? {
              ...hgObj,
              z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
              z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
              z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null
            } : null,
            imunisasiRiwayat: imHistoryAll.filter((r) => r.sasaran_id === sObj.id),
            vitaminRiwayat: vitHistoryAll.filter((r) => r.sasaran_id === sObj.id),
            pemeriksaanIbu: ibuObj ?? null
          };
        });
        res.json({
          activeSession,
          imunisasiMaster,
          queue
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat data Meja 5." });
      }
    }
  );
  app2.post(
    "/api/meja-5/imunisasi",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const parsed = catatImunisasiSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pencatatan imunisasi tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const record = previewStore.catatImunisasi(user.id, user.role, parsed.data);
          res.status(201).json({ record });
        } catch (err) {
          if (err instanceof Error && err.message === "FORBIDDEN") {
            res.status(403).json({ error: "Hanya Bidan atau Admin yang dapat mencatat imunisasi." });
            return;
          }
          res.status(400).json({ error: "Gagal mencatat imunisasi." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: inserted, error } = await admin.from("imunisasi_riwayat").insert({
          sasaran_id: parsed.data.sasaran_id,
          imunisasi_id: parsed.data.imunisasi_id,
          tanggal_diberikan: parsed.data.tanggal_diberikan,
          kunjungan_id: parsed.data.kunjungan_id || null,
          diberikan_oleh: user.id,
          batch_no: parsed.data.batch_no || null,
          created_by: user.id
        }).select().single();
        if (error || !inserted) {
          res.status(500).json({ error: "Gagal menyimpan riwayat imunisasi." });
          return;
        }
        if (parsed.data.kunjungan_id) {
          await admin.from("kunjungan").update({ selesai_meja5: true }).eq("id", parsed.data.kunjungan_id);
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "RECORD_IMUNISASI",
          tabel: "imunisasi_riwayat",
          record_id: inserted.id,
          created_by: user.id
        });
        res.status(201).json({ record: inserted });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan riwayat imunisasi." });
      }
    }
  );
  app2.delete(
    "/api/meja-5/imunisasi/:id",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const id = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          previewStore.hapusImunisasi(user.id, user.role, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: "Catatan imunisasi tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        await admin.from("imunisasi_riwayat").delete().eq("id", id);
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "DELETE_IMUNISASI",
          tabel: "imunisasi_riwayat",
          record_id: id,
          created_by: user.id
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: "Gagal menghapus catatan imunisasi." });
      }
    }
  );
  app2.post(
    "/api/meja-5/vitamin",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const parsed = catatVitaminSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data vitamin/obat cacing tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const record = previewStore.catatVitamin(user.id, user.role, parsed.data);
          res.status(201).json({ record });
        } catch {
          res.status(400).json({ error: "Gagal mencatat vitamin/obat cacing." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: inserted, error } = await admin.from("vitamin_riwayat").insert({
          sasaran_id: parsed.data.sasaran_id,
          jenis: parsed.data.jenis,
          tanggal: parsed.data.tanggal,
          kunjungan_id: parsed.data.kunjungan_id || null,
          created_by: user.id
        }).select().single();
        if (error || !inserted) {
          res.status(500).json({ error: "Gagal menyimpan catatan vitamin." });
          return;
        }
        if (parsed.data.kunjungan_id) {
          await admin.from("kunjungan").update({ selesai_meja5: true }).eq("id", parsed.data.kunjungan_id);
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "RECORD_VITAMIN",
          tabel: "vitamin_riwayat",
          record_id: inserted.id,
          created_by: user.id
        });
        res.status(201).json({ record: inserted });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan catatan vitamin." });
      }
    }
  );
  app2.delete(
    "/api/meja-5/vitamin/:id",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const id = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          previewStore.hapusVitamin(user.id, user.role, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: "Catatan vitamin tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        await admin.from("vitamin_riwayat").delete().eq("id", id);
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "DELETE_VITAMIN",
          tabel: "vitamin_riwayat",
          record_id: id,
          created_by: user.id
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: "Gagal menghapus catatan vitamin." });
      }
    }
  );
  app2.post(
    "/api/meja-5/pemeriksaan-ibu",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const parsed = catatPemeriksaanIbuSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pemeriksaan ibu tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const record = previewStore.catatPemeriksaanIbu(user.id, user.role, parsed.data);
          res.json({ record });
        } catch {
          res.status(400).json({ error: "Gagal menyimpan pemeriksaan ibu." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: existing } = await admin.from("pemeriksaan_ibu").select("id").eq("kunjungan_id", parsed.data.kunjungan_id).maybeSingle();
        let saved = null;
        if (existing) {
          const { data: updated, error } = await admin.from("pemeriksaan_ibu").update({
            jenis: parsed.data.jenis,
            data_hasil: parsed.data.data_hasil,
            tablet_fe_diberikan: parsed.data.tablet_fe_diberikan,
            rujukan: parsed.data.rujukan,
            tujuan_rujukan: parsed.data.tujuan_rujukan || ""
          }).eq("id", existing.id).select().single();
          if (error || !updated) {
            res.status(500).json({ error: "Gagal memperbarui pemeriksaan ibu." });
            return;
          }
          saved = updated;
        } else {
          const { data: inserted, error } = await admin.from("pemeriksaan_ibu").insert({
            kunjungan_id: parsed.data.kunjungan_id,
            jenis: parsed.data.jenis,
            data_hasil: parsed.data.data_hasil,
            tablet_fe_diberikan: parsed.data.tablet_fe_diberikan,
            rujukan: parsed.data.rujukan,
            tujuan_rujukan: parsed.data.tujuan_rujukan || "",
            created_by: user.id
          }).select().single();
          if (error || !inserted) {
            res.status(500).json({ error: "Gagal menyimpan pemeriksaan ibu." });
            return;
          }
          saved = inserted;
        }
        await admin.from("kunjungan").update({ selesai_meja5: true }).eq("id", parsed.data.kunjungan_id);
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "RECORD_PEMERIKSAAN_IBU",
          tabel: "pemeriksaan_ibu",
          record_id: saved.id,
          created_by: user.id
        });
        res.json({ record: saved });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan pemeriksaan ibu." });
      }
    }
  );
  app2.post(
    "/api/meja-5/selesai",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const parsed = selesaiMeja5Schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Permintaan status Meja 5 tidak valid." });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          previewStore.setSelesaiMeja5(
            user.id,
            user.role,
            parsed.data.kunjungan_id,
            parsed.data.selesai
          );
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: "Kunjungan tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { error } = await admin.from("kunjungan").update({ selesai_meja5: parsed.data.selesai }).eq("id", parsed.data.kunjungan_id);
        if (error) {
          res.status(500).json({ error: "Gagal memperbarui status Meja 5." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "TOGGLE_SELESAI_MEJA5",
          tabel: "kunjungan",
          record_id: parsed.data.kunjungan_id,
          created_by: user.id
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui status Meja 5." });
      }
    }
  );
  app2.get(
    "/api/imunisasi",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getImunisasiOverview());
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const [{ data: masterRows }, { data: balitaRows }, { data: riwayatRows }] = await Promise.all([
          admin.from("imunisasi_master").select("id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan").order("urutan", { ascending: true }),
          admin.from("sasaran").select(
            `
                id, kategori, nik, nama, jenis_kelamin, tgl_lahir, alamat, rt, rw, no_hp, status_aktif, created_at, updated_at,
                balita_detail (*)
              `
          ).eq("kategori", "balita").eq("status_aktif", true).order("nama", { ascending: true }),
          admin.from("imunisasi_riwayat").select("id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no").order("tanggal_diberikan", { ascending: false })
        ]);
        const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
        const allRiwayat = riwayatRows ?? [];
        const balitaList = (balitaRows ?? []).map((raw) => {
          const balitaObj = Array.isArray(raw.balita_detail) ? raw.balita_detail[0] : raw.balita_detail;
          const sasaran = {
            id: raw.id,
            kategori: raw.kategori,
            nik: raw.nik,
            nama: raw.nama,
            jenis_kelamin: raw.jenis_kelamin,
            tgl_lahir: raw.tgl_lahir,
            alamat: raw.alamat,
            rt: raw.rt,
            rw: raw.rw,
            no_hp: raw.no_hp,
            status_aktif: raw.status_aktif,
            created_at: raw.created_at,
            updated_at: raw.updated_at,
            balita_detail: balitaObj ?? null,
            ibu_detail: null
          };
          return {
            sasaran,
            umur_bulan: hitungUmurBulan(raw.tgl_lahir, today).bulanPenuh,
            riwayat: allRiwayat.filter((r) => r.sasaran_id === raw.id)
          };
        });
        res.json({
          master: masterRows ?? [],
          balitaList
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat data jadwal & riwayat imunisasi." });
      }
    }
  );
  app2.post(
    "/api/imunisasi/master",
    requireAuth(["admin"]),
    async (req, res) => {
      const parsed = imunisasiMasterInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data master imunisasi tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        const record = previewStore.upsertImunisasiMaster(user.id, parsed.data);
        res.json({ record });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const payload = {
          kode: parsed.data.kode.toUpperCase(),
          nama: parsed.data.nama,
          umur_min_bulan: parsed.data.umur_min_bulan,
          umur_maks_bulan: Math.max(parsed.data.umur_min_bulan, parsed.data.umur_maks_bulan),
          urutan: parsed.data.urutan,
          keterangan: parsed.data.keterangan ?? "",
          created_by: user.id
        };
        const { data: saved, error } = parsed.data.id ? await admin.from("imunisasi_master").update(payload).eq("id", parsed.data.id).select().single() : await admin.from("imunisasi_master").upsert(payload, { onConflict: "kode" }).select().single();
        if (error || !saved) {
          res.status(500).json({ error: "Gagal menyimpan master jadwal imunisasi." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "UPSERT_IMUNISASI_MASTER",
          tabel: "imunisasi_master",
          record_id: saved.id,
          created_by: user.id
        });
        res.json({ record: saved });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan master jadwal imunisasi." });
      }
    }
  );
  app2.get(
    "/api/meja-4",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getMeja4Overview());
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: activeSession } = await admin.from("sesi_posyandu").select("id, tanggal, status, keterangan, created_at, updated_at").eq("status", "dibuka").maybeSingle();
        if (!activeSession) {
          res.json({ activeSession: null, queue: [] });
          return;
        }
        const [{ data: rawVisits, error: visitErr }, { data: artikelRows }, { data: masterRows }] = await Promise.all([
          admin.from("kunjungan").select(
            `
                id, sesi_id, sasaran_id, waktu_hadir,
                sasaran (
                  id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw,
                  balita_detail ( nama_ibu )
                ),
                pengukuran (*),
                hasil_gizi (*),
                konseling_meja4 (*)
              `
          ).eq("sesi_id", activeSession.id).order("waktu_hadir", { ascending: true }),
          admin.from("artikel").select("*").eq("terbit", true).order("updated_at", { ascending: false }),
          admin.from("imunisasi_master").select("id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan").order("urutan", { ascending: true })
        ]);
        if (visitErr || !rawVisits) {
          res.status(500).json({ error: "Gagal memuat antrean Meja 4." });
          return;
        }
        const balitaIds = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          return sObj?.kategori === "balita" ? sObj.id : null;
        }).filter((id) => Boolean(id));
        let imHistoryAll = [];
        if (balitaIds.length > 0) {
          const { data: imRows } = await admin.from("imunisasi_riwayat").select("id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no").in("sasaran_id", balitaIds);
          imHistoryAll = imRows ?? [];
        }
        const publishedArticles = artikelRows ?? [];
        const masterList = masterRows ?? [];
        const queue = rawVisits.map((rv) => {
          const sObj = Array.isArray(rv.sasaran) ? rv.sasaran[0] : rv.sasaran;
          const balitaObj = sObj?.balita_detail ? Array.isArray(sObj.balita_detail) ? sObj.balita_detail[0] : sObj.balita_detail : null;
          const pengObj = Array.isArray(rv.pengukuran) ? rv.pengukuran[0] : rv.pengukuran;
          const hgObj = Array.isArray(rv.hasil_gizi) ? rv.hasil_gizi[0] : rv.hasil_gizi;
          const konsObj = Array.isArray(rv.konseling_meja4) ? rv.konseling_meja4[0] : rv.konseling_meja4;
          const umur = hitungUmurBulan(sObj.tgl_lahir, activeSession.tanggal);
          const typedPeng = pengObj ? {
            ...pengObj,
            bb_kg: pengObj.bb_kg !== null ? Number(pengObj.bb_kg) : null,
            tb_cm: pengObj.tb_cm !== null ? Number(pengObj.tb_cm) : null,
            lingkar_kepala_cm: pengObj.lingkar_kepala_cm !== null ? Number(pengObj.lingkar_kepala_cm) : null,
            lila_cm: pengObj.lila_cm !== null ? Number(pengObj.lila_cm) : null,
            tfu_cm: pengObj.tfu_cm !== null ? Number(pengObj.tfu_cm) : null
          } : null;
          const typedHg = hgObj ? {
            ...hgObj,
            z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
            z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
            z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null
          } : null;
          let adaImunisasiTerlewatAtauDue = false;
          if (sObj.kategori === "balita") {
            const ev = evaluasiStatusImunisasi(
              umur.bulanPenuh,
              masterList,
              imHistoryAll.filter((r) => r.sasaran_id === sObj.id)
            );
            adaImunisasiTerlewatAtauDue = ev.some(
              (e) => e.status === "terlewat" || e.status === "direkomendasikan_sekarang"
            );
          }
          const { alasanRekomendasi, rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
            kategoriSasaran: sObj.kategori,
            umurBulan: umur.bulanPenuh,
            pengukuran: typedPeng,
            hasilGizi: typedHg,
            adaImunisasiTerlewatAtauDue,
            artikelTerbit: publishedArticles
          });
          return {
            kunjungan_id: rv.id,
            sesi_id: rv.sesi_id,
            waktu_hadir: rv.waktu_hadir,
            umur_bulan: umur.bulanPenuh,
            sasaran: {
              id: sObj.id,
              kategori: sObj.kategori,
              nik: sObj.nik,
              nama: sObj.nama,
              jenis_kelamin: sObj.jenis_kelamin,
              tgl_lahir: sObj.tgl_lahir,
              rt: sObj.rt,
              rw: sObj.rw,
              nama_ibu: balitaObj?.nama_ibu ?? null
            },
            pengukuran: typedPeng,
            hasilGizi: typedHg,
            konseling: konsObj ?? null,
            alasanRekomendasi,
            rekomendasiArtikel
          };
        });
        res.json({ activeSession, queue });
      } catch {
        res.status(500).json({ error: "Gagal memuat data Meja 4." });
      }
    }
  );
  app2.post(
    "/api/meja-4/konseling",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = konselingInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data konseling Meja 4 tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const record = previewStore.upsertKonselingMeja4(user.id, parsed.data);
          res.json({ record });
        } catch {
          res.status(404).json({ error: "Data kunjungan tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: existing } = await admin.from("konseling_meja4").select("id").eq("kunjungan_id", parsed.data.kunjungan_id).maybeSingle();
        let saved = null;
        if (existing) {
          const { data: updated, error } = await admin.from("konseling_meja4").update({
            topik: parsed.data.topik,
            catatan: parsed.data.catatan ?? "",
            rujukan: parsed.data.rujukan,
            tujuan_rujukan: parsed.data.rujukan ? parsed.data.tujuan_rujukan ?? "" : ""
          }).eq("id", existing.id).select().single();
          if (error || !updated) {
            res.status(500).json({ error: "Gagal memperbarui catatan konseling." });
            return;
          }
          saved = updated;
        } else {
          const { data: inserted, error } = await admin.from("konseling_meja4").insert({
            kunjungan_id: parsed.data.kunjungan_id,
            topik: parsed.data.topik,
            catatan: parsed.data.catatan ?? "",
            rujukan: parsed.data.rujukan,
            tujuan_rujukan: parsed.data.rujukan ? parsed.data.tujuan_rujukan ?? "" : "",
            created_by: user.id
          }).select().single();
          if (error || !inserted) {
            res.status(500).json({ error: "Gagal menyimpan catatan konseling." });
            return;
          }
          saved = inserted;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "RECORD_KONSELING_MEJA4",
          tabel: "konseling_meja4",
          record_id: saved.id,
          created_by: user.id
        });
        res.json({ record: saved });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan catatan konseling." });
      }
    }
  );
  app2.get(
    "/api/artikel",
    requireAuth(["admin", "kader", "bidan", "orang_tua"]),
    async (req, res) => {
      const user = req.userProfile;
      const includeDrafts = user.role !== "orang_tua";
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json({ items: previewStore.listArtikel(includeDrafts) });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        let query = admin.from("artikel").select("*").order("updated_at", { ascending: false });
        if (!includeDrafts) {
          query = query.eq("terbit", true);
        }
        const { data, error } = await query;
        if (error) {
          res.status(500).json({ error: "Gagal memuat artikel penyuluhan." });
          return;
        }
        res.json({ items: data ?? [] });
      } catch {
        res.status(500).json({ error: "Gagal memuat artikel penyuluhan." });
      }
    }
  );
  app2.post(
    "/api/artikel",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const parsed = artikelInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data artikel tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        const item = previewStore.createArtikel(user.id, user.role, parsed.data);
        res.status(201).json({ item });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const baseSlug = parsed.data.slug || buatSlugArtikel(parsed.data.judul);
        const { data: existingSlug } = await admin.from("artikel").select("id").eq("slug", baseSlug).maybeSingle();
        const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;
        const { data: inserted, error } = await admin.from("artikel").insert({
          judul: parsed.data.judul,
          slug: finalSlug,
          kategori: parsed.data.kategori,
          isi: parsed.data.isi,
          gambar_url: parsed.data.gambar_url ?? null,
          terbit: parsed.data.terbit,
          created_by: user.id
        }).select().single();
        if (error || !inserted) {
          res.status(500).json({ error: "Gagal menyimpan artikel baru." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "CREATE_ARTIKEL",
          tabel: "artikel",
          record_id: inserted.id,
          created_by: user.id
        });
        res.status(201).json({ item: inserted });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan artikel baru." });
      }
    }
  );
  app2.put(
    "/api/artikel/:id",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const parsed = artikelInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data artikel tidak valid."
        });
        return;
      }
      const id = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const item = previewStore.updateArtikel(user.id, user.role, id, parsed.data);
          res.json({ item });
        } catch {
          res.status(404).json({ error: "Artikel tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const baseSlug = parsed.data.slug || buatSlugArtikel(parsed.data.judul);
        const { data: conflict } = await admin.from("artikel").select("id").eq("slug", baseSlug).neq("id", id).maybeSingle();
        const finalSlug = conflict ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;
        const { data: updated, error } = await admin.from("artikel").update({
          judul: parsed.data.judul,
          slug: finalSlug,
          kategori: parsed.data.kategori,
          isi: parsed.data.isi,
          gambar_url: parsed.data.gambar_url ?? null,
          terbit: parsed.data.terbit
        }).eq("id", id).select().single();
        if (error || !updated) {
          res.status(404).json({ error: "Artikel tidak ditemukan atau gagal diperbarui." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "UPDATE_ARTIKEL",
          tabel: "artikel",
          record_id: id,
          created_by: user.id
        });
        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui artikel." });
      }
    }
  );
  app2.delete(
    "/api/artikel/:id",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const id = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          previewStore.deleteArtikel(user.id, user.role, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: "Artikel tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        await admin.from("artikel").delete().eq("id", id);
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "DELETE_ARTIKEL",
          tabel: "artikel",
          record_id: id,
          created_by: user.id
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: "Gagal menghapus artikel." });
      }
    }
  );
  app2.post(
    "/api/artikel/seed-contoh",
    requireAuth(["admin", "bidan"]),
    async (req, res) => {
      const user = req.userProfile;
      const env = getSupabaseEnv();
      const starters = previewStore.listArtikel(true);
      if (!env.isConfigured) {
        res.json({ insertedCount: 0, items: starters });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        let insertedCount = 0;
        for (const a of starters) {
          const { error } = await admin.from("artikel").upsert(
            {
              judul: a.judul,
              slug: a.slug,
              kategori: a.kategori,
              isi: a.isi,
              gambar_url: null,
              terbit: true,
              created_by: user.id
            },
            { onConflict: "slug" }
          );
          if (!error) insertedCount += 1;
        }
        res.json({ insertedCount });
      } catch {
        res.status(500).json({ error: "Gagal memuat contoh artikel penyuluhan." });
      }
    }
  );
  app2.get(
    "/api/pengumuman",
    requireAuth(["admin", "kader", "bidan", "orang_tua"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json({ items: previewStore.listPengumuman() });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data, error } = await admin.from("pengumuman").select("*").order("created_at", { ascending: false });
        if (error) {
          res.status(500).json({ error: "Gagal memuat pengumuman & jadwal." });
          return;
        }
        res.json({ items: data ?? [] });
      } catch {
        res.status(500).json({ error: "Gagal memuat pengumuman & jadwal." });
      }
    }
  );
  app2.post(
    "/api/pengumuman",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = pengumumanInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pengumuman tidak valid."
        });
        return;
      }
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        const item = previewStore.createPengumuman(user.id, parsed.data);
        res.status(201).json({ item });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: inserted, error } = await admin.from("pengumuman").insert({
          judul: parsed.data.judul,
          isi: parsed.data.isi,
          jenis: parsed.data.jenis,
          tanggal_kegiatan: parsed.data.tanggal_kegiatan ?? null,
          tampil_sampai: parsed.data.tampil_sampai ?? null,
          created_by: user.id
        }).select().single();
        if (error || !inserted) {
          res.status(500).json({ error: "Gagal menyimpan pengumuman." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "CREATE_PENGUMUMAN",
          tabel: "pengumuman",
          record_id: inserted.id,
          created_by: user.id
        });
        res.status(201).json({ item: inserted });
      } catch {
        res.status(500).json({ error: "Gagal menyimpan pengumuman." });
      }
    }
  );
  app2.put(
    "/api/pengumuman/:id",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = pengumumanInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pengumuman tidak valid."
        });
        return;
      }
      const id = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const item = previewStore.updatePengumuman(user.id, id, parsed.data);
          res.json({ item });
        } catch {
          res.status(404).json({ error: "Pengumuman tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: updated, error } = await admin.from("pengumuman").update({
          judul: parsed.data.judul,
          isi: parsed.data.isi,
          jenis: parsed.data.jenis,
          tanggal_kegiatan: parsed.data.tanggal_kegiatan ?? null,
          tampil_sampai: parsed.data.tampil_sampai ?? null
        }).eq("id", id).select().single();
        if (error || !updated) {
          res.status(404).json({ error: "Pengumuman tidak ditemukan." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "UPDATE_PENGUMUMAN",
          tabel: "pengumuman",
          record_id: id,
          created_by: user.id
        });
        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui pengumuman." });
      }
    }
  );
  app2.delete(
    "/api/pengumuman/:id",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const id = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          previewStore.deletePengumuman(user.id, id);
          res.json({ ok: true });
        } catch {
          res.status(404).json({ error: "Pengumuman tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        await admin.from("pengumuman").delete().eq("id", id);
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "DELETE_PENGUMUMAN",
          tabel: "pengumuman",
          record_id: id,
          created_by: user.id
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: "Gagal menghapus pengumuman." });
      }
    }
  );
  async function syncAndFetchPeringatanSupabase() {
    const admin = createSupabaseAdminClient();
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const [
      { data: balitaRows },
      { data: sessionsRows },
      { data: visitRows },
      { data: masterRows },
      { data: imRiwRows },
      { data: existingAlerts }
    ] = await Promise.all([
      admin.from("sasaran").select("id, nama, kategori, tgl_lahir, rt, rw, status_aktif").eq("kategori", "balita").eq("status_aktif", true),
      admin.from("sesi_posyandu").select("id, tanggal").order("tanggal", { ascending: false }).limit(20),
      admin.from("kunjungan").select(
        `
          id, sesi_id, sasaran_id,
          sesi_posyandu ( tanggal ),
          hasil_gizi ( status_nt, flag_2t, flag_bgm, z_bbu, z_tbu, z_bbtb )
        `
      ),
      admin.from("imunisasi_master").select("id, kode, nama, umur_min_bulan, umur_maks_bulan, urutan, keterangan").order("urutan", { ascending: true }),
      admin.from("imunisasi_riwayat").select("id, sasaran_id, imunisasi_id, tanggal_diberikan, kunjungan_id, diberikan_oleh, batch_no"),
      admin.from("peringatan").select("*")
    ]);
    const allSessionsDesc = sessionsRows ?? [];
    const imunMaster = masterRows ?? [];
    const allImRiw = imRiwRows ?? [];
    const existingList = existingAlerts ?? [];
    const visitsBySasaran = /* @__PURE__ */ new Map();
    for (const v of visitRows ?? []) {
      const list = visitsBySasaran.get(v.sasaran_id) ?? [];
      list.push(v);
      visitsBySasaran.set(v.sasaran_id, list);
    }
    for (const s of balitaRows ?? []) {
      const sVisits = visitsBySasaran.get(s.id) ?? [];
      const attendedSessionIds = new Set(sVisits.map((v) => v.sesi_id));
      const weighedVisitsDesc = sVisits.map((v) => {
        const sesiObj = Array.isArray(v.sesi_posyandu) ? v.sesi_posyandu[0] : v.sesi_posyandu;
        const hgObj = Array.isArray(v.hasil_gizi) ? v.hasil_gizi[0] : v.hasil_gizi;
        if (!sesiObj?.tanggal || !hgObj) return null;
        return {
          sesi_id: v.sesi_id,
          tanggal: sesiObj.tanggal,
          status_nt: hgObj.status_nt ?? null,
          flag_2t: Boolean(hgObj.flag_2t),
          flag_bgm: Boolean(hgObj.flag_bgm),
          z_bbu: hgObj.z_bbu !== null ? Number(hgObj.z_bbu) : null,
          z_tbu: hgObj.z_tbu !== null ? Number(hgObj.z_tbu) : null,
          z_bbtb: hgObj.z_bbtb !== null ? Number(hgObj.z_bbtb) : null
        };
      }).filter((x) => Boolean(x)).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      const candidates = evaluasiPeringatanBalita({
        sasaran: {
          id: s.id,
          nama: s.nama,
          kategori: s.kategori,
          tgl_lahir: s.tgl_lahir,
          status_aktif: Boolean(s.status_aktif)
        },
        weighedVisitsDesc,
        attendedSessionIds,
        allSessionsDesc,
        imunisasiMaster: imunMaster,
        imunisasiRiwayat: allImRiw.filter((r) => r.sasaran_id === s.id),
        referenceDate: today
      });
      for (const c of candidates) {
        const openRow = existingList.find(
          (p) => p.sasaran_id === c.sasaran_id && p.tipe === c.tipe && p.status === "baru"
        );
        if (openRow) {
          if (openRow.pesan !== c.pesan) {
            await admin.from("peringatan").update({ pesan: c.pesan }).eq("id", openRow.id);
          }
          continue;
        }
        const handledToday = existingList.some(
          (p) => p.sasaran_id === c.sasaran_id && p.tipe === c.tipe && p.status === "ditangani" && p.updated_at.slice(0, 10) === today
        );
        if (handledToday) continue;
        await admin.from("peringatan").insert({
          sasaran_id: c.sasaran_id,
          tipe: c.tipe,
          pesan: c.pesan,
          status: "baru",
          dibuat_oleh_sistem: true
        });
      }
    }
    const { data: refreshed } = await admin.from("peringatan").select(
      `
        *,
        sasaran ( nama, kategori, rt, rw ),
        handler:profiles!peringatan_ditangani_oleh_fkey ( nama )
      `
    ).order("status", { ascending: true }).order("created_at", { ascending: false });
    return (refreshed ?? []).map((row) => {
      const sObj = Array.isArray(row.sasaran) ? row.sasaran[0] : row.sasaran;
      const hObj = Array.isArray(row.handler) ? row.handler[0] : row.handler;
      return {
        id: row.id,
        sasaran_id: row.sasaran_id,
        sasaran_nama: sObj?.nama ?? "Sasaran",
        sasaran_kategori: sObj?.kategori,
        sasaran_rt: sObj?.rt,
        sasaran_rw: sObj?.rw,
        tipe: row.tipe,
        pesan: row.pesan,
        status: row.status,
        dibuat_oleh_sistem: Boolean(row.dibuat_oleh_sistem),
        ditangani_oleh: row.ditangani_oleh,
        ditangani_oleh_nama: hObj?.nama ?? null,
        catatan_penanganan: row.catatan_penanganan ?? "",
        created_at: row.created_at,
        updated_at: row.updated_at
      };
    });
  }
  app2.get(
    "/api/peringatan",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json({ items: previewStore.syncAndListPeringatan() });
        return;
      }
      try {
        const items = await syncAndFetchPeringatanSupabase();
        res.json({ items });
      } catch {
        res.status(500).json({ error: "Gagal memuat daftar peringatan kesehatan." });
      }
    }
  );
  app2.patch(
    "/api/peringatan/:id",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const parsed = handlePeringatanSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Data penanganan peringatan tidak valid." });
        return;
      }
      const id = req.params.id;
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const item = previewStore.updatePeringatanStatus(
            user.id,
            id,
            parsed.data.status,
            parsed.data.catatan_penanganan ?? ""
          );
          res.json({ item });
        } catch {
          res.status(404).json({ error: "Peringatan tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: updated, error } = await admin.from("peringatan").update({
          status: parsed.data.status,
          ditangani_oleh: parsed.data.status === "ditangani" ? user.id : null,
          catatan_penanganan: parsed.data.catatan_penanganan ?? ""
        }).eq("id", id).select().single();
        if (error || !updated) {
          res.status(404).json({ error: "Peringatan tidak ditemukan." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: user.id,
          aksi: "HANDLE_PERINGATAN",
          tabel: "peringatan",
          record_id: id,
          created_by: user.id
        });
        res.json({ item: updated });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui status peringatan." });
      }
    }
  );
  app2.get(
    "/api/pengguna",
    requireAuth(["admin"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json({ items: previewStore.listManagedUsers() });
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const [{ data: profiles, error: profErr }, { data: authUsers }, { data: links }] = await Promise.all([
          admin.from("profiles").select("id, nama, role, no_hp, must_change_password, aktif, created_at").order("role", { ascending: true }).order("nama", { ascending: true }),
          admin.auth.admin.listUsers({ page: 1, perPage: 1e3 }),
          admin.from("parent_links").select("user_id, sasaran ( id, nama )")
        ]);
        if (profErr) {
          res.status(500).json({ error: "Gagal memuat daftar pengguna." });
          return;
        }
        const emailById = /* @__PURE__ */ new Map();
        for (const au of authUsers?.users ?? []) {
          if (au.email) emailById.set(au.id, au.email);
        }
        const childrenByUser = /* @__PURE__ */ new Map();
        for (const l of links ?? []) {
          const sObj = Array.isArray(l.sasaran) ? l.sasaran[0] : l.sasaran;
          if (!sObj) continue;
          const arr = childrenByUser.get(l.user_id) ?? [];
          arr.push({ id: sObj.id, nama: sObj.nama });
          childrenByUser.set(l.user_id, arr);
        }
        const items = (profiles ?? []).map((p) => ({
          id: p.id,
          nama: p.nama,
          role: p.role,
          no_hp: p.no_hp,
          email: emailById.get(p.id) ?? null,
          must_change_password: Boolean(p.must_change_password),
          aktif: Boolean(p.aktif),
          created_at: p.created_at,
          linked_children: childrenByUser.get(p.id) ?? []
        }));
        res.json({ items });
      } catch {
        res.status(500).json({ error: "Gagal memuat daftar pengguna." });
      }
    }
  );
  app2.post(
    "/api/pengguna",
    accountCreateRateLimiter,
    requireAuth(["admin"]),
    async (req, res) => {
      const parsed = adminCreateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Data pengguna tidak valid."
        });
        return;
      }
      const actor = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const result = previewStore.createManagedUser(actor.id, parsed.data);
          res.status(201).json(result);
        } catch (err) {
          if (err instanceof Error && (err.message === "EMAIL_EXISTS" || err.message === "PHONE_EXISTS")) {
            res.status(409).json({ error: "Email atau nomor HP sudah digunakan pengguna lain." });
            return;
          }
          res.status(500).json({ error: "Gagal membuat akun pengguna." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const normPhone = parsed.data.no_hp ? normalizePhoneNumber(parsed.data.no_hp) : null;
        const email = parsed.data.role === "orang_tua" ? buildParentSyntheticEmail(normPhone) : parsed.data.email.toLowerCase();
        const generatedSecret = parsed.data.password && parsed.data.password.trim().length >= 6 ? parsed.data.password.trim() : parsed.data.role === "orang_tua" ? String(crypto3.randomInt(1e5, 999999)) : crypto3.randomBytes(5).toString("hex");
        const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
          email,
          password: generatedSecret,
          email_confirm: true,
          user_metadata: { nama: parsed.data.nama, role: parsed.data.role }
        });
        if (authErr || !createdAuth.user) {
          res.status(409).json({
            error: authErr?.message?.includes("already") ? "Email atau nomor HP tersebut sudah terdaftar." : "Gagal membuat akun pengguna di Supabase Auth."
          });
          return;
        }
        const { error: profErr } = await admin.from("profiles").upsert(
          {
            id: createdAuth.user.id,
            nama: parsed.data.nama,
            role: parsed.data.role,
            no_hp: normPhone,
            must_change_password: parsed.data.must_change_password,
            aktif: true
          },
          { onConflict: "id" }
        );
        if (profErr) {
          res.status(500).json({ error: "Akun auth dibuat tetapi profil gagal disimpan." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: actor.id,
          aksi: "CREATE_USER",
          tabel: "profiles",
          record_id: createdAuth.user.id,
          created_by: actor.id
        });
        const userProfile = {
          id: createdAuth.user.id,
          nama: parsed.data.nama,
          role: parsed.data.role,
          no_hp: normPhone,
          email,
          must_change_password: parsed.data.must_change_password,
          aktif: true,
          linked_children: []
        };
        res.status(201).json({
          user: userProfile,
          temporarySecret: parsed.data.password?.trim() ? null : generatedSecret
        });
      } catch {
        res.status(500).json({ error: "Gagal membuat akun pengguna." });
      }
    }
  );
  app2.patch(
    "/api/pengguna/:id/status",
    requireAuth(["admin"]),
    async (req, res) => {
      const parsed = toggleUserStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Status aktif harus berupa boolean." });
        return;
      }
      const actor = req.userProfile;
      const targetId = req.params.id;
      if (actor.id === targetId && !parsed.data.aktif) {
        res.status(400).json({ error: "Anda tidak dapat menonaktifkan akun Anda sendiri." });
        return;
      }
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const user = previewStore.toggleUserStatus(actor.id, targetId, parsed.data.aktif);
          res.json({ user });
        } catch {
          res.status(404).json({ error: "Pengguna tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: updated, error } = await admin.from("profiles").update({ aktif: parsed.data.aktif }).eq("id", targetId).select("id, nama, role, no_hp, must_change_password, aktif").single();
        if (error || !updated) {
          res.status(404).json({ error: "Pengguna tidak ditemukan." });
          return;
        }
        await admin.from("audit_log").insert({
          user_id: actor.id,
          aksi: parsed.data.aktif ? "ACTIVATE_USER" : "DEACTIVATE_USER",
          tabel: "profiles",
          record_id: targetId,
          created_by: actor.id
        });
        res.json({ user: updated });
      } catch {
        res.status(500).json({ error: "Gagal memperbarui status pengguna." });
      }
    }
  );
  app2.post(
    "/api/pengguna/:id/reset-password",
    requireAuth(["admin"]),
    async (req, res) => {
      const parsed = resetUserPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || "Format kata sandi baru tidak valid."
        });
        return;
      }
      const actor = req.userProfile;
      const targetId = req.params.id;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        try {
          const result = previewStore.resetUserPassword(
            actor.id,
            targetId,
            parsed.data.newPassword || void 0
          );
          res.json(result);
        } catch {
          res.status(404).json({ error: "Pengguna tidak ditemukan." });
        }
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const { data: targetProfile } = await admin.from("profiles").select("id, nama, role, no_hp, aktif").eq("id", targetId).maybeSingle();
        if (!targetProfile) {
          res.status(404).json({ error: "Pengguna tidak ditemukan." });
          return;
        }
        const secret = parsed.data.newPassword && parsed.data.newPassword.trim().length >= 6 ? parsed.data.newPassword.trim() : targetProfile.role === "orang_tua" ? String(crypto3.randomInt(1e5, 999999)) : crypto3.randomBytes(5).toString("hex");
        const { error: authErr } = await admin.auth.admin.updateUserById(targetId, {
          password: secret
        });
        if (authErr) {
          res.status(500).json({ error: "Gagal mereset kata sandi di Supabase Auth." });
          return;
        }
        await admin.from("profiles").update({ must_change_password: true }).eq("id", targetId);
        await admin.from("audit_log").insert({
          user_id: actor.id,
          aksi: "RESET_USER_PASSWORD",
          tabel: "profiles",
          record_id: targetId,
          created_by: actor.id
        });
        res.json({
          user: {
            ...targetProfile,
            must_change_password: true
          },
          temporarySecret: secret
        });
      } catch {
        res.status(500).json({ error: "Gagal mereset kata sandi pengguna." });
      }
    }
  );
  app2.get(
    "/api/dashboard",
    requireAuth(["admin", "kader", "bidan"]),
    async (_req, res) => {
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getDashboardData());
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
        const [
          { data: activeSession },
          { data: sasaranRows },
          { count: penggunaAktif },
          { count: whoLmsCount },
          { data: pengumumanRows },
          peringatanList
        ] = await Promise.all([
          admin.from("sesi_posyandu").select("id, tanggal, status, keterangan, created_at, updated_at").eq("status", "dibuka").maybeSingle(),
          admin.from("sasaran").select("id, kategori").eq("status_aktif", true),
          admin.from("profiles").select("id", { count: "exact", head: true }).eq("aktif", true),
          admin.from("who_lms").select("id", { count: "exact", head: true }),
          admin.from("pengumuman").select("*").order("created_at", { ascending: false }).limit(10),
          syncAndFetchPeringatanSupabase()
        ]);
        let hadirSesiIni = 0;
        let sudahTimbangSesiIni = 0;
        let sudahKonselingSesiIni = 0;
        let selesaiMeja5SesiIni = 0;
        if (activeSession) {
          const { data: visits } = await admin.from("kunjungan").select("id, selesai_meja5, pengukuran ( id ), konseling_meja4 ( id )").eq("sesi_id", activeSession.id);
          hadirSesiIni = visits?.length ?? 0;
          for (const v of visits ?? []) {
            const hasPeng = Array.isArray(v.pengukuran) ? v.pengukuran.length > 0 : Boolean(v.pengukuran);
            const hasKons = Array.isArray(v.konseling_meja4) ? v.konseling_meja4.length > 0 : Boolean(v.konseling_meja4);
            if (hasPeng) sudahTimbangSesiIni += 1;
            if (hasKons) sudahKonselingSesiIni += 1;
            if (v.selesai_meja5) selesaiMeja5SesiIni += 1;
          }
        }
        const sasList = sasaranRows ?? [];
        const totalBalita = sasList.filter((s) => s.kategori === "balita").length;
        const totalIbu = sasList.filter(
          (s) => s.kategori === "ibu_hamil" || s.kategori === "ibu_nifas"
        ).length;
        const totalLansia = sasList.filter((s) => s.kategori === "lansia").length;
        const recentBaru = peringatanList.filter((p) => p.status === "baru");
        const imunSet = new Set(
          recentBaru.filter((p) => p.tipe === "imunisasi_terlewat").map((p) => p.sasaran_id)
        );
        const upcomingPengumuman = (pengumumanRows ?? []).filter((p) => !p.tampil_sampai || p.tampil_sampai >= today).slice(0, 3);
        res.json({
          activeSession: activeSession ?? null,
          counts: {
            totalSasaranAktif: sasList.length,
            totalBalita,
            totalIbu,
            totalLansia,
            hadirSesiIni,
            sudahTimbangSesiIni,
            sudahKonselingSesiIni,
            selesaiMeja5SesiIni,
            peringatanBaru: recentBaru.length,
            imunisasiTerlewatBalita: imunSet.size,
            penggunaAktif: penggunaAktif ?? 0,
            whoLmsCount: whoLmsCount ?? 0
          },
          recentPeringatan: recentBaru.slice(0, 6),
          upcomingPengumuman
        });
      } catch {
        res.status(500).json({ error: "Gagal memuat ringkasan dashboard." });
      }
    }
  );
  function sanitizeExcelCell(val) {
    if (typeof val === "number") return Number.isFinite(val) ? val : "";
    if (val === null || val === void 0) return "";
    const str = String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
      return `'${str}`;
    }
    return str;
  }
  async function buildLaporanSkdnSupabase(bulanRaw) {
    const admin = createSupabaseAdminClient();
    const bulan = normalizeBulanParam(bulanRaw);
    const [
      { data: bidanRows },
      { data: sasaranRows },
      { data: sesiRows },
      { data: visitRows },
      { data: imunMasterRows },
      { data: imunRiwRows },
      { data: vitRiwRows }
    ] = await Promise.all([
      admin.from("profiles").select("nama, role").eq("aktif", true).in("role", ["bidan", "admin"]),
      admin.from("sasaran").select("*, balita_detail (*)"),
      admin.from("sesi_posyandu").select("*").order("tanggal", { ascending: false }),
      admin.from("kunjungan").select(
        `
          id, sesi_id, sasaran_id,
          pengukuran (*),
          hasil_gizi (*),
          pemeriksaan_ibu (*),
          konseling_meja4 ( rujukan )
        `
      ),
      admin.from("imunisasi_master").select("*").order("urutan", { ascending: true }),
      admin.from("imunisasi_riwayat").select("*"),
      admin.from("vitamin_riwayat").select("*")
    ]);
    const bidan = (bidanRows ?? []).find((b) => b.role === "bidan") ?? (bidanRows ?? [])[0];
    const sasaranList = (sasaranRows ?? []).map((row) => {
      const bd = Array.isArray(row.balita_detail) ? row.balita_detail[0] : row.balita_detail;
      return {
        id: row.id,
        kategori: row.kategori,
        nik: row.nik,
        nama: row.nama,
        jenis_kelamin: row.jenis_kelamin,
        tgl_lahir: row.tgl_lahir,
        alamat: row.alamat ?? "",
        rt: row.rt ?? "",
        rw: row.rw ?? "",
        no_hp: row.no_hp,
        status_aktif: Boolean(row.status_aktif),
        created_at: row.created_at,
        updated_at: row.updated_at,
        balita_detail: bd ? {
          id: bd.id,
          sasaran_id: bd.sasaran_id,
          nama_ibu: bd.nama_ibu ?? "",
          nama_ayah: bd.nama_ayah ?? "",
          no_kk: bd.no_kk ?? "",
          anak_ke: bd.anak_ke ?? null,
          bb_lahir_kg: bd.bb_lahir_kg !== null ? Number(bd.bb_lahir_kg) : null,
          pb_lahir_cm: bd.pb_lahir_cm !== null ? Number(bd.pb_lahir_cm) : null,
          punya_kms: Boolean(bd.punya_kms)
        } : null
      };
    });
    const kunjunganList = (visitRows ?? []).map((v) => {
      const pRaw = Array.isArray(v.pengukuran) ? v.pengukuran[0] : v.pengukuran;
      const hgRaw = Array.isArray(v.hasil_gizi) ? v.hasil_gizi[0] : v.hasil_gizi;
      const ibuRaw = Array.isArray(v.pemeriksaan_ibu) ? v.pemeriksaan_ibu[0] : v.pemeriksaan_ibu;
      const konsRaw = Array.isArray(v.konseling_meja4) ? v.konseling_meja4[0] : v.konseling_meja4;
      return {
        id: v.id,
        sesi_id: v.sesi_id,
        sasaran_id: v.sasaran_id,
        pengukuran: pRaw ? {
          ...pRaw,
          bb_kg: pRaw.bb_kg !== null && pRaw.bb_kg !== void 0 ? Number(pRaw.bb_kg) : null,
          tb_cm: pRaw.tb_cm !== null && pRaw.tb_cm !== void 0 ? Number(pRaw.tb_cm) : null
        } : null,
        hasilGizi: hgRaw ? {
          ...hgRaw,
          z_bbu: hgRaw.z_bbu !== null && hgRaw.z_bbu !== void 0 ? Number(hgRaw.z_bbu) : null,
          z_tbu: hgRaw.z_tbu !== null && hgRaw.z_tbu !== void 0 ? Number(hgRaw.z_tbu) : null,
          z_bbtb: hgRaw.z_bbtb !== null && hgRaw.z_bbtb !== void 0 ? Number(hgRaw.z_bbtb) : null
        } : null,
        pemeriksaanIbu: ibuRaw ?? null,
        konselingRujukan: Boolean(konsRaw?.rujukan)
      };
    });
    return buildLaporanSkdn({
      bulan,
      bidanNama: bidan?.nama || "Bidan Desa",
      sasaranList,
      sesiList: sesiRows ?? [],
      kunjunganList,
      imunisasiMaster: imunMasterRows ?? [],
      imunisasiRiwayat: imunRiwRows ?? [],
      vitaminRiwayat: vitRiwRows ?? []
    });
  }
  app2.get(
    "/api/laporan",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const bulan = normalizeBulanParam(
        typeof req.query.bulan === "string" ? req.query.bulan : void 0
      );
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getLaporanSkdn(bulan));
        return;
      }
      try {
        const report = await buildLaporanSkdnSupabase(bulan);
        res.json(report);
      } catch {
        res.status(500).json({ error: "Gagal menyusun laporan SKDN bulanan." });
      }
    }
  );
  app2.get(
    "/api/laporan/export-excel",
    requireAuth(["admin", "kader", "bidan"]),
    async (req, res) => {
      const bulan = normalizeBulanParam(
        typeof req.query.bulan === "string" ? req.query.bulan : void 0
      );
      const user = req.userProfile;
      const env = getSupabaseEnv();
      try {
        let report;
        let settings;
        if (!env.isConfigured) {
          report = previewStore.getLaporanSkdn(bulan);
          settings = previewStore.getSettings();
          previewStore.addAuditLog(user.id, "EXPORT_LAPORAN_EXCEL", "laporan", bulan);
        } else {
          const admin = createSupabaseAdminClient();
          const [rep, setRes] = await Promise.all([
            buildLaporanSkdnSupabase(bulan),
            admin.from("posyandu_settings").select("*").limit(1).maybeSingle()
          ]);
          report = rep;
          settings = setRes.data ?? {
            id: "default",
            nama_posyandu: "Posyandu",
            alamat: "",
            desa: "",
            kecamatan: "",
            puskesmas_pembina: "",
            logo_url: null
          };
          await admin.from("audit_log").insert({
            user_id: user.id,
            aksi: "EXPORT_LAPORAN_EXCEL",
            tabel: "laporan",
            record_id: bulan,
            created_by: user.id
          });
        }
        const wb = new ExcelJS.Workbook();
        wb.creator = "SIPOSYANDU";
        wb.created = /* @__PURE__ */ new Date();
        const wsSummary = wb.addWorksheet("Ringkasan SKDN");
        wsSummary.columns = [
          { width: 36 },
          { width: 22 },
          { width: 32 }
        ];
        wsSummary.addRow([sanitizeExcelCell(`LAPORAN BULANAN SKDN - ${settings.nama_posyandu}`)]);
        wsSummary.getRow(1).font = { bold: true, size: 14 };
        wsSummary.addRow([
          sanitizeExcelCell(
            `Desa ${settings.desa || "-"}, Kec. ${settings.kecamatan || "-"} | ${settings.puskesmas_pembina || "-"}`
          )
        ]);
        wsSummary.addRow([sanitizeExcelCell(`Periode Laporan: ${report.labelBulan}`)]);
        wsSummary.addRow([]);
        const hdr1 = wsSummary.addRow(["Indikator SKDN & Layanan", "Nilai", "Keterangan"]);
        hdr1.font = { bold: true };
        const summaryRows = [
          ["S (Jumlah Seluruh Balita 0-59 bln)", report.counts.S, "Sasaran aktif pada akhir bulan"],
          ["K (Balita Memiliki KMS/Buku KIA)", report.counts.K, `${report.counts.persenKS}% dari S`],
          ["D (Balita Datang & Ditimbang)", report.counts.D, `${report.counts.persenDS}% cakupan D/S`],
          ["N (Balita Naik Berat Badan)", report.counts.N, `${report.counts.persenND}% pencapaian N/D`],
          ["Status T (Tidak Naik)", report.counts.statusT, "Kenaikan BB < KBM"],
          ["Status O (Tidak Timbang Bulan Lalu)", report.counts.statusO, "Tidak ada pembanding bulan lalu"],
          ["Status B (Baru Pertama Timbang)", report.counts.statusB, "Kunjungan timbang pertama"],
          ["Balita BGM (BB/U < -3 SD)", report.counts.bgmCount, "Bawah Garis Merah"],
          ["Balita 2T (2x Berturut Tidak Naik)", report.counts.duaTCount, "Perlu tindak lanjut segera"],
          ["Balita Indikasi Stunting (TB/U)", report.counts.stuntingCount, "Pendek / Sangat Pendek"],
          ["Balita Gizi Kurang / Buruk (BB/TB)", report.counts.giziKurangCount, "Z-score BB/TB < -2 SD"],
          ["Ibu Hamil Hadir", report.counts.ibuHamilHadir, "Kunjungan ANC"],
          ["Ibu Nifas Hadir", report.counts.ibuNifasHadir, "Kunjungan PNC"],
          ["Lansia Hadir", report.counts.lansiaHadir, "Pemeriksaan Lansia"],
          ["Vitamin / Fe / Obat Cacing Diberikan", report.counts.vitaminCount, "Layanan Meja 5 bulan ini"],
          ["Rujukan Dicatat", report.counts.rujukanCount, "Meja 4 & Meja 5"]
        ];
        for (const r of summaryRows) {
          wsSummary.addRow(r.map(sanitizeExcelCell));
        }
        wsSummary.addRow([]);
        wsSummary.addRow(["Mengetahui,", "", "Dicatat oleh,"]);
        wsSummary.addRow([
          sanitizeExcelCell(report.bidanNama),
          "",
          sanitizeExcelCell(user.nama)
        ]);
        const wsChildren = wb.addWorksheet("Daftar Balita SKDN");
        wsChildren.columns = [
          { width: 26 },
          { width: 10 },
          { width: 12 },
          { width: 12 },
          { width: 22 },
          { width: 10 },
          { width: 12 },
          { width: 12 },
          { width: 12 },
          { width: 12 },
          { width: 22 },
          { width: 20 },
          { width: 20 },
          { width: 14 }
        ];
        const hdr2 = wsChildren.addRow([
          "Nama Balita",
          "JK",
          "Umur (bln)",
          "RT/RW",
          "Nama Ibu",
          "KMS (K)",
          "Ditimbang (D)",
          "BB (kg)",
          "TB (cm)",
          "Status N/T",
          "Status BB/U",
          "Status TB/U",
          "Status BB/TB",
          "Catatan BGM/2T"
        ]);
        hdr2.font = { bold: true };
        for (const row of report.drilldown.S) {
          const flags = [row.flag_bgm ? "BGM" : "", row.flag_2t ? "2T" : ""].filter(Boolean).join(", ");
          wsChildren.addRow(
            [
              row.nama,
              row.jenis_kelamin,
              row.umur_bulan,
              `RT ${row.rt}/RW ${row.rw}`,
              row.nama_ibu ?? "-",
              row.punya_kms ? "Ya" : "Tidak",
              row.ditimbang ? "Ya" : "Tidak",
              row.bb_kg ?? "-",
              row.tb_cm ?? "-",
              row.status_nt ?? "-",
              row.status_bbu ?? "-",
              row.status_tbu ?? "-",
              row.status_bbtb ?? "-",
              flags || "-"
            ].map(sanitizeExcelCell)
          );
        }
        const wsImun = wb.addWorksheet("Cakupan Imunisasi");
        wsImun.columns = [
          { width: 16 },
          { width: 34 },
          { width: 20 },
          { width: 20 }
        ];
        const hdr3 = wsImun.addRow([
          "Kode",
          "Nama Imunisasi",
          "Diberikan Bulan Ini",
          "Total Kumulatif"
        ]);
        hdr3.font = { bold: true };
        for (const im of report.imunisasiStats) {
          wsImun.addRow(
            [im.kode, im.nama, im.jumlahBulanIni, im.jumlahKumulatif].map(sanitizeExcelCell)
          );
        }
        const buffer = await wb.xlsx.writeBuffer();
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="Laporan_SKDN_${bulan}.xlsx"`
        );
        res.send(Buffer.from(buffer));
      } catch {
        res.status(500).json({ error: "Gagal mengekspor laporan ke Excel." });
      }
    }
  );
  app2.get(
    "/api/portal/summary",
    requireAuth(["orang_tua"]),
    async (req, res) => {
      const user = req.userProfile;
      const env = getSupabaseEnv();
      if (!env.isConfigured) {
        res.json(previewStore.getParentPortalSummary(user.id));
        return;
      }
      try {
        const admin = createSupabaseAdminClient();
        const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
        const [
          { data: linkRows, error: linkErr },
          { data: activeSession },
          { data: pengumumanRows },
          { data: artikelRows },
          { data: masterRows }
        ] = await Promise.all([
          admin.from("parent_links").select(
            `
              sasaran_id,
              sasaran (
                id, kategori, nik, nama, jenis_kelamin, tgl_lahir, rt, rw, status_aktif,
                balita_detail ( nama_ibu, punya_kms )
              )
            `
          ).eq("user_id", user.id),
          admin.from("sesi_posyandu").select("id, tanggal, status, keterangan, created_at, updated_at").eq("status", "dibuka").maybeSingle(),
          admin.from("pengumuman").select("*").order("tanggal_kegiatan", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
          admin.from("artikel").select("*").eq("terbit", true).order("updated_at", { ascending: false }),
          admin.from("imunisasi_master").select("*").order("urutan", { ascending: true })
        ]);
        if (linkErr) {
          res.status(500).json({ error: "Gagal memuat data anak tertaut." });
          return;
        }
        const publishedArticles = artikelRows ?? [];
        const masterList = masterRows ?? [];
        const masterMap = new Map(masterList.map((m) => [m.id, m]));
        const linkedChildren = (linkRows ?? []).map((l) => Array.isArray(l.sasaran) ? l.sasaran[0] : l.sasaran).filter((s) => Boolean(s && s.kategori === "balita"));
        const childIds = linkedChildren.map((c) => c.id);
        const [visitsRes, imunRes, vitRes] = childIds.length > 0 ? await Promise.all([
          admin.from("kunjungan").select(
            `
                    id, sasaran_id, waktu_hadir,
                    sesi_posyandu ( tanggal ),
                    pengukuran (*),
                    hasil_gizi (*),
                    konseling_meja4 (*)
                  `
          ).in("sasaran_id", childIds),
          admin.from("imunisasi_riwayat").select("*").in("sasaran_id", childIds).order("tanggal_diberikan", { ascending: false }),
          admin.from("vitamin_riwayat").select("*").in("sasaran_id", childIds).order("tanggal", { ascending: false })
        ]) : [{ data: [] }, { data: [] }, { data: [] }];
        const children = linkedChildren.map((c) => {
          const bd = Array.isArray(c.balita_detail) ? c.balita_detail[0] : c.balita_detail;
          const umur = hitungUmurBulan(c.tgl_lahir, today);
          const childVisits = (visitsRes.data ?? []).filter((v) => v.sasaran_id === c.id).map((v) => {
            const sObj = Array.isArray(v.sesi_posyandu) ? v.sesi_posyandu[0] : v.sesi_posyandu;
            return {
              ...v,
              tanggal: sObj?.tanggal ?? v.waktu_hadir.slice(0, 10)
            };
          }).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
          let latestMeasurement = null;
          let latestPengObj = null;
          let latestHgObj = null;
          for (const cv of childVisits) {
            const pRaw = Array.isArray(cv.pengukuran) ? cv.pengukuran[0] : cv.pengukuran;
            if (pRaw) {
              const hgRaw = Array.isArray(cv.hasil_gizi) ? cv.hasil_gizi[0] : cv.hasil_gizi;
              latestPengObj = {
                ...pRaw,
                bb_kg: pRaw.bb_kg !== null ? Number(pRaw.bb_kg) : null,
                tb_cm: pRaw.tb_cm !== null ? Number(pRaw.tb_cm) : null
              };
              latestHgObj = hgRaw ? {
                ...hgRaw,
                z_bbu: hgRaw.z_bbu !== null ? Number(hgRaw.z_bbu) : null,
                z_tbu: hgRaw.z_tbu !== null ? Number(hgRaw.z_tbu) : null,
                z_bbtb: hgRaw.z_bbtb !== null ? Number(hgRaw.z_bbtb) : null
              } : null;
              latestMeasurement = {
                tanggal: cv.tanggal,
                bb_kg: latestPengObj.bb_kg,
                tb_cm: latestPengObj.tb_cm,
                kenaikan_bb_gram: latestHgObj?.kenaikan_bb_gram ?? null,
                status_nt: latestHgObj?.status_nt ?? null,
                z_bbu: latestHgObj?.z_bbu ?? null,
                z_tbu: latestHgObj?.z_tbu ?? null,
                z_bbtb: latestHgObj?.z_bbtb ?? null,
                status_bbu: latestHgObj?.status_bbu ?? null,
                status_tbu: latestHgObj?.status_tbu ?? null,
                status_bbtb: latestHgObj?.status_bbtb ?? null,
                flag_2t: Boolean(latestHgObj?.flag_2t),
                flag_bgm: Boolean(latestHgObj?.flag_bgm)
              };
              break;
            }
          }
          let latestKonseling = null;
          for (const cv of childVisits) {
            const konsRaw = Array.isArray(cv.konseling_meja4) ? cv.konseling_meja4[0] : cv.konseling_meja4;
            if (konsRaw) {
              latestKonseling = {
                tanggal: cv.tanggal,
                topik: konsRaw.topik,
                catatan: konsRaw.catatan ?? "",
                rujukan: Boolean(konsRaw.rujukan),
                tujuan_rujukan: konsRaw.tujuan_rujukan ?? ""
              };
              break;
            }
          }
          const imRiw = (imunRes.data ?? []).filter(
            (r) => r.sasaran_id === c.id
          );
          const imEval = evaluasiStatusImunisasi(umur.bulanPenuh, masterList, imRiw);
          const terlewatList = imEval.filter((e) => e.status === "terlewat").map((e) => e.nama);
          const berikutnyaList = imEval.filter((e) => e.status === "direkomendasikan_sekarang").map((e) => e.nama);
          const sudahCount = imEval.filter((e) => e.status === "sudah_diberikan").length;
          const vitTerbaru = (vitRes.data ?? []).filter((v) => v.sasaran_id === c.id).slice(0, 4).map((v) => ({ jenis: v.jenis, tanggal: v.tanggal }));
          const { rekomendasiArtikel } = rekomendasikanArtikelUntukKunjungan({
            kategoriSasaran: "balita",
            umurBulan: umur.bulanPenuh,
            pengukuran: latestPengObj,
            hasilGizi: latestHgObj,
            adaImunisasiTerlewatAtauDue: terlewatList.length > 0 || berikutnyaList.length > 0,
            artikelTerbit: publishedArticles
          });
          return {
            id: c.id,
            nama: c.nama,
            jenis_kelamin: c.jenis_kelamin,
            tgl_lahir: c.tgl_lahir,
            umur_bulan: umur.bulanPenuh,
            rt: c.rt,
            rw: c.rw,
            nama_ibu: bd?.nama_ibu ?? null,
            nik_masked: maskNik(c.nik),
            punya_kms: Boolean(bd?.punya_kms),
            latestMeasurement,
            latestKonseling,
            imunisasiSummary: {
              sudahCount,
              totalMaster: masterList.length,
              terlewatList,
              berikutnyaList,
              riwayatTerbaru: imRiw.slice(0, 5).map((r) => {
                const m = masterMap.get(r.imunisasi_id);
                return {
                  kode: m?.kode ?? "-",
                  nama: m?.nama ?? "Imunisasi",
                  tanggal_diberikan: r.tanggal_diberikan
                };
              })
            },
            vitaminTerbaru: vitTerbaru,
            rekomendasiArtikel
          };
        }).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
        const payload = {
          children,
          activeSession: activeSession ?? null,
          pengumuman: pengumumanRows ?? [],
          artikel: publishedArticles
        };
        res.json(payload);
      } catch {
        res.status(500).json({ error: "Gagal memuat ringkasan portal orang tua." });
      }
    }
  );
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "Endpoint API tidak ditemukan." });
  });
  return app2;
}

// server/vercel.ts
var app = createApiApp();
function handler(req, res) {
  if (req.url) {
    const parsed = new URL(req.url, "http://localhost");
    const rewrittenPath = parsed.searchParams.get("__path");
    if (rewrittenPath) {
      parsed.searchParams.delete("__path");
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
    }
  }
  return app(req, res);
}
export {
  handler as default
};
