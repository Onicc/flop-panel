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
  formatDateTime,
  formatDuration,
  formatFlop,
  formatFlopCompact,
  formatH100e,
  formatNumber,
  formatPercent,
  formatRelative,
  shortAddress,
} from "@shared/format";
import { ApiError, getMinerDetail, refresh } from "../api/client";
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

type TabKey = "overview" | "events" | "work" | "raw";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "—";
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
  if (events.length === 0) {
    return (
      <EmptyState
        title="暂无可展示事件"
        description="校准事件和质押事件会在矿机详情成功采集后写入本地数据库。"
      />
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="table-base min-w-[720px]">
        <thead>
          <tr>
            <th className="th">类型</th>
            <th className="th">事件</th>
            <th className="th">区块</th>
            <th className="th">时间</th>
            <th className="th">容量</th>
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
                  {event.kind === "calibration" ? "校准" : "质押"}
                </span>
              </td>
              <td className="td text-xs text-fg">{event.event}</td>
              <td className="td mono text-xs text-muted">{event.blockNumber ?? "—"}</td>
              <td className="td text-xs text-muted">{formatDateTime(event.ts)}</td>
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
      cap: buildCapWithCalibrationOption(data.history.cap.series, range),
      online: buildPerMinerOnlineOption(data.history.online.series, range),
      balance: buildMetricOption(data.history.balance.series, range, "balance"),
      stake: buildMetricOption(data.history.stake.series, range, "stake"),
    };
  }, [data, range]);

  if (!address) {
    navigate("/", { replace: true });
    return null;
  }

  if (query.isLoading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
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
        message={query.error instanceof Error ? query.error.message : "无法加载矿机详情"}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!data || !options) return null;

  const miner = data.miner;
  const gpu = miner.gpuModels[0];
  const calEvents = asArray(data.calibrationEvents);
  const sponsors = asArray(data.sponsorPositions).map(asRecord).filter(Boolean) as Array<
    Record<string, unknown>
  >;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh(address);
      setNotice("已排队刷新该矿机");
      await queryClient.invalidateQueries({ queryKey: ["miner", address] });
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "刷新失败");
    } finally {
      setRefreshing(false);
    }
  };

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "overview", label: "概览" },
    { key: "events", label: `事件 ${data.events.length}` },
    { key: "work", label: "Work sessions" },
    { key: "raw", label: "原始 JSON" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/" className="btn btn-ghost px-2.5 py-1.5 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          返回总览
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <RangeTabs value={range} onChange={setRange} />
          <button type="button" className="btn px-3 py-1.5 text-xs" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            刷新此矿机
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge availability={miner.availability} />
            {miner.calibrationPhase ? (
              <span className="badge border-violet/30 bg-violet/10 text-violet">
                校准 {miner.calibrationPhase}
              </span>
            ) : null}
            {miner.blacklisted ? (
              <span className="badge border-bad/30 bg-bad/10 text-bad">黑名单</span>
            ) : null}
            {miner.upgradeStatus === "required" ? (
              <span className="badge border-bad/30 bg-bad/10 text-bad">需升级</span>
            ) : null}
          </div>
          <h1 className="mt-2 text-balance text-2xl font-semibold tracking-tight">{miner.label}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="mono text-xs text-muted">{miner.address}</span>
            <CopyButton text={miner.address} />
          </div>
        </div>
        <div className="text-right text-xs text-muted">
          <div>数据年龄 {formatDuration(miner.dataAgeSeconds)}</div>
          <div className="mt-1">更新于 {formatRelative(miner.lastGoodAt)}</div>
          {notice ? <div className="mt-1 text-accent">{notice}</div> : null}
        </div>
      </div>

      {miner.error ? <InlineError message={`最近采集错误：${miner.error}`} /> : null}
      {query.isError ? (
        <div className="rounded-xl border border-warn/30 bg-warn/10 px-4 py-2.5 text-xs text-warn">
          自动刷新失败，正在展示上一次成功加载的数据。
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <KpiCard
          label="校准算力"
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
          label="总质押"
          value={
            <span>
              {formatFlopCompact(miner.totalStakeFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub={`Self ${formatFlopCompact(miner.selfStakeWei)} · Sponsored ${formatFlopCompact(
            miner.sponsoredStakeWei,
          )}`}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiCard
          label="账户余额"
          value={
            <span>
              {formatFlopCompact(miner.balanceFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub="账户余额每 15 分钟采样"
          icon={<Coins className="h-4 w-4" />}
        />
        <KpiCard
          label="GPU"
          value={formatNumber(miner.gpuCount)}
          sub={gpu ? `${gpu.count}× ${gpu.name.replace(/^NVIDIA\s+/i, "")}` : "未声明"}
          icon={<HardDrive className="h-4 w-4" />}
        />
        <KpiCard
          label="累计奖励"
          value={
            <span>
              {formatFlopCompact(miner.totalRewardsFlop)}
              <span className="ml-1 text-xs font-normal text-muted">FLOP</span>
            </span>
          }
          sub={`Slashed ${formatFlopCompact(miner.totalSlashedFlop)} FLOP`}
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiCard
          label="风险"
          value={formatNumber(miner.strikes)}
          sub={
            miner.blacklisted
              ? "黑名单"
              : miner.isActive === null
                ? "注册状态未知"
                : miner.isActive
                  ? "注册有效"
                  : "未激活"
          }
          icon={<ShieldAlert className="h-4 w-4" />}
          tone={miner.blacklisted || (miner.strikes ?? 0) > 0 ? "bad" : "ok"}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Meta
          label="最后上报"
          value={formatRelative(miner.lastSeenAt)}
          sub={formatDateTime(miner.lastSeenAt)}
        />
        <Meta
          label="最后 job"
          value={formatRelative(miner.lastJobAt)}
          sub={miner.lastJobKind ? `类型 ${miner.lastJobKind}` : "未报告"}
        />
        <Meta
          label="24h 在线率"
          value={formatPercent(miner.uptime24h, 1)}
          sub={`轮询间隔 ${data.status.pollIntervalSeconds}s`}
        />
        <Meta
          label="校准到期"
          value={miner.calibrationExpiresAt ? formatDateTime(miner.calibrationExpiresAt) : "—"}
          sub={
            miner.calibrationExpiresBlock
              ? `区块 #${formatNumber(miner.calibrationExpiresBlock)}（估算）`
              : "未报告"
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          className="xl:col-span-2"
          title="算力历史"
          subtitle="蓝色实线为采集快照；紫色虚线为 calibrationReport.events 重建的校准容量"
          option={options.cap}
          height={320}
          emptyTitle="暂无算力历史"
          emptyDescription="校准事件回溯需要矿机详情接口返回 calibrationReport.events。"
        />
        <ChartCard title="在线状态" subtitle="每个时间桶取最后一条快照" option={options.online} height={250} />
        <ChartCard title="账户余额" subtitle="FLOP；余额采样间隔 15 分钟" option={options.balance} height={250} />
        <ChartCard
          className="xl:col-span-2"
          title="总质押"
          subtitle="Self + Sponsored + Delegated，FLOP"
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
              tab === item.key ? "bg-accent/15 text-accent" : "text-muted hover:bg-ink-800 hover:text-fg",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <SectionCard title="校准与租约" subtitle="来自 miner.calibration 与 calibrationReport">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[
                ["阶段", miner.calibrationPhase ?? "—"],
                ["租约状态", miner.leaseState ?? "—"],
                ["校准容量", miner.capGn === null ? "—" : `${formatCompact(miner.capGn, 2)} Gₙ/s`],
                ["H100e", formatH100e(miner.h100e)],
                ["到期区块", miner.calibrationExpiresBlock ? `#${formatNumber(miner.calibrationExpiresBlock)}` : "—"],
                ["估算到期", formatDateTime(miner.calibrationExpiresAt)],
                ["注册区块", miner.registeredBlock ? `#${formatNumber(miner.registeredBlock)}` : "—"],
                ["校验事件数", formatNumber(calEvents.length)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 border-b border-line/30 pb-2">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mono text-right text-xs text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard title="GPU 清单" subtitle="self-reported · declaredGpuInventory">
            {miner.gpuModels.length === 0 ? (
              <EmptyState title="未声明 GPU" description="矿机尚未上报 GPU 清单。" />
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
                        {item.memoryMib ? `${Math.round(item.memoryMib / 1024)} GB 显存` : "显存未报告"}
                      </div>
                    </div>
                    <div className="mono text-sm text-accent">{item.count}×</div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Work 摘要" subtitle="来自 miner.work">
            <div className="grid grid-cols-3 gap-3">
              {[
                ["Settled", data.work.settled],
                ["Committed", data.work.committed],
                ["In flight", data.work.inFlight],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-line/50 bg-ink-950/40 p-3 text-center">
                  <div className="text-[10px] uppercase tracking-[0.1em] text-muted">{label}</div>
                  <div className="mono mt-1 text-xl text-fg">{formatNumber(value as number | null)}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 text-[11px] leading-5 text-muted">
              Work sessions 的详细列表在「Work sessions」标签页。面板不展示或存储钱包私钥。
            </div>
          </SectionCard>

          <SectionCard title="账户与采集" subtitle="本地缓存元数据">
            <dl className="space-y-3 text-sm">
              {[
                ["余额", `${formatFlop(miner.balanceWei)} FLOP`],
                ["累计奖励", `${formatFlop(miner.totalRewardsWei)} FLOP`],
                ["累计 Slash", `${formatFlop(miner.totalSlashedWei)} FLOP`],
                ["最近采集错误", miner.pollFailCount > 0 ? `${miner.error ?? "未知"}（${miner.pollFailCount} 次）` : "无"],
                ["上游地址", data.status.upstreamBaseUrl],
              ].map(([label, value]) => (
                <div key={label} className="flex flex-wrap items-center justify-between gap-2 border-b border-line/30 pb-2">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="break-all text-right text-xs text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          {sponsors.length > 0 ? (
            <SectionCard title="Sponsor positions" subtitle="来自 miner.sponsorPositions" className="xl:col-span-2" bodyClassName="p-0">
              <div className="overflow-x-auto">
                <table className="table-base min-w-[720px]">
                  <thead>
                    <tr>
                      <th className="th">Sponsor</th>
                      <th className="th">金额</th>
                      <th className="th">剩余本金</th>
                      <th className="th">状态</th>
                      <th className="th">奖励策略</th>
                      <th className="th">起始区块</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sponsors.map((sponsor, index) => (
                      <tr key={String(sponsor.id ?? index)} className="hover:bg-ink-800/40">
                        <td className="td mono text-xs text-muted">{shortAddress(text(sponsor.sponsor))}</td>
                        <td className="td mono text-xs text-fg">{formatFlop(text(sponsor.amount))} FLOP</td>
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
          title="校准与质押事件"
          subtitle="本地去重存储；校准容量可用于历史回溯"
          bodyClassName="p-0"
        >
          <EventsTable events={data.events} />
        </SectionCard>
      ) : null}

      {tab === "work" ? (
        <SectionCard title="最近 Work sessions" subtitle="来自 miner.work.recentSessions，最多 20 条" bodyClassName="p-0">
          {data.work.recentSessions.length === 0 ? (
            <EmptyState title="暂无 Work session" description="矿机尚未产生或上报 work session。" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base min-w-[760px]">
                <thead>
                  <tr>
                    <th className="th">Channel</th>
                    <th className="th">Agent</th>
                    <th className="th">状态</th>
                    <th className="th">支付</th>
                    <th className="th">Escrow</th>
                    <th className="th">模型 Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {data.work.recentSessions.map((session, index) => (
                    <tr key={session.channelId ?? index} className="hover:bg-ink-800/40">
                      <td className="td mono text-xs text-fg">{shortAddress(session.channelId, 8, 6)}</td>
                      <td className="td mono text-xs text-muted">{shortAddress(session.agent, 8, 6)}</td>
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
          title="原始 JSON"
          subtitle="最近一次成功采集的矿机详情；用于排查字段变化"
          bodyClassName="p-0"
        >
          <pre className="max-h-[680px] overflow-auto bg-ink-950/60 p-5 text-[11px] leading-5 text-muted">
            {data.raw ? JSON.stringify(data.raw, null, 2) : "暂无原始数据"}
          </pre>
        </SectionCard>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/60 bg-ink-900/40 px-4 py-3 text-[11px] text-muted">
        <div className="flex items-center gap-2">
          <Cpu className="h-3.5 w-3.5 text-accent" />
          上游只读 · 每 {data.status.pollIntervalSeconds}s 轮询 · 最后成功{" "}
          {formatRelative(data.status.lastMinerSuccessAt)}
        </div>
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5" />
          上游不可见时保留最后好值，不自动删除矿机
        </div>
      </div>
    </div>
  );
}
