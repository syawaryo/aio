"use client";

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

export interface Series {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

const axis = { stroke: "var(--text-3)", fontSize: 11, tickLine: false, axisLine: { stroke: "var(--border)" } } as const;
const tooltipStyle = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--text)" },
  labelStyle: { color: "var(--text-2)", fontWeight: 600 },
  itemStyle: { color: "var(--text)" },
};
const fmtPct = (v: unknown) => (typeof v === "number" ? `${Math.round(v * 100)}%` : String(v));
// 凡例テキストは系列色ではなくテキスト色で描く（色はマーカーだけが担う）
const legendText = (value: unknown) => <span style={{ color: "var(--text-2)" }}>{String(value)}</span>;
const legend = { wrapperStyle: { fontSize: 12 }, iconType: "plainline" as const, formatter: legendText };

export function TrendChart({ data, series, markers = [], percent = true, height = 280, autoScale = false }: {
  data: Record<string, unknown>[];
  series: Series[];
  markers?: { x: string; label: string }[];
  percent?: boolean;
  height?: number;
  autoScale?: boolean;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: -8 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        <XAxis dataKey="x" {...axis} />
        <YAxis {...axis} tickFormatter={percent ? fmtPct : undefined} domain={percent && !autoScale ? [0, 1] : [0, "auto"]} />
        <Tooltip {...tooltipStyle} formatter={(v) => (percent ? fmtPct(v) : (v as number).toLocaleString())} cursor={{ stroke: "var(--text-3)", strokeDasharray: "3 3" }} />
        {series.length > 1 && <Legend {...legend} />}
        {markers.map((m) => (
          <ReferenceLine key={m.x + m.label} x={m.x} stroke="var(--text-3)" strokeDasharray="4 4" label={{ value: m.label, position: "insideTopLeft", fontSize: 10, fill: "var(--text-2)" }} />
        ))}
        {series.map((s) => (
          <Line isAnimationActive={false} key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={s.key === "own" || s.key === "all" ? 2.5 : 2}
            strokeDasharray={s.dashed ? "5 4" : undefined} dot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)", fill: s.color }} activeDot={{ r: 5 }} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function StackedAreaChart({ data, series, height = 260 }: { data: Record<string, unknown>[]; series: Series[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        <XAxis dataKey="x" {...axis} minTickGap={24} />
        <YAxis {...axis} />
        <Tooltip {...tooltipStyle} cursor={{ stroke: "var(--text-3)", strokeDasharray: "3 3" }} />
        <Legend {...legend} iconType="square" />
        {series.map((s) => (
          <Area isAnimationActive={false} key={s.key} type="monotone" dataKey={s.key} name={s.label} stackId="1" stroke={s.color} strokeWidth={1.5} fill={s.color} fillOpacity={0.85} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function StackedBars({ data, series, horizontal = false, percent = false, height = 260 }: {
  data: Record<string, unknown>[];
  series: Series[];
  horizontal?: boolean;
  percent?: boolean;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 8, right: 16, bottom: 0, left: horizontal ? 24 : -8 }} barCategoryGap={horizontal ? 6 : "20%"}>
        <CartesianGrid stroke="var(--grid)" vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" {...axis} tickFormatter={percent ? fmtPct : undefined} domain={percent ? [0, 1] : undefined} />
            <YAxis type="category" dataKey="x" {...axis} width={90} />
          </>
        ) : (
          <>
            <XAxis dataKey="x" {...axis} minTickGap={16} />
            <YAxis {...axis} tickFormatter={percent ? fmtPct : undefined} />
          </>
        )}
        <Tooltip {...tooltipStyle} formatter={(v) => (percent ? fmtPct(v) : (v as number).toLocaleString())} cursor={{ fill: "var(--surface-2)" }} />
        <Legend {...legend} iconType="square" />
        {series.map((s, i) => (
          <Bar isAnimationActive={false} key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={s.color} stroke="var(--surface)" strokeWidth={1}
            radius={i === series.length - 1 ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
