import type { EChartsOption } from "echarts";
import type { MetricKey, RangeKey, Series } from "@shared/types";
import type { Lang } from "../i18n";
import { formatCompact, formatNumber, formatPercent } from "@shared/format";
import { RANGE_MS } from "@shared/ranges";

const COLORS = [
  "#38bdf8",
  "#22c55e",
  "#a78bfa",
  "#f59e0b",
  "#f472b6",
  "#2dd4bf",
  "#fb7185",
  "#84cc16",
  "#c084fc",
  "#facc15",
  "#60a5fa",
  "#34d399",
];

const AXIS_COLOR = "#8ba2bd";
const GRID_COLOR = "rgba(29, 51, 80, 0.55)";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatAxisTime(ts: number, range: RangeKey, showTime = false): string {
  const date = new Date(ts);
  if (showTime || range === "1h" || range === "24h") {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatTooltipTime(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMetricValue(
  value: number | null | undefined,
  metric: MetricKey,
  lang: Lang,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  switch (metric) {
    case "cap":
      return `${formatCompact(value, 2)} Gₙ/s`;
    case "online":
      return `${value} ${lang === "zh" ? "台" : "miners"}`;
    case "balance":
    case "stake":
    case "rewards":
      return `${formatNumber(value, 2)} FLOP`;
    case "gpu_count":
      return `${value} ${lang === "zh" ? "张" : "GPUs"}`;
    case "network_share":
      return formatPercent(value, 2);
    default:
      return String(value);
  }
}

function seriesSpan(series: Series[]): number {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const item of series) {
    for (const point of item.points) {
      if (point.ts < min) min = point.ts;
      if (point.ts > max) max = point.ts;
    }
  }
  return Number.isFinite(min) && Number.isFinite(max) ? max - min : 0;
}

function axisFormatter(metric: MetricKey, value: number): string {
  if (metric === "online") return `${value}`;
  if (metric === "cap") return formatCompact(value, 1);
  if (metric === "gpu_count") return `${value}`;
  if (metric === "network_share") return `${(value * 100).toFixed(1)}%`;
  return formatCompact(value, 1);
}

function baseOption(range: RangeKey, metric: MetricKey, spanMs: number): EChartsOption {
  const fixedWindowMs = range === "all" ? null : RANGE_MS[range];
  const now = Date.now();
  const showTime =
    range === "1h" ||
    range === "24h" ||
    (range === "all" && spanMs <= 2 * 24 * 60 * 60 * 1000);
  return {
    backgroundColor: "transparent",
    animation: false,
    textStyle: { color: AXIS_COLOR, fontSize: 11 },
    grid: { left: 10, right: 16, top: 34, bottom: 10, containLabel: true },
    legend: {
      top: 0,
      left: 0,
      type: "scroll",
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: AXIS_COLOR, fontSize: 11 },
      pageIconColor: AXIS_COLOR,
      pageTextStyle: { color: AXIS_COLOR },
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#0b1220",
      borderColor: "#1d3350",
      borderWidth: 1,
      textStyle: { color: "#e8eef8", fontSize: 12 },
      axisPointer: { type: "line", lineStyle: { color: "#38bdf8", opacity: 0.35 } },
    },
    xAxis: {
      type: "time",
      min: fixedWindowMs === null ? undefined : now - fixedWindowMs,
      max: fixedWindowMs === null ? undefined : now,
      axisLine: { lineStyle: { color: "#1d3350" } },
      axisTick: { show: false },
      axisLabel: {
        color: AXIS_COLOR,
        fontSize: 10,
        hideOverlap: true,
        formatter: (value: number) => formatAxisTime(value, range, showTime),
      },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      scale: metric === "balance" || metric === "stake",
      axisLabel: {
        color: AXIS_COLOR,
        fontSize: 10,
        formatter: (value: number) => axisFormatter(metric, value),
      },
      splitLine: { lineStyle: { color: GRID_COLOR } },
    },
    dataZoom: [{ type: "inside", throttle: 50 }],
  };
}

function pointsFor(series: Series): Array<[number, number | null]> {
  return series.points.map((point) => [point.ts, point.value]);
}

function axisTooltip(
  params: unknown,
  metric: MetricKey,
  lang: Lang,
  options: { total?: boolean; suffix?: string } = {},
): string {
  const list = Array.isArray(params) ? params : [params];
  const first = list[0] as { axisValue?: number } | undefined;
  const ts = first?.axisValue;
  let html = `<div style="margin-bottom:6px;color:#8ba2bd">${
    typeof ts === "number" ? formatTooltipTime(ts) : ""
  }</div>`;
  let total = 0;
  let hasTotal = false;
  for (const item of list) {
    const entry = item as {
      seriesName?: string;
      marker?: string;
      value?: [number, number | null];
      color?: string;
    };
    const value = Array.isArray(entry.value) ? entry.value[1] : null;
    if (value !== null && value !== undefined) {
      total += value;
      hasTotal = true;
    }
    html += `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;line-height:20px">`;
    html += `<span>${entry.marker ?? ""}${escapeHtml(entry.seriesName ?? "")}</span>`;
    html += `<b style="color:#e8eef8">${formatMetricValue(value, metric, lang)}</b>`;
    html += `</div>`;
  }
  if (options.total && hasTotal) {
    html += `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #1d3350;display:flex;justify-content:space-between;gap:16px"><span>${
      lang === "zh" ? "合计" : "Total"
    }</span><b style="color:#38bdf8">${formatMetricValue(total, metric, lang)}</b></div>`;
  }
  if (options.suffix) {
    html += `<div style="margin-top:4px;color:#8ba2bd;font-size:11px">${escapeHtml(
      options.suffix,
    )}</div>`;
  }
  return html;
}

export function buildStackedCapOption(
  series: Series[],
  range: RangeKey,
  lang: Lang,
): EChartsOption | null {
  const live = series.filter((item) => item.kind === "live" && item.points.length > 0);
  if (live.length === 0) return null;
  const option = baseOption(range, "cap", seriesSpan(live));
  option.tooltip = {
    ...(option.tooltip as object),
    formatter: (params: unknown) =>
      axisTooltip(params, "cap", lang, { total: live.length > 1 }),
  };
  option.series = live.map((item, index) => {
    const color = COLORS[index % COLORS.length];
    return {
      name: item.label,
      type: "line",
      stack: "cap",
      data: pointsFor(item),
      showSymbol: item.points.length <= 1,
      symbol: "circle",
      symbolSize: 5,
      smooth: false,
      lineStyle: { width: 1.4, color },
      itemStyle: { color },
      areaStyle: { opacity: 0.16, color },
      emphasis: { focus: "series" },
      connectNulls: false,
    };
  });
  return option;
}

export function buildCalibrationOption(
  series: Series[],
  range: RangeKey,
  lang: Lang,
): EChartsOption | null {
  const calibration = series.find((item) => item.kind === "calibration" && item.points.length > 0);
  if (!calibration) return null;
  const option = baseOption(range, "cap", seriesSpan([calibration]));
  option.legend = { show: false };
  option.tooltip = {
    ...(option.tooltip as object),
    formatter: (params: unknown) => axisTooltip(params, "cap", lang),
  };
  option.series = [
    {
      name: calibration.label,
      type: "line",
      data: pointsFor(calibration),
      showSymbol: calibration.points.length <= 1,
      symbol: "circle",
      symbolSize: 5,
      step: "end",
      smooth: false,
      lineStyle: { width: 2, type: "dashed", color: "#a78bfa" },
      itemStyle: { color: "#a78bfa" },
      areaStyle: { opacity: 0.08, color: "#a78bfa" },
    },
  ];
  return option;
}

export function buildOnlineOption(
  series: Series[],
  range: RangeKey,
  totalMiners: number,
  lang: Lang,
): EChartsOption | null {
  const online = series.find((item) => item.kind === "live" && item.points.length > 0);
  if (!online) return null;
  const option = baseOption(range, "online", seriesSpan([online]));
  option.legend = { show: false };
  option.yAxis = {
    ...(option.yAxis as object),
    min: 0,
    max: Math.max(1, totalMiners),
    interval: totalMiners <= 8 ? 1 : undefined,
    minInterval: 1,
  };
  option.tooltip = {
    ...(option.tooltip as object),
    formatter: (params: unknown) => axisTooltip(params, "online", lang),
  };
  option.series = [
    {
      name: lang === "zh" ? "在线矿机数" : "Online miners",
      type: "line",
      data: pointsFor(online),
      showSymbol: online.points.length <= 1,
      symbol: "circle",
      symbolSize: 5,
      step: "end",
      smooth: false,
      lineStyle: { width: 2, color: "#22c55e" },
      itemStyle: { color: "#22c55e" },
      areaStyle: { opacity: 0.14, color: "#22c55e" },
    },
  ];
  return option;
}

export function buildCapWithCalibrationOption(
  series: Series[],
  range: RangeKey,
  lang: Lang,
): EChartsOption | null {
  const live = series.find((item) => item.kind === "live" && item.points.length > 0);
  const calibration = series.find(
    (item) => item.kind === "calibration" && item.points.length > 0,
  );
  if (!live && !calibration) return null;
  const option = baseOption(range, "cap", seriesSpan(series));
  option.legend = { show: Boolean(live && calibration) };
  option.tooltip = {
    ...(option.tooltip as object),
    formatter: (params: unknown) => axisTooltip(params, "cap", lang),
  };
  const chartSeries: NonNullable<EChartsOption["series"]> = [];
  if (live) {
    chartSeries.push({
      name: live.label,
      type: "line",
      data: pointsFor(live),
      showSymbol: live.points.length <= 1,
      symbol: "circle",
      symbolSize: 5,
      smooth: false,
      lineStyle: { width: 2, color: "#38bdf8" },
      itemStyle: { color: "#38bdf8" },
      areaStyle: { opacity: 0.12, color: "#38bdf8" },
    });
  }
  if (calibration) {
    chartSeries.push({
      name: calibration.label,
      type: "line",
      data: pointsFor(calibration),
      showSymbol: calibration.points.length <= 1,
      symbol: "circle",
      symbolSize: 5,
      step: "end",
      smooth: false,
      lineStyle: { width: 2, type: "dashed", color: "#a78bfa" },
      itemStyle: { color: "#a78bfa" },
    });
  }
  option.series = chartSeries;
  return option;
}

export function buildPerMinerOnlineOption(
  series: Series[],
  range: RangeKey,
  lang: Lang,
): EChartsOption | null {
  const online = series.find((item) => item.kind === "live" && item.points.length > 0);
  if (!online) return null;
  const option = baseOption(range, "online", seriesSpan([online]));
  option.legend = { show: false };
  option.yAxis = {
    ...(option.yAxis as object),
    min: 0,
    max: 1,
    interval: 1,
    axisLabel: {
      color: AXIS_COLOR,
      fontSize: 10,
      formatter: (value: number) =>
        value === 1 ? (lang === "zh" ? "在线" : "Online") : value === 0 ? (lang === "zh" ? "离线" : "Offline") : "",
    },
  };
  option.tooltip = {
    ...(option.tooltip as object),
    formatter: (params: unknown) => {
      const list = Array.isArray(params) ? params : [params];
      const first = list[0] as { axisValue?: number; value?: [number, number | null] } | undefined;
      const ts = first?.axisValue;
      const value = Array.isArray(first?.value) ? first.value[1] : null;
      const label =
        value === 1
          ? lang === "zh"
            ? "在线"
            : "Online"
          : value === 0
            ? lang === "zh"
              ? "离线"
              : "Offline"
            : lang === "zh"
              ? "无数据"
              : "No data";
      return `<div style="margin-bottom:4px;color:#8ba2bd">${
        typeof ts === "number" ? formatTooltipTime(ts) : ""
      }</div><b style="color:#e8eef8">${label}</b>`;
    },
  };
  option.series = [
    {
      name: lang === "zh" ? "在线状态" : "Online status",
      type: "line",
      data: pointsFor(online),
      showSymbol: online.points.length <= 1,
      symbol: "circle",
      symbolSize: 5,
      step: "end",
      smooth: false,
      lineStyle: { width: 2, color: "#22c55e" },
      itemStyle: { color: "#22c55e" },
      areaStyle: { opacity: 0.12, color: "#22c55e" },
    },
  ];
  return option;
}

export function buildMetricOption(
  series: Series[],
  range: RangeKey,
  metric: MetricKey,
  lang: Lang,
): EChartsOption | null {
  const live = series.find((item) => item.kind === "live" && item.points.length > 0);
  if (!live) return null;
  const option = baseOption(range, metric, seriesSpan([live]));
  option.legend = { show: false };
  option.tooltip = {
    ...(option.tooltip as object),
    formatter: (params: unknown) => axisTooltip(params, metric, lang),
  };
  const color =
    metric === "balance"
      ? "#38bdf8"
      : metric === "stake"
        ? "#a78bfa"
        : metric === "network_share"
          ? "#f59e0b"
          : "#2dd4bf";
  option.series = [
    {
      name: live.label,
      type: "line",
      data: pointsFor(live),
      showSymbol: live.points.length <= 1,
      symbol: "circle",
      symbolSize: 5,
      smooth: false,
      lineStyle: { width: 2, color },
      itemStyle: { color },
      areaStyle: { opacity: 0.12, color },
    },
  ];
  return option;
}
