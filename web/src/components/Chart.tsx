import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import { useI18n } from "../i18n";
import { usePreferences } from "../preferences";

export function Chart({
  option,
  height = 280,
  ariaLabel,
}: {
  option: EChartsOption;
  height?: number;
  ariaLabel?: string;
}) {
  const { t } = useI18n();
  const { chartZoom } = usePreferences();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const chart = echarts.init(element, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const nextOption = chartZoom ? option : { ...option, dataZoom: [] };
    chartRef.current?.setOption(nextOption, { notMerge: true, lazyUpdate: false });
  }, [option, chartZoom]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel ?? t("ui.historyChart")}
      style={{ height }}
      className="w-full"
    />
  );
}
