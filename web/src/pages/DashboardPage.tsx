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
  Wallet,
} from "lucide-react";
import type { RangeKey } from "@shared/types";
import {
  formatCompact,
  formatFlopCompact,
  formatNumber,
  formatPercent,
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
import {
  apiErrorMessage,
  formatDurationI18n,
  formatRelativeI18n,
  localizeSeries,
  useI18n,
} from "../i18n";

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-64" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">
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
  const { t, lang } = useI18n();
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
    const capSeries = localizeSeries(
      capMode === "total" ? data.charts.cap : data.charts.capByMiner,
      t,
    );
    return {
      cap: buildStackedCapOption(capSeries, range, lang),
      calibration: buildCalibrationOption(localizeSeries(data.charts.calibration, t), range, lang),
      online: buildOnlineOption(
        localizeSeries(data.charts.online, t),
        range,
        data.summary.total,
        lang,
      ),
      stake: buildMetricOption(localizeSeries(data.charts.stake, t), range, "stake", lang),
      balance: buildMetricOption(
        localizeSeries(data.charts.balance, t),
        range,
        "balance",
        lang,
      ),
      networkShare: buildMetricOption(
        localizeSeries(data.charts.networkShare, t),
        range,
        "network_share",
        lang,
      ),
    };
  }, [data, range, capMode, lang, t]);

  if (query.isLoading && !data) return <DashboardSkeleton />;
  if (query.isError && !data) {
    return (
      <ErrorState
        message={apiErrorMessage(query.error, t, lang)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!data || !options) return <DashboardSkeleton />;

  const s = data.summary;
  const network = data.network;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("dashboard.title")}
        description={t("dashboard.description")}
        actions={
          <>
            <span className="hidden text-xs text-muted sm:inline">
              {t("common.updated")} {formatRelativeI18n(data.generatedAt, lang)}
            </span>
            <RangeTabs value={range} onChange={setRange} />
            <Link to="/miners" className="btn btn-primary px-3 py-1.5 text-xs">
              {t("dashboard.manageMiners")}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        }
      />

      {query.isError ? (
        <div className="rounded-xl border border-warn/30 bg-warn/10 px-4 py-2.5 text-xs text-warn">
          {t("dashboard.autoRefreshFailed")}
        </div>
      ) : null}

      <AlertStrip alerts={data.alerts} />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">
        <KpiCard
          label={t("kpi.minerStatus")}
          value={
            <span>
              {s.online}
              <span className="text-muted">/{s.total}</span>
            </span>
          }
          sub={t("kpi.minerStatusSub", { offline: s.offline, unknown: s.unknown })}
          icon={<Activity className="h-4 w-4" />}
          tone={s.offline > 0 ? "warn" : "ok"}
        />
        <KpiCard
          label={t("kpi.totalCapacity")}
          value={
            <span>
              {formatCompact(s.totalCapGn, 2)}
              <span className="ml-1 text-xs font-normal text-muted">Gₙ/s</span>
            </span>
          }
          sub={t("kpi.onlineCapacity", { value: formatCompact(s.onlineCapGn, 2) })}
          icon={<Gauge className="h-4 w-4" />}
          tone="accent"
        />
        <KpiCard
          label={t("kpi.h100e")}
          value={s.totalH100e.toFixed(2)}
          sub={t("kpi.h100eSub", {
            share: formatPercent(s.networkShare, 2),
            network: network.calibratedGn
              ? formatCompact(network.calibratedGn, 2)
              : t("common.notAvailable"),
          })}
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiCard
          label={t("kpi.totalStake")}
          value={
            <span>
              {formatFlopCompact(s.totalStakeFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub={t("kpi.accountBalance", { value: formatFlopCompact(s.totalBalanceFlop) })}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiCard
          label={t("kpi.gpus")}
          value={formatNumber(s.totalGpus)}
          sub={t("kpi.gpusSub", { total: s.total, online: s.online })}
          icon={<HardDrive className="h-4 w-4" />}
        />
        <KpiCard
          label={t("kpi.uptime")}
          value={formatPercent(s.uptime24h, 1)}
          sub={t("kpi.uptimeSub", {
            age: formatDurationI18n(s.dataAgeSeconds, lang),
            interval: data.status.pollIntervalSeconds,
          })}
          icon={<Percent className="h-4 w-4" />}
          tone={s.uptime24h !== null && s.uptime24h < 0.9 ? "warn" : "ok"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          className="xl:col-span-2"
          title={capMode === "total" ? t("dashboard.capTotalTitle") : t("dashboard.capMinerTitle")}
          subtitle={
            capMode === "total"
              ? t("dashboard.capSubtitleTotal")
              : t("dashboard.capSubtitleMiner")
          }
          actions={
            <div className="inline-flex rounded-lg border border-line bg-ink-950/60 p-0.5">
              {(
                [
                  ["total", t("dashboard.modeTotal")],
                  ["miner", t("dashboard.modeMiner")],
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
          emptyTitle={t("empty.noHistory")}
          emptyDescription={t("empty.noHistoryDesc")}
        />
        <ChartCard
          title={t("dashboard.onlineTitle")}
          subtitle={t("dashboard.onlineSubtitle")}
          option={options.online}
          height={260}
          emptyTitle={t("empty.noOnlineHistory")}
        />
        <ChartCard
          title={t("dashboard.calibrationTitle")}
          subtitle={t("dashboard.calibrationSubtitle")}
          option={options.calibration}
          height={260}
          emptyTitle={t("empty.noCalibration")}
          emptyDescription={t("empty.noCalibrationDesc")}
        />
        <ChartCard
          title={t("dashboard.stakeTitle")}
          subtitle={t("dashboard.stakeSubtitle")}
          option={options.stake}
          height={260}
          emptyTitle={t("empty.noStakeHistory")}
        />
        <ChartCard
          title={t("dashboard.balanceTitle")}
          subtitle={t("dashboard.balanceSubtitle")}
          option={options.balance}
          height={260}
          emptyTitle={t("empty.noBalanceHistory")}
        />
        <ChartCard
          className="xl:col-span-2"
          title={t("dashboard.networkShareTitle")}
          subtitle={t("dashboard.networkShareSubtitle")}
          option={options.networkShare}
          height={260}
          emptyTitle={t("empty.noNetworkHistory")}
          emptyDescription={t("empty.noNetworkHistoryDesc")}
        />
      </div>

      <SectionCard
        title={t("dashboard.minersTitle")}
        subtitle={t("dashboard.minersSubtitle")}
        actions={
          <Link to="/miners" className="btn px-3 py-1.5 text-xs">
            {t("dashboard.manageMiners")}
          </Link>
        }
        bodyClassName="p-0"
      >
        <MinerTable miners={data.miners} />
      </SectionCard>
    </div>
  );
}
