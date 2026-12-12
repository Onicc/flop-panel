import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Coins,
  Cpu,
  Gauge,
  HardDrive,
  Layers,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import type { MinerEvent, RangeKey } from "@shared/types";
import {
  formatCompact,
  formatFlop,
  formatFlopCompact,
  formatH100e,
  formatNumber,
  formatPercent,
  shortAddress,
} from "@shared/format";
import { getMinerDetail, refresh } from "../api/client";
import {
  buildCapWithCalibrationOption,
  buildMetricOption,
  buildPerMinerOnlineOption,
} from "../charts/options";
import { ChartCard } from "../components/ChartCard";
import {
  CopyButton,
  EmptyState,
  ErrorState,
  InlineError,
  KpiCard,
  RangeTabs,
  SectionCard,
  Skeleton,
  StatusBadge,
  cn,
} from "../components/ui";
import {
  apiErrorMessage,
  formatDateTimeI18n,
  formatDurationI18n,
  formatRelativeI18n,
  localizeSeries,
  useI18n,
} from "../i18n";

type TabKey = "overview" | "events" | "work" | "raw";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "—";
}

function Meta({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-xl border border-line/60 bg-ink-950/40 px-3.5 py-3">
      <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">{label}</div>
      <div className="mt-1 text-sm text-fg">{value}</div>
      {sub ? <div className="mt-0.5 text-[11px] text-muted">{sub}</div> : null}
    </div>
  );
}

