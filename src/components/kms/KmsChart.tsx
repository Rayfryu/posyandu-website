import React, { useMemo } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import type { KmsBandPointType, KmsMeasurementPoint } from '../../lib/types';
import { formatTanggalIndonesia } from '../../lib/utils';

export type KmsIndicatorTab = 'bbu' | 'tbu' | 'bbtb';

interface ChartPoint {
  x: number;
  actual?: number | null;
  tanggal?: string;
  status_nt?: string | null;
  z_score?: number | null;
  sd_neg3?: number;
  sd_neg2?: number;
  sd_0?: number;
  sd_pos2?: number;
  sd_pos3?: number;
}

export function KmsChart({
  indicator,
  jenisKelamin,
  bands,
  history,
}: {
  indicator: KmsIndicatorTab;
  jenisKelamin?: 'L' | 'P';
  bands: KmsBandPointType[];
  history: KmsMeasurementPoint[];
}) {
  const { chartData, xLabel, yLabel, unit } = useMemo(() => {
    const xMap = new Map<number, ChartPoint>();

    for (const b of bands) {
      xMap.set(b.nilai_acuan, {
        x: b.nilai_acuan,
        sd_neg3: b.sd_neg3,
        sd_neg2: b.sd_neg2,
        sd_0: b.sd_0,
        sd_pos2: b.sd_pos2,
        sd_pos3: b.sd_pos3,
      });
    }

    for (const h of history) {
      let xVal: number | null = null;
      let yVal: number | null = null;
      let zVal: number | null = null;

      if (indicator === 'bbu') {
        xVal = h.umur_bulan;
        yVal = h.bb_kg;
        zVal = h.z_bbu;
      } else if (indicator === 'tbu') {
        xVal = h.umur_bulan;
        yVal = h.tb_cm;
        zVal = h.z_tbu;
      } else {
        xVal = h.tb_cm !== null ? Math.round(h.tb_cm * 2) / 2 : null;
        yVal = h.bb_kg;
        zVal = h.z_bbtb;
      }

      if (xVal === null || yVal === null) continue;

      const existing = xMap.get(xVal) ?? { x: xVal };
      xMap.set(xVal, {
        ...existing,
        actual: yVal,
        tanggal: h.tanggal,
        status_nt: h.status_nt,
        z_score: zVal,
      });
    }

    const sorted = Array.from(xMap.values()).sort((a, b) => a.x - b.x);
    return {
      chartData: sorted,
      xLabel: indicator === 'bbtb' ? 'Tinggi / Panjang Badan (cm)' : 'Umur Anak (bulan)',
      yLabel: indicator === 'tbu' ? 'Tinggi / Panjang (cm)' : 'Berat Badan (kg)',
      unit: indicator === 'tbu' ? 'cm' : 'kg',
    };
  }, [indicator, bands, history]);

  const hasActualPoints = chartData.some(
    (d) => d.actual !== null && d.actual !== undefined
  );

  if (!hasActualPoints && bands.length === 0) {
    return (
      <div className="h-[300px] rounded-xl border border-primary-100 bg-primary-50/30 flex flex-col items-center justify-center p-6 text-center space-y-2">
        <p className="font-semibold text-base text-slate-800">
          Belum ada data penimbangan untuk ditampilkan pada grafik ini
        </p>
        <p className="text-sm text-slate-600 max-w-md">
          Catat berat dan tinggi badan anak di Meja 2 Penimbangan untuk mulai melihat kurva
          pertumbuhan KMS.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {bands.length === 0 && (
        <div className="rounded-xl border border-primary-200 bg-primary-50/50 p-3.5 flex items-start gap-2.5 text-sm text-primary-900">
          <Info className="w-4 h-4 text-primary-600 shrink-0 mt-0.5" />
          <span>
            Data acuan WHO untuk indikator{' '}
            <strong>
              {indicator === 'bbu' ? 'BB/U' : indicator === 'tbu' ? 'TB/U' : 'BB/TB'}
            </strong>{' '}
            ({jenisKelamin === 'P' ? 'Perempuan' : 'Laki-laki'}) belum tersedia di database —
            menampilkan garis pertumbuhan aktual anak (pink). Impor file Excel/CSV WHO untuk
            indikator dan jenis kelamin ini di Pengaturan Admin agar pita referensi -3 SD s.d. +3
            SD dan status Z-score muncul.
          </span>
        </div>
      )}

      {/* Legenda Ringkas */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-1 rounded-full bg-primary-500 inline-block" />
          <span>Pertumbuhan Anak</span>
        </span>
        {bands.length > 0 && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-clinical-normal inline-block" />
              <span>Median (0 SD)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 border-t-2 border-dashed border-clinical-warning inline-block" />
              <span>Batas ±2 SD</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 border-t-2 border-dashed border-clinical-danger inline-block" />
              <span>Batas ±3 SD (BGM / Ekstrem)</span>
            </span>
          </>
        )}
      </div>

      <div className="w-full h-[320px] sm:h-[380px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 12, right: 16, bottom: 20, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
            <XAxis
              dataKey="x"
              type="number"
              domain={['dataMin', 'dataMax']}
              tick={{ fontSize: 12, fill: '#475569' }}
              label={{
                value: xLabel,
                position: 'insideBottom',
                offset: -10,
                style: { fontSize: 12, fill: '#475569', fontWeight: 600 },
              }}
            />
            <YAxis
              tick={{ fontSize: 12, fill: '#475569' }}
              width={48}
              label={{
                value: yLabel,
                angle: -90,
                position: 'insideLeft',
                offset: 10,
                style: { fontSize: 12, fill: '#475569', fontWeight: 600 },
              }}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const pt = payload[0]?.payload as ChartPoint | undefined;
                if (!pt) return null;
                return (
                  <div className="rounded-xl border border-primary-200 bg-white p-3 shadow-md text-xs space-y-1">
                    <p className="font-bold text-slate-900">
                      {indicator === 'bbtb' ? `Tinggi ${pt.x} cm` : `Umur ${pt.x} bulan`}
                    </p>
                    {pt.actual !== null && pt.actual !== undefined && (
                      <p className="text-primary-700 font-semibold tabular-nums">
                        Hasil Anak: {pt.actual} {unit}
                        {pt.status_nt ? ` · Status ${pt.status_nt}` : ''}
                      </p>
                    )}
                    {pt.tanggal && (
                      <p className="text-slate-600">
                        Tanggal: {formatTanggalIndonesia(pt.tanggal, 'd MMM yyyy')}
                      </p>
                    )}
                    {pt.z_score !== null && pt.z_score !== undefined && (
                      <p className="text-slate-700 tabular-nums">Z-Score: {pt.z_score} SD</p>
                    )}
                    {pt.sd_0 !== undefined && (
                      <p className="text-slate-500 pt-1 border-t border-slate-100 tabular-nums">
                        Median WHO: {pt.sd_0} {unit} (-2 SD: {pt.sd_neg2} · -3 SD: {pt.sd_neg3})
                      </p>
                    )}
                  </div>
                );
              }}
            />

            {bands.length > 0 && (
              <>
                <Line
                  type="monotone"
                  dataKey="sd_pos3"
                  stroke="#DC2626"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="sd_pos2"
                  stroke="#D97706"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="sd_0"
                  stroke="#16A34A"
                  strokeWidth={1.75}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="sd_neg2"
                  stroke="#D97706"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="sd_neg3"
                  stroke="#DC2626"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
              </>
            )}

            <Line
              type="monotone"
              dataKey="actual"
              stroke="#EC4899"
              strokeWidth={3}
              connectNulls
              dot={{ r: 5, fill: '#EC4899', stroke: '#FFFFFF', strokeWidth: 2 }}
              activeDot={{ r: 7, fill: '#DB2777', stroke: '#FFFFFF', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
