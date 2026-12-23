import React, { useMemo, useState } from 'react';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  sublabel?: string;
}

interface InteractiveDonutChartProps {
  title: string;
  subtitle?: string;
  centerLabel: string;
  slices: DonutSlice[];
  formatValue: (val: number) => string;
  emptyMessage?: string;
  headerAction?: React.ReactNode;
}

export const InteractiveDonutChart: React.FC<InteractiveDonutChartProps> = ({
  title,
  subtitle,
  centerLabel,
  slices,
  formatValue,
  emptyMessage = 'No recorded amounts in this period yet.',
  headerAction,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  const positiveSlices = useMemo(
    () => slices.filter((s) => Number.isFinite(s.value) && s.value > 0),
    [slices]
  );

  const total = useMemo(
    () => positiveSlices.reduce((acc, s) => acc + s.value, 0),
    [positiveSlices]
  );

  const activeId = hoveredId ?? pinnedId;
  const activeSlice = useMemo(
    () => positiveSlices.find((s) => s.id === activeId) ?? null,
    [positiveSlices, activeId]
  );

  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (total <= 0) return [];
    let cumulativeFraction = 0;
    return positiveSlices.map((slice) => {
      const fraction = slice.value / total;
      const strokeLength = Math.max(0, fraction * circumference);
      const offset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;
      return {
        ...slice,
        fraction,
        pct: fraction * 100,
        strokeLength,
        offset,
      };
    });
  }, [positiveSlices, total, circumference]);

  return (
    <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#0A0A0A] truncate">{title}</h3>
          {subtitle && <p className="text-xs text-[#737373] mt-0.5">{subtitle}</p>}
        </div>
        {headerAction}
      </div>

      {total <= 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-8 text-center gap-3">
          <svg viewBox="0 0 160 160" className="w-32 h-32">
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke="#E5E5E5"
              strokeWidth="16"
              strokeDasharray="6 6"
            />
            <text
              x="80"
              y="84"
              textAnchor="middle"
              className="fill-[#737373] text-[12px] font-semibold"
            >
              No data
            </text>
          </svg>
          <p className="text-xs text-[#737373] max-w-[220px]">{emptyMessage}</p>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row xl:flex-col 2xl:flex-row items-center gap-5">
          {/* Interactive SVG Donut */}
          <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 180 180"
              className="w-full h-full -rotate-90 overflow-visible"
              role="img"
              aria-label={title}
            >
              {/* Subtle base track */}
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke="#F4F4F5"
                strokeWidth="20"
              />
              {segments.map((seg) => {
                const isActive = activeId === seg.id;
                const isDimmed = activeId !== null && !isActive;
                // Gap only when multiple segments exist
                const gap = segments.length > 1 ? 2.5 : 0;
                const visibleLength = Math.max(1, seg.strokeLength - gap);
                return (
                  <circle
                    key={seg.id}
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isActive ? 26 : 20}
                    strokeDasharray={`${visibleLength} ${circumference}`}
                    strokeDashoffset={seg.offset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.32 : 1}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() =>
                      setPinnedId((prev) => (prev === seg.id ? null : seg.id))
                    }
                  />
                );
              })}
            </svg>

            {/* Center Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 pointer-events-none">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#737373] truncate max-w-[100px]">
                {activeSlice ? activeSlice.label : centerLabel}
              </span>
              <span className="mt-0.5 text-sm sm:text-base font-bold text-[#0A0A0A] tabular-nums leading-tight">
                {formatValue(activeSlice ? activeSlice.value : total)}
              </span>
              {activeSlice ? (
                <span className="mt-0.5 text-[11px] font-bold text-[#525252] tabular-nums">
                  {((activeSlice.value / total) * 100).toFixed(1)}%
                </span>
              ) : (
                <span className="mt-0.5 text-[10px] text-[#737373]">
                  {segments.length} {segments.length === 1 ? 'slice' : 'slices'}
                </span>
              )}
            </div>
          </div>

          {/* Interactive Legend */}
          <div className="w-full flex-1 space-y-1.5 min-w-0">
            {segments.map((seg) => {
              const isActive = activeId === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() =>
                    setPinnedId((prev) => (prev === seg.id ? null : seg.id))
                  }
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 transition-colors text-xs ${
                    isActive ? 'bg-[#F4F4F5]' : 'hover:bg-[#FAFAFB]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="font-semibold text-[#0A0A0A] truncate">
                      {seg.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="font-bold text-[#0A0A0A]">
                      {formatValue(seg.value)}
                    </span>
                    <span className="text-[11px] text-[#737373] w-10 text-right">
                      {seg.pct.toFixed(0)}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export interface MonthlyChartDatum {
  ym: string;
  shortMonth: string;
  monthName: string;
  salesTotal: number;
  totalOutflow: number;
  netProfit: number;
  bankedTotal: number;
  totalOrders: number;
  soldPerfumes: number;
}

interface MonthlyComparisonBarChartProps {
  year: number;
  data: MonthlyChartDatum[];
  selectedMonthYm: string;
  onSelectMonth: (ym: string) => void;
  formatValue: (val: number) => string;
}

export const MonthlyComparisonBarChart: React.FC<MonthlyComparisonBarChartProps> = ({
  year,
  data,
  selectedMonthYm,
  onSelectMonth,
  formatValue,
}) => {
  const [hoveredYm, setHoveredYm] = useState<string | null>(null);
  const [mode, setMode] = useState<'profitability' | 'cashflow'>('profitability');

  const activeDatum = useMemo(() => {
    const targetYm = hoveredYm ?? selectedMonthYm;
    return data.find((d) => d.ym === targetYm) ?? data[0];
  }, [data, hoveredYm, selectedMonthYm]);

  const maxVal = useMemo(() => {
    let max = 0;
    for (const d of data) {
      if (mode === 'profitability') {
        max = Math.max(max, d.salesTotal, d.totalOutflow, Math.max(0, d.netProfit));
      } else {
        max = Math.max(max, d.salesTotal, d.bankedTotal);
      }
    }
    return max > 0 ? max : 100;
  }, [data, mode]);

  const formatAxisTick = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
    return String(Math.round(val));
  };

  return (
    <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-[#0A0A0A]">
            {year} Monthly Performance Graph
          </h3>
          <p className="text-xs text-[#737373]">
            Hover any month to inspect exact numbers, or click a bar to load that month below.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-1 self-start">
          <button
            type="button"
            onClick={() => setMode('profitability')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'profitability'
                ? 'bg-[#0A0A0A] text-white'
                : 'text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            Sales vs Costs
          </button>
          <button
            type="button"
            onClick={() => setMode('cashflow')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'cashflow'
                ? 'bg-[#0A0A0A] text-white'
                : 'text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            Sales vs Banked
          </button>
        </div>
      </div>

      {/* Live Hover / Selected Month Summary Strip */}
      {activeDatum && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-[#FAFAFB] border border-[#E5E5E5] rounded-xl p-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Focused Month
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#0A0A0A] mt-0.5">
              {activeDatum.monthName} {year}
            </p>
            <p className="text-[11px] text-[#525252] tabular-nums">
              {activeDatum.totalOrders} orders · {activeDatum.soldPerfumes} bottles
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Sales Revenue
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#0A0A0A] tabular-nums mt-0.5">
              {formatValue(activeDatum.salesTotal)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Costs & Payroll
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#D97706] tabular-nums mt-0.5">
              {formatValue(activeDatum.totalOutflow)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Banked / Saved
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#2563EB] tabular-nums mt-0.5">
              {formatValue(activeDatum.bankedTotal)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Net Profit
            </p>
            <p
              className={`text-xs sm:text-sm font-bold tabular-nums mt-0.5 ${
                activeDatum.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
              }`}
            >
              {formatValue(activeDatum.netProfit)}
            </p>
          </div>
        </div>
      )}

      {/* Interactive Bar Chart */}
      <div className="pt-2">
        <div className="flex gap-2">
          {/* Y-Axis Labels */}
          <div className="hidden sm:flex flex-col justify-between text-[10px] font-medium text-[#737373] tabular-nums pb-6 pr-1 text-right w-11 shrink-0">
            <span>{formatAxisTick(maxVal)}</span>
            <span>{formatAxisTick(maxVal * 0.75)}</span>
            <span>{formatAxisTick(maxVal * 0.5)}</span>
            <span>{formatAxisTick(maxVal * 0.25)}</span>
            <span>0</span>
          </div>

          {/* 12 Month Columns */}
          <div className="flex-1 relative">
            {/* Horizontal grid lines */}
            <div className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between pointer-events-none">
              {[0, 1, 2, 3, 4].map((line) => (
                <div key={line} className="border-t border-dashed border-[#E5E5E5] w-full" />
              ))}
            </div>

            <div className="relative z-10 grid grid-cols-12 gap-1 sm:gap-2 items-end h-52 sm:h-60 pb-6">
              {data.map((d) => {
                const isSelected = d.ym === selectedMonthYm;
                const isHovered = d.ym === hoveredYm;

                const salesPct = Math.max(
                  d.salesTotal > 0 ? 4 : 0,
                  Math.min(100, (d.salesTotal / maxVal) * 100)
                );
                const secondVal = mode === 'profitability' ? d.totalOutflow : d.bankedTotal;
                const secondPct = Math.max(
                  secondVal > 0 ? 4 : 0,
                  Math.min(100, (secondVal / maxVal) * 100)
                );
                const profitVal = Math.max(0, d.netProfit);
                const profitPct = Math.max(
                  profitVal > 0 ? 4 : 0,
                  Math.min(100, (profitVal / maxVal) * 100)
                );

                return (
                  <button
                    key={d.ym}
                    type="button"
                    onMouseEnter={() => setHoveredYm(d.ym)}
                    onMouseLeave={() => setHoveredYm(null)}
                    onClick={() => onSelectMonth(d.ym)}
                    aria-label={`${d.monthName} ${year}: Sales ${formatValue(d.salesTotal)}`}
                    className={`group h-full flex flex-col justify-end items-center rounded-lg px-0.5 pt-1 transition-colors relative ${
                      isSelected
                        ? 'bg-[#FEFCE8] ring-1 ring-[#EAB308]'
                        : isHovered
                          ? 'bg-[#F4F4F5]'
                          : ''
                    }`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center gap-0.5 sm:gap-1 px-0.5">
                      {/* Bar 1: Sales */}
                      <div
                        className="w-full max-w-[12px] bg-[#0A0A0A] rounded-t-sm transition-all duration-300"
                        style={{ height: `${salesPct}%` }}
                      />
                      {/* Bar 2: Outflows OR Banked */}
                      <div
                        className={`w-full max-w-[12px] rounded-t-sm transition-all duration-300 ${
                          mode === 'profitability' ? 'bg-[#F59E0B]' : 'bg-[#2563EB]'
                        }`}
                        style={{ height: `${secondPct}%` }}
                      />
                      {/* Bar 3: Net Profit (only in profitability mode) */}
                      {mode === 'profitability' && (
                        <div
                          className="w-full max-w-[10px] bg-[#16A34A] rounded-t-sm transition-all duration-300 hidden md:block"
                          style={{ height: `${profitPct}%` }}
                        />
                      )}
                    </div>

                    <span
                      className={`absolute bottom-1 text-[10px] tabular-nums ${
                        isSelected
                          ? 'font-bold text-[#0A0A0A]'
                          : 'font-medium text-[#737373] group-hover:text-[#0A0A0A]'
                      }`}
                    >
                      {d.shortMonth}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Chart Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F0F0] text-xs text-[#525252]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0A0A0A]" />
              <span>Sales Revenue</span>
            </span>
            {mode === 'profitability' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B]" />
                  <span>Total Costs (Stock + Payroll + Exp.)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
                  <span>Net Profit</span>
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
                <span>Money Banked / Saved</span>
              </span>
            )}
          </div>
          <span className="text-[11px] text-[#737373]">
            Selected: <strong className="text-[#0A0A0A]">{activeDatum?.monthName}</strong>
          </span>
        </div>
      </div>
    </div>
  );
};

export interface MonthlyExpenseChartDatum {
  ym: string;
  shortMonth: string;
  monthName: string;
  totalAmount: number;
  statutoryAmount: number;
  variableAmount: number;
  manziniAmount: number;
  mbabaneAmount: number;
  sharedAmount: number;
  entryCount: number;
  topCategoryName: string;
  topCategoryAmount: number;
}

interface MonthlyExpenseBarChartProps {
  year: number;
  data: MonthlyExpenseChartDatum[];
  selectedMonthYm: string;
  onSelectMonth: (ym: string) => void;
  formatValue: (val: number) => string;
  headerAction?: React.ReactNode;
}

export const MonthlyExpenseBarChart: React.FC<MonthlyExpenseBarChartProps> = ({
  year,
  data,
  selectedMonthYm,
  onSelectMonth,
  formatValue,
  headerAction,
}) => {
  const [hoveredYm, setHoveredYm] = useState<string | null>(null);
  const [mode, setMode] = useState<'breakdown' | 'branch'>('breakdown');

  const activeDatum = useMemo(() => {
    const targetYm = hoveredYm ?? selectedMonthYm;
    return data.find((d) => d.ym === targetYm) ?? data[0];
  }, [data, hoveredYm, selectedMonthYm]);

  const maxVal = useMemo(() => {
    let max = 0;
    for (const d of data) {
      if (mode === 'breakdown') {
        max = Math.max(max, d.totalAmount);
      } else {
        max = Math.max(max, d.manziniAmount, d.mbabaneAmount, d.sharedAmount);
      }
    }
    return max > 0 ? max : 100;
  }, [data, mode]);

  const formatAxisTick = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
    return String(Math.round(val));
  };

  return (
    <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-[#0A0A0A]">
            {year} Monthly Expenses Chart
          </h3>
          <p className="text-xs text-[#737373]">
            Hover or tap any month to inspect spending totals, fixed costs, and shop split.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerAction}
          <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-1">
            <button
              type="button"
              onClick={() => setMode('breakdown')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'breakdown'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              Fixed vs Ad-hoc
            </button>
            <button
              type="button"
              onClick={() => setMode('branch')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'branch'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              By Shop
            </button>
          </div>
        </div>
      </div>

      {/* Focused Month Summary Strip */}
      {activeDatum && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-[#FAFAFB] border border-[#E5E5E5] rounded-xl p-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Focused Month
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#0A0A0A] mt-0.5">
              {activeDatum.monthName} {year}
            </p>
            <p className="text-[11px] text-[#525252] tabular-nums">
              {activeDatum.entryCount} {activeDatum.entryCount === 1 ? 'entry' : 'entries'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Total Spent
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#0A0A0A] tabular-nums mt-0.5">
              {formatValue(activeDatum.totalAmount)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Statutory / Fixed
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#D97706] tabular-nums mt-0.5">
              {formatValue(activeDatum.statutoryAmount)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Ad-hoc / Other
            </p>
            <p className="text-xs sm:text-sm font-bold text-[#525252] tabular-nums mt-0.5">
              {formatValue(activeDatum.variableAmount)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Top Category
            </p>
            <p className="text-xs font-bold text-[#0A0A0A] truncate mt-0.5">
              {activeDatum.topCategoryName}
            </p>
            {activeDatum.topCategoryAmount > 0 && (
              <p className="text-[11px] text-[#525252] tabular-nums">
                {formatValue(activeDatum.topCategoryAmount)}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Interactive Bar Chart */}
      <div className="pt-2">
        <div className="flex gap-2">
          <div className="hidden sm:flex flex-col justify-between text-[10px] font-medium text-[#737373] tabular-nums pb-6 pr-1 text-right w-11 shrink-0">
            <span>{formatAxisTick(maxVal)}</span>
            <span>{formatAxisTick(maxVal * 0.75)}</span>
            <span>{formatAxisTick(maxVal * 0.5)}</span>
            <span>{formatAxisTick(maxVal * 0.25)}</span>
            <span>0</span>
          </div>

          <div className="flex-1 relative">
            <div className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between pointer-events-none">
              {[0, 1, 2, 3, 4].map((line) => (
                <div key={line} className="border-t border-dashed border-[#E5E5E5] w-full" />
              ))}
            </div>

            <div className="relative z-10 grid grid-cols-12 gap-1 sm:gap-2 items-end h-52 sm:h-60 pb-6">
              {data.map((d) => {
                const isSelected = d.ym === selectedMonthYm;
                const isHovered = d.ym === hoveredYm;

                const totalPct =
                  d.totalAmount > 0
                    ? Math.max(4, Math.min(100, (d.totalAmount / maxVal) * 100))
                    : 0;
                const statRatio =
                  d.totalAmount > 0 ? Math.min(1, d.statutoryAmount / d.totalAmount) : 0;
                const varRatio = Math.max(0, 1 - statRatio);

                const mzPct =
                  d.manziniAmount > 0
                    ? Math.max(4, Math.min(100, (d.manziniAmount / maxVal) * 100))
                    : 0;
                const mbPct =
                  d.mbabaneAmount > 0
                    ? Math.max(4, Math.min(100, (d.mbabaneAmount / maxVal) * 100))
                    : 0;
                const shPct =
                  d.sharedAmount > 0
                    ? Math.max(4, Math.min(100, (d.sharedAmount / maxVal) * 100))
                    : 0;

                return (
                  <button
                    key={d.ym}
                    type="button"
                    onMouseEnter={() => setHoveredYm(d.ym)}
                    onMouseLeave={() => setHoveredYm(null)}
                    onClick={() => onSelectMonth(d.ym)}
                    aria-label={`${d.monthName} ${year}: Expenses ${formatValue(d.totalAmount)}`}
                    className={`group h-full flex flex-col justify-end items-center rounded-lg px-0.5 pt-1 transition-colors relative ${
                      isSelected
                        ? 'bg-[#FEFCE8] ring-1 ring-[#EAB308]'
                        : isHovered
                          ? 'bg-[#F4F4F5]'
                          : ''
                    }`}
                  >
                    {mode === 'breakdown' ? (
                      <div className="w-full flex-1 flex items-end justify-center px-1">
                        <div
                          className="w-full max-w-[24px] flex flex-col justify-end rounded-t-sm overflow-hidden transition-all duration-300"
                          style={{ height: `${totalPct}%` }}
                        >
                          {varRatio > 0 && (
                            <div
                              className="w-full bg-[#0A0A0A]"
                              style={{ height: `${varRatio * 100}%` }}
                            />
                          )}
                          {statRatio > 0 && (
                            <div
                              className="w-full bg-[#F59E0B]"
                              style={{ height: `${statRatio * 100}%` }}
                            />
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="w-full flex-1 flex items-end justify-center gap-0.5 px-0.5">
                        <div
                          className="w-full max-w-[10px] bg-[#0A0A0A] rounded-t-sm transition-all duration-300"
                          style={{ height: `${mzPct}%` }}
                        />
                        <div
                          className="w-full max-w-[10px] bg-[#2563EB] rounded-t-sm transition-all duration-300"
                          style={{ height: `${mbPct}%` }}
                        />
                        <div
                          className="w-full max-w-[10px] bg-[#10B981] rounded-t-sm transition-all duration-300 hidden md:block"
                          style={{ height: `${shPct}%` }}
                        />
                      </div>
                    )}

                    <span
                      className={`absolute bottom-1 text-[10px] tabular-nums ${
                        isSelected
                          ? 'font-bold text-[#0A0A0A]'
                          : 'font-medium text-[#737373] group-hover:text-[#0A0A0A]'
                      }`}
                    >
                      {d.shortMonth}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Chart Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F0F0] text-xs text-[#525252]">
          <div className="flex flex-wrap items-center gap-4">
            {mode === 'breakdown' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#0A0A0A]" />
                  <span>Ad-hoc / Variable</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B]" />
                  <span>Statutory / Fixed</span>
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#0A0A0A]" />
                  <span>Manzini</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
                  <span>Mbabane</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                  <span>Shared / HQ</span>
                </span>
              </>
            )}
          </div>
          <span className="text-[11px] text-[#737373]">
            Selected: <strong className="text-[#0A0A0A]">{activeDatum?.monthName}</strong>
          </span>
        </div>
      </div>
    </div>
  );
};