function EventsTable({ events }: { events: MinerEvent[] }) {
  const { t, lang } = useI18n();
  if (events.length === 0) {
    return <EmptyState title={t("detail.events.emptyTitle")} description={t("detail.events.emptyDesc")} />;
  }
  return (
    <div className="overflow-x-auto">
      <table className="table-base min-w-[720px]">
        <thead>
          <tr>
            <th className="th">{t("detail.events.type")}</th>
            <th className="th">{t("detail.events.event")}</th>
            <th className="th">{t("detail.events.block")}</th>
            <th className="th">{t("detail.events.time")}</th>
            <th className="th">{t("detail.events.capacity")}</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id} className="hover:bg-ink-800/40">
              <td className="td">
                <span
                  className={cn(
                    "badge",
                    event.kind === "calibration"
                      ? "border-violet/30 bg-violet/10 text-violet"
                      : "border-accent/30 bg-accent/10 text-accent",
                  )}
                >
                  {event.kind === "calibration" ? t("common.calibration") : t("common.staking")}
                </span>
              </td>
              <td className="td text-xs text-fg">{event.event}</td>
              <td className="td mono text-xs text-muted">{event.blockNumber ?? "—"}</td>
              <td className="td text-xs text-muted">{formatDateTimeI18n(event.ts, lang)}</td>
              <td className="td mono text-xs text-fg">
                {event.capGn === null ? "—" : `${formatCompact(event.capGn, 2)} Gₙ/s`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MinerDetailPage() {
  const { t, lang } = useI18n();
  const { address } = useParams<{ address: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [range, setRange] = useState<RangeKey>("7d");
  const [tab, setTab] = useState<TabKey>("overview");
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["miner", address, range],
    queryFn: () => getMinerDetail(address!, range),
    enabled: Boolean(address),
    refetchInterval: 60_000,
  });
  const data = query.data;

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const options = useMemo(() => {
    if (!data) return null;
    return {
      cap: buildCapWithCalibrationOption(
        localizeSeries(data.history.cap.series, t),
        range,
        lang,
      ),
      online: buildPerMinerOnlineOption(
        localizeSeries(data.history.online.series, t),
        range,
        lang,
      ),
      balance: buildMetricOption(
        localizeSeries(data.history.balance.series, t),
        range,
        "balance",
        lang,
      ),
      stake: buildMetricOption(
        localizeSeries(data.history.stake.series, t),
        range,
        "stake",
        lang,
      ),
    };
  }, [data, range, lang, t]);

  if (!address) {
    navigate("/", { replace: true });
    return null;
  }

  if (query.isLoading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-[132px]" />
          ))}
        </div>
        <Skeleton className="h-[340px]" />
      </div>
    );
  }
  if (query.isError && !data) {
    return (
      <ErrorState
        message={apiErrorMessage(query.error, t, lang)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!data || !options) return null;

  const miner = data.miner;
  const gpu = miner.gpuModels[0];
  const calibrationEventCount = data.events.filter(
    (event) => event.kind === "calibration",
  ).length;
  const sponsors = asArray(data.sponsorPositions).map(asRecord).filter(Boolean) as Array<
    Record<string, unknown>
  >;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh(address);
      setNotice(t("detail.refreshQueued"));
      await queryClient.invalidateQueries({ queryKey: ["miner", address] });
    } catch (error) {
      setNotice(apiErrorMessage(error, t, lang) || t("detail.refreshFailed"));
    } finally {
      setRefreshing(false);
    }
  };

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "overview", label: t("detail.tabs.overview") },
    { key: "events", label: t("detail.tabs.events", { count: data.events.length }) },
    { key: "work", label: t("detail.tabs.work") },
    { key: "raw", label: t("detail.tabs.raw") },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/" className="btn btn-ghost px-2.5 py-1.5 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("detail.back")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <RangeTabs value={range} onChange={setRange} />
          <button
            type="button"
            className="btn px-3 py-1.5 text-xs"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            {t("detail.refresh")}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge availability={miner.availability} />
            {miner.calibrationPhase ? (
              <span className="badge border-violet/30 bg-violet/10 text-violet">
                {t("detail.calibrationBadge", { phase: miner.calibrationPhase })}
              </span>
            ) : null}
            {miner.blacklisted ? (
              <span className="badge border-bad/30 bg-bad/10 text-bad">
                {t("detail.blacklisted")}
              </span>
            ) : null}
            {miner.upgradeStatus === "required" ? (
              <span className="badge border-bad/30 bg-bad/10 text-bad">
                {t("detail.upgradeRequired")}
              </span>
            ) : null}
          </div>
          <h1 className="mt-2 text-balance text-2xl font-semibold tracking-tight">{miner.label}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="mono text-xs text-muted">{miner.address}</span>
            <CopyButton text={miner.address} />
          </div>
        </div>
        <div className="text-right text-xs text-muted">
          <div>{t("detail.dataAge", { age: formatDurationI18n(miner.dataAgeSeconds, lang) })}</div>
          <div className="mt-1">
            {t("detail.updatedAt", { time: formatRelativeI18n(miner.lastGoodAt, lang) })}
          </div>
          {notice ? <div className="mt-1 text-accent">{notice}</div> : null}
        </div>
      </div>

      {miner.error ? (
        <InlineError message={t("detail.lastError", { error: miner.error })} />
      ) : null}
      {query.isError ? (
        <div className="rounded-xl border border-warn/30 bg-warn/10 px-4 py-2.5 text-xs text-warn">
          {t("detail.autoRefreshFailed")}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">
        <KpiCard
          label={t("detail.kpi.capacity")}
          value={
            <span>
              {formatCompact(miner.capGn, 2)}
              <span className="ml-1 text-xs font-normal text-muted">Gₙ/s</span>
            </span>
          }
          sub={`${formatH100e(miner.h100e)} H100e`}
          icon={<Gauge className="h-4 w-4" />}
          tone="accent"
        />
        <KpiCard
          label={t("detail.kpi.totalStake")}
          value={
            <span>
              {formatFlopCompact(miner.totalStakeFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub={t("detail.kpi.selfSponsored", {
            self: formatFlopCompact(miner.selfStakeWei),
            sponsored: formatFlopCompact(miner.sponsoredStakeWei),
          })}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiCard
          label={t("detail.kpi.balance")}
          value={
            <span>
              {formatFlopCompact(miner.balanceFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub={t("detail.kpi.balanceSub")}
          icon={<Coins className="h-4 w-4" />}
        />
        <KpiCard
          label={t("detail.kpi.gpu")}
          value={formatNumber(miner.gpuCount)}
          sub={
            gpu ? (
              <span className="block truncate" title={gpu.name}>
                {gpu.count}× {gpu.name.replace(/^NVIDIA\s+/i, "")}
              </span>
            ) : (
              t("detail.kpi.gpuUndeclared")
            )
          }
          icon={<HardDrive className="h-4 w-4" />}
        />
        <KpiCard
          label={t("detail.kpi.rewards")}
          value={
            <span>
              {formatFlopCompact(miner.totalRewardsFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub={t("detail.kpi.rewardsSub", { value: formatFlopCompact(miner.totalSlashedFlop) })}
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiCard
          label={t("detail.kpi.risk")}
          value={formatNumber(miner.strikes)}
          sub={
            miner.blacklisted
              ? t("detail.kpi.riskBlacklisted")
              : miner.isActive === null
                ? t("detail.kpi.riskUnknown")
                : miner.isActive
                  ? t("detail.kpi.riskActive")
                  : t("detail.kpi.riskInactive")
          }
          icon={<ShieldAlert className="h-4 w-4" />}
          tone={miner.blacklisted || (miner.strikes ?? 0) > 0 ? "bad" : "ok"}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Meta
          label={t("detail.meta.lastSeen")}
          value={formatRelativeI18n(miner.lastSeenAt, lang)}
          sub={formatDateTimeI18n(miner.lastSeenAt, lang)}
        />
        <Meta
          label={t("detail.meta.lastJob")}
          value={formatRelativeI18n(miner.lastJobAt, lang)}
          sub={
            miner.lastJobKind
              ? t("detail.meta.jobType", { kind: miner.lastJobKind })
              : t("detail.meta.notReported")
          }
        />
        <Meta
          label={t("detail.meta.uptime")}
          value={formatPercent(miner.uptime24h, 1)}
          sub={t("detail.meta.interval", { interval: data.status.pollIntervalSeconds })}
        />
        <Meta
          label={t("detail.meta.calibrationExpiry")}
          value={
            miner.calibrationExpiresAt
              ? formatDateTimeI18n(miner.calibrationExpiresAt, lang)
              : "—"
          }
          sub={
            miner.calibrationExpiresBlock
              ? t("detail.meta.estimatedBlock", {
                  block: formatNumber(miner.calibrationExpiresBlock),
                  estimated: t("common.estimated"),
                })
              : t("detail.meta.notReported")
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          className="xl:col-span-2"
          title={t("detail.charts.capTitle")}
          subtitle={t("detail.charts.capSubtitle")}
          option={options.cap}
          height={320}
          emptyTitle={t("detail.charts.capEmpty")}
          emptyDescription={t("detail.charts.capEmptyDesc")}
        />
        <ChartCard
          title={t("detail.charts.onlineTitle")}
          subtitle={t("detail.charts.onlineSubtitle")}
          option={options.online}
          height={250}
        />
        <ChartCard
          title={t("detail.charts.balanceTitle")}
          subtitle={t("detail.charts.balanceSubtitle")}
          option={options.balance}
          height={250}
        />
        <ChartCard
          className="xl:col-span-2"
          title={t("detail.charts.stakeTitle")}
          subtitle={t("detail.charts.stakeSubtitle")}
          option={options.stake}
          height={250}
        />
      </div>

      <div className="flex flex-wrap gap-2 border-b border-line/60 pb-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-medium transition",
              tab === item.key
                ? "bg-accent/15 text-accent"
                : "text-muted hover:bg-ink-800 hover:text-fg",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <SectionCard
            title={t("detail.calibration.title")}
            subtitle={t("detail.calibration.subtitle")}
          >
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[
                [t("detail.calibration.phase"), miner.calibrationPhase ?? "—"],
                [t("detail.calibration.lease"), miner.leaseState ?? "—"],
                [
                  t("detail.calibration.capacity"),
                  miner.capGn === null ? "—" : `${formatCompact(miner.capGn, 2)} Gₙ/s`,
                ],
                [t("detail.calibration.h100e"), formatH100e(miner.h100e)],
                [
                  t("detail.calibration.expiresBlock"),
                  miner.calibrationExpiresBlock
                    ? `#${formatNumber(miner.calibrationExpiresBlock)}`
                    : "—",
                ],
                [
                  t("detail.calibration.estimatedExpiry"),
                  formatDateTimeI18n(miner.calibrationExpiresAt, lang),
                ],
                [
                  t("detail.calibration.registeredBlock"),
                  miner.registeredBlock ? `#${formatNumber(miner.registeredBlock)}` : "—",
                ],
                [
                  t("detail.calibration.verifiedEvents"),
                  formatNumber(calibrationEventCount),
                ],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-4 border-b border-line/30 pb-2"
                >
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mono text-right text-xs text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard title={t("detail.gpu.title")} subtitle={t("detail.gpu.subtitle")}>
            {miner.gpuModels.length === 0 ? (
              <EmptyState
                title={t("detail.gpu.undeclaredTitle")}
                description={t("detail.gpu.undeclaredDesc")}
              />
            ) : (
              <div className="space-y-2">
                {miner.gpuModels.map((item) => (
                  <div
                    key={`${item.name}-${item.count}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-line/50 bg-ink-950/40 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs text-fg">{item.name}</div>
                      <div className="text-[11px] text-muted">
                        {item.memoryMib
                          ? t("detail.gpu.vram", { gb: Math.round(item.memoryMib / 1024) })
                          : t("detail.gpu.vramUnknown")}
                      </div>
                    </div>
                    <div className="mono text-sm text-accent">{item.count}×</div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title={t("detail.work.title")} subtitle={t("detail.work.subtitle")}>
            <div className="grid grid-cols-3 gap-3">
              {[
                [t("detail.work.settled"), data.work.settled],
                [t("detail.work.committed"), data.work.committed],
                [t("detail.work.inFlight"), data.work.inFlight],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-line/50 bg-ink-950/40 p-3 text-center"
                >
                  <div className="text-[10px] uppercase tracking-[0.1em] text-muted">{label}</div>
                  <div className="mono mt-1 text-xl text-fg">
                    {formatNumber(value as number | null)}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 text-[11px] leading-5 text-muted">{t("detail.work.note")}</div>
          </SectionCard>

          <SectionCard title={t("detail.account.title")} subtitle={t("detail.account.subtitle")}>
            <dl className="space-y-3 text-sm">
              {[
                [t("detail.account.balance"), `${formatFlop(miner.balanceWei)} FLOP`],
                [t("detail.account.rewards"), `${formatFlop(miner.totalRewardsWei)} FLOP`],
                [t("detail.account.slashed"), `${formatFlop(miner.totalSlashedWei)} FLOP`],
                [
                  t("detail.account.lastError"),
                  miner.pollFailCount > 0
                    ? `${miner.error ?? t("common.unknown")} (${miner.pollFailCount})`
                    : t("detail.account.none"),
                ],
                [t("detail.account.upstream"), data.status.upstreamBaseUrl],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-line/30 pb-2"
                >
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="break-all text-right text-xs text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          {sponsors.length > 0 ? (
            <SectionCard
              title={t("detail.sponsors.title")}
              subtitle={t("detail.sponsors.subtitle")}
              className="xl:col-span-2"
              bodyClassName="p-0"
            >
              <div className="overflow-x-auto">
                <table className="table-base min-w-[720px]">
                  <thead>
                    <tr>
                      <th className="th">{t("detail.sponsors.sponsor")}</th>
                      <th className="th">{t("detail.sponsors.amount")}</th>
                      <th className="th">{t("detail.sponsors.remaining")}</th>
                      <th className="th">{t("detail.sponsors.status")}</th>
                      <th className="th">{t("detail.sponsors.policy")}</th>
                      <th className="th">{t("detail.sponsors.startBlock")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sponsors.map((sponsor, index) => (
                      <tr key={String(sponsor.id ?? index)} className="hover:bg-ink-800/40">
                        <td className="td mono text-xs text-muted">
                          {shortAddress(text(sponsor.sponsor))}
                        </td>
                        <td className="td mono text-xs text-fg">
                          {formatFlop(text(sponsor.amount))} FLOP
                        </td>
                        <td className="td mono text-xs text-muted">
                          {formatFlop(text(sponsor.remainingPrincipal))} FLOP
                        </td>
                        <td className="td text-xs">{text(sponsor.status)}</td>
                        <td className="td text-xs">{text(sponsor.rewardPolicy)}</td>
                        <td className="td mono text-xs text-muted">{text(sponsor.startedBlock)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          ) : null}
        </div>
      ) : null}

      {tab === "events" ? (
        <SectionCard
          title={t("detail.events.title")}
          subtitle={t("detail.events.subtitle")}
          bodyClassName="p-0"
        >
          <EventsTable events={data.events} />
        </SectionCard>
      ) : null}

      {tab === "work" ? (
        <SectionCard
          title={t("detail.workSessions.title")}
          subtitle={t("detail.workSessions.subtitle")}
          bodyClassName="p-0"
        >
          {data.work.recentSessions.length === 0 ? (
            <EmptyState
              title={t("detail.workSessions.emptyTitle")}
              description={t("detail.workSessions.emptyDesc")}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base min-w-[760px]">
                <thead>
                  <tr>
                    <th className="th">{t("detail.workSessions.channel")}</th>
                    <th className="th">{t("detail.workSessions.agent")}</th>
                    <th className="th">{t("detail.workSessions.status")}</th>
                    <th className="th">{t("detail.workSessions.payment")}</th>
                    <th className="th">{t("detail.workSessions.escrow")}</th>
                    <th className="th">{t("detail.workSessions.modelHash")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.work.recentSessions.map((session, index) => (
                    <tr key={session.channelId ?? index} className="hover:bg-ink-800/40">
                      <td className="td mono text-xs text-fg">
                        {shortAddress(session.channelId, 8, 6)}
                      </td>
                      <td className="td mono text-xs text-muted">
                        {shortAddress(session.agent, 8, 6)}
                      </td>
                      <td className="td text-xs">{session.status ?? "—"}</td>
                      <td className="td text-xs">{session.paymentStatus ?? "—"}</td>
                      <td className="td mono text-xs text-muted">
                        {session.escrowWei ? `${formatFlop(session.escrowWei)} FLOP` : "—"}
                      </td>
                      <td className="td mono text-xs text-muted">
                        {shortAddress(session.modelHash, 8, 6)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      ) : null}

      {tab === "raw" ? (
        <SectionCard
          title={t("detail.raw.title")}
          subtitle={t("detail.raw.subtitle")}
          bodyClassName="p-0"
        >
          <pre className="max-h-[680px] overflow-auto bg-ink-950/60 p-5 text-[11px] leading-5 text-muted">
            {data.raw ? JSON.stringify(data.raw, null, 2) : t("detail.raw.empty")}
          </pre>
        </SectionCard>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/60 bg-ink-900/40 px-4 py-3 text-[11px] text-muted">
        <div className="flex items-center gap-2">
          <Cpu className="h-3.5 w-3.5 text-accent" />
          {t("detail.footer.upstream", {
            interval: data.status.pollIntervalSeconds,
            time: formatRelativeI18n(data.status.lastMinerSuccessAt, lang),
          })}
        </div>
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5" />
          {t("detail.footer.keep")}
        </div>
      </div>
    </div>
  );
}
