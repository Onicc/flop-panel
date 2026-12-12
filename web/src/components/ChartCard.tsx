import type { ReactNode } from "react";
import type { EChartsOption } from "echarts";
import { Chart } from "./Chart";
import { cn, EmptyState } from "./ui";

export function ChartCard({
  title,
  subtitle,
  actions,
  option,
  height = 280,
  emptyTitle = "暂无历史数据",
  emptyDescription,
  className,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  option: EChartsOption | null;
  height?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}) {
  return (
    <section className={cn("card overflow-hidden", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line/60 px-5 py-4">
        <div className="min-w-0">
          <h2 className="section-title">{title}</h2>
          {subtitle ? <p className="mt-1 text-xs leading-5 text-muted">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="px-3 pb-3 pt-2">
        {option ? (
          <Chart option={option} height={height} ariaLabel={title} />
        ) : (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        )}
      </div>
    </section>
  );
}
