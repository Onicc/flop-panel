import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Gauge,
  HardDrive,
  Layers,
  Percent,
  RefreshCw,
  Server,
  Wallet,
} from "lucide-react";
import type { RangeKey } from "@shared/types";
import {
  formatCompact,
  formatDuration,
  formatFlopCompact,
  formatNumber,
  formatPercent,
  formatRelative,
} from "@shared/format";
import { getOverview } from "../api/client";
import {
  buildCalibrationOption,
  buildMetricOption,
  buildOnlineOption,
  buildStackedCapOption,
} from "../charts/options";
import { ChartCard } from "../components/ChartCard";
import { MinerTable } from "../components/MinerTable";
import {
  AlertStrip,
  ErrorState,
  KpiCard,
  PageHeader,
  RangeTabs,
  SectionCard,
  Skeleton,
} from "../components/ui";

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-[132px]" />
        ))}
      </div>
      <Skeleton className="h-[360px]" />
      <Skeleton className="h-[300px]" />
    </div>
  );
}

export function DashboardPage() {
  const [range, setRange] = useState<RangeKey>("24h");
  const [capMode, setCapMode] = useState<"total" | "miner">("total");
  const query = useQuery({
    queryKey: ["overview", range],
    queryFn: () => getOverview(range),
    refetchInterval: 60_000,
  });
  const data = query.data;

  const options = useMemo(() => {
    if (!data) return null;
    return {
      cap: buildStackedCapOption(
        capMode === "total" ? data.charts.cap : data.charts.capByMiner,
        range,
      ),
      calibration: buildCalibrationOption(data.charts.calibration, range),
      online: buildOnlineOption(data.charts.online, range, data.summary.total),
      stake: buildMetricOption(data.charts.stake, range, "stake"),
      balance: buildMetricOption(data.charts.balance, range, "balance"),
      networkShare: buildMetricOption(data.charts.networkShare, range, "network_share"),
    };
  }, [data, range, capMode]);

  if (query.isLoading && !data) return <DashboardSkeleton />;
  if (query.isError && !data) {
    return (
      <ErrorState
        message={query.error instanceof Error ? query.error.message : "无法加载总览"}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!data || !options) return <DashboardSkeleton />;

  const s = data.summary;
  const network = data.network;
  const networkText =
    network.calibratedGn !== null
      ? `全网 ${formatCompact(network.calibratedGn, 2)} Gₙ/s`
      : "全网数据暂不可用";

  return (
    <div className="space-y-6">
      <PageHeader
        title="总览"
        description="多台 FLOP Testnet 矿机的状态、校准算力、质押、余额与本地历史。所有数据来自面板缓存，上游异常时仍可查看最后好值。"
        actions={
          <>
            <span className="hidden text-xs text-muted sm:inline">
              更新于 {formatRelative(data.generatedAt)}
            </span>
            <RangeTabs value={range} onChange={setRange} />
            <Link to="/settings" className="btn btn-primary px-3 py-1.5 text-xs">
              管理矿机
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        }
      />

      {query.isError ? (
        <div className="rounded-xl border border-warn/30 bg-warn/10 px-4 py-2.5 text-xs text-warn">
          本次自动刷新失败，当前展示的是上一次成功加载的数据。
        </div>
      ) : null}

      <AlertStrip alerts={data.alerts} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <KpiCard
          label="矿机状态"
          value={
            <span>
              {s.online}
              <span className="text-muted">/{s.total}</span>
            </span>
          }
          sub={`离线 ${s.offline} · 未知 ${s.unknown}`}
          icon={<Activity className="h-4 w-4" />}
          tone={s.offline > 0 ? "warn" : "ok"}
        />
        <KpiCard
          label="总校准算力"
          value={
            <span>
              {formatCompact(s.totalCapGn, 2)}
              <span className="ml-1 text-xs font-normal text-muted">Gₙ/s</span>
            </span>
          }
          sub={`在线算力 ${formatCompact(s.onlineCapGn, 2)} Gₙ/s`}
          icon={<Gauge className="h-4 w-4" />}
          tone="accent"
        />
        <KpiCard
          label="H100 等效"
          value={s.totalH100e.toFixed(2)}
          sub={`网络占比 ${formatPercent(s.networkShare, 2)} · ${networkText}`}
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiCard
          label="总质押"
          value={
            <span>
              {formatFlopCompact(s.totalStakeFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub={`账户余额 ${formatFlopCompact(s.totalBalanceFlop)} FLOP`}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiCard
          label="GPU 数量"
          value={formatNumber(s.totalGpus)}
          sub={`${s.total} 台矿机 · ${s.online} 台在线`}
          icon={<HardDrive className="h-4 w-4" />}
        />
        <KpiCard
          label="24h 在线率"
          value={formatPercent(s.uptime24h, 1)}
          sub={`数据年龄 ${formatDuration(s.dataAgeSeconds)} · 采集 ${data.status.pollIntervalSeconds}s`}
          icon={<Percent className="h-4 w-4" />}
          tone={s.uptime24h !== null && s.uptime24h < 0.9 ? "warn" : "ok"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          className="xl:col-span-2"
          title={capMode === "total" ? "总算力 · 汇总" : "总算力 · 按矿机堆叠"}
          subtitle={
            capMode === "total"
              ? "所有启用矿机的校准算力合计 · Gₙ/s；历史从面板首次采集开始"
              : "按矿机拆分；缺失分桶对最后好值做 6 小时前向填充"
          }
          actions={
            <div className="inline-flex rounded-lg border border-line bg-ink-950/60 p-0.5">
              {(
                [
                  ["total", "汇总"],
                  ["miner", "按矿机"],
                ] as Array<["total" | "miner", string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setCapMode(value)}
                  className={
                    capMode === value
                      ? "rounded-md bg-accent/15 px-2.5 py-1 text-xs text-accent"
                      : "rounded-md px-2.5 py-1 text-xs text-muted hover:text-fg"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          }
          option={options.cap}
          height={320}
          emptyTitle="暂无采集历史"
          emptyDescription="采集器成功完成两次以上轮询后，这里会出现按矿机堆叠的算力曲线。校准事件回溯见下方。"
        />
        <ChartCard
          title="在线矿机数"
          subtitle="每个时间桶取最后一条快照；在线 = worker 最近 15 分钟上报"
          option={options.online}
          height={260}
          emptyTitle="暂无在线历史"
        />
        <ChartCard
          title="校准容量回溯"
          subtitle="来自 calibrationReport.events 的真实事件重建，虚线；不是实时采集"
          option={options.calibration}
          height={260}
          emptyTitle="暂无校准事件"
          emptyDescription="矿机详情接口返回校准事件后，这里会显示可追溯的容量变化。"
        />
        <ChartCard
          title="总质押"
          subtitle="Self + Sponsored + Delegated，FLOP"
          option={options.stake}
          height={260}
          emptyTitle="暂无质押历史"
        />
        <ChartCard
          title="总余额"
          subtitle="账户余额合计，FLOP；余额每 15 分钟采样一次"
          option={options.balance}
          height={260}
          emptyTitle="暂无余额历史"
        />
        <ChartCard
          className="xl:col-span-2"
          title="网络占比"
          subtitle="本面板在线校准算力 / 全网校准算力；网络数据每 5 分钟采样"
          option={options.networkShare}
          height={260}
          emptyTitle="暂无网络占比历史"
          emptyDescription="需要至少一次成功的网络统计采集。"
        />
      </div>

      <SectionCard
        title="矿机列表"
        subtitle="点击任意矿机查看详情、校准事件、Work sessions 与原始 JSON"
        actions={
          <Link to="/settings" className="btn px-3 py-1.5 text-xs">
            管理矿机
          </Link>
        }
        bodyClassName="p-0"
      >
        <MinerTable miners={data.miners} />
      </SectionCard>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/60 bg-ink-900/40 px-4 py-3 text-[11px] text-muted">
        <div className="flex items-center gap-2">
          <Server className="h-3.5 w-3.5 text-accent" />
          上游 {data.status.upstreamBaseUrl} · 每 {data.status.pollIntervalSeconds}s 轮询 · 每小时{" "}
          {data.status.requestsLastHour} 次请求
        </div>
        <div className="flex items-center gap-2">
          <RefreshCw className="h-3.5 w-3.5" />
          浏览器只读本地缓存，不直接请求官方 API
        </div>
      </div>
    </div>
  );
}
