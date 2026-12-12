import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Check,
  Database,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Server,
  Trash2,
  X,
} from "lucide-react";
import type { MinerRow } from "@shared/types";
import {
  formatCompact,
  formatDateTime,
  formatFlopCompact,
  formatRelative,
  shortAddress,
} from "@shared/format";
import {
  ApiError,
  addMiner,
  getMiners,
  getStatus,
  refresh,
  removeMiner,
  updateMiner,
} from "../api/client";
import {
  EmptyState,
  InlineError,
  PageHeader,
  SectionCard,
  Skeleton,
  StatusBadge,
  cn,
} from "../components/ui";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const minersQuery = useQuery({
    queryKey: ["miners", "all"],
    queryFn: () => getMiners(true),
  });
  const statusQuery = useQuery({
    queryKey: ["status"],
    queryFn: getStatus,
    refetchInterval: 30_000,
  });

  const [address, setAddress] = useState("");
  const [label, setLabel] = useState("");
  const [addPending, setAddPending] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [editingAddress, setEditingAddress] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");
  const [busyAddress, setBusyAddress] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshPending, setRefreshPending] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["miners"] }),
      queryClient.invalidateQueries({ queryKey: ["overview"] }),
      queryClient.invalidateQueries({ queryKey: ["status"] }),
    ]);
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!address.trim() || addPending) return;
    setAddPending(true);
    setAddError(null);
    try {
      await addMiner(address.trim(), label.trim());
      setAddress("");
      setLabel("");
      setNotice("矿机已添加，采集器会在限速范围内开始首次采集");
      await invalidateAll();
    } catch (error) {
      setAddError(error instanceof ApiError ? error.message : "添加失败");
    } finally {
      setAddPending(false);
    }
  };

  const handleToggle = async (miner: MinerRow) => {
    setBusyAddress(miner.address);
    try {
      await updateMiner(miner.address, { enabled: !miner.enabled });
      setNotice(miner.enabled ? "矿机已停用，历史保留" : "矿机已启用");
      await invalidateAll();
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "操作失败");
    } finally {
      setBusyAddress(null);
    }
  };

  const handleRemove = async (miner: MinerRow) => {
    if (!window.confirm(`移除「${miner.label}」？矿机将被停用，历史数据保留。`)) return;
    setBusyAddress(miner.address);
    try {
      await removeMiner(miner.address);
      setNotice("矿机已移除（历史保留）");
      await invalidateAll();
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "移除失败");
    } finally {
      setBusyAddress(null);
    }
  };

  const startEdit = (miner: MinerRow) => {
    setEditingAddress(miner.address);
    setEditingLabel(miner.label);
  };

  const saveEdit = async () => {
    if (!editingAddress) return;
    setBusyAddress(editingAddress);
    try {
      await updateMiner(editingAddress, { label: editingLabel.trim() });
      setEditingAddress(null);
      setNotice("备注已更新");
      await invalidateAll();
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "保存失败");
    } finally {
      setBusyAddress(null);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshPending(true);
    try {
      await refresh();
      setNotice("已排队刷新全部矿机");
      await invalidateAll();
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "刷新失败");
    } finally {
      setRefreshPending(false);
    }
  };

  const miners = minersQuery.data?.miners ?? [];
  const status = statusQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="矿机管理"
        description="添加/停用/移除矿机，查看采集器与上游健康度。移除只会停用，历史数据不会被删除。"
        actions={
          <>
            {notice ? <span className="text-xs text-accent">{notice}</span> : null}
            <button
              type="button"
              className="btn px-3 py-1.5 text-xs"
              onClick={handleRefreshAll}
              disabled={refreshPending}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshPending && "animate-spin")} />
              刷新全部
            </button>
          </>
        }
      />

      <SectionCard
        title="添加矿机"
        subtitle="仅接受 Testnet SS58 地址（前缀 42）。添加后自动排队一次采集。"
      >
        <form className="grid gap-3 lg:grid-cols-[1.4fr_0.8fr_auto]" onSubmit={handleAdd}>
          <div>
            <label className="label" htmlFor="miner-address">
              SS58 地址
            </label>
            <input
              id="miner-address"
              className="input mono"
              placeholder="5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              disabled={addPending}
              spellCheck={false}
            />
          </div>
          <div>
            <label className="label" htmlFor="miner-label">
              备注名（可选）
            </label>
            <input
              id="miner-label"
              className="input"
              placeholder="例如：机房 A / RTX 6000"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              disabled={addPending}
              maxLength={40}
            />
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-primary h-[42px] w-full lg:w-auto" disabled={addPending || !address.trim()}>
              <Plus className="h-4 w-4" />
              {addPending ? "添加中…" : "添加矿机"}
            </button>
          </div>
        </form>
        <div className="mt-3">
          <InlineError message={addError} />
        </div>
      </SectionCard>

      <SectionCard
        title={`已配置矿机 · ${miners.filter((miner) => miner.enabled).length} 台启用`}
        subtitle="停用后不再轮询；重新启用不会丢失历史"
        actions={
          <span className="text-xs text-muted">
            共 {miners.length} 台 · 停用 {miners.filter((miner) => !miner.enabled).length} 台
          </span>
        }
        bodyClassName="p-0"
      >
        {minersQuery.isLoading ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : miners.length === 0 ? (
          <EmptyState
            title="还没有矿机"
            description="在上方添加第一个 SS58 地址。测试网地址可以随意获取，用于多矿机管理验证。"
          />
        ) : (
          <div className="divide-y divide-line/40">
            {miners.map((miner) => (
              <div
                key={miner.address}
                className={cn(
                  "flex flex-wrap items-center gap-3 px-5 py-4 transition hover:bg-ink-800/30",
                  !miner.enabled && "opacity-55",
                )}
              >
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        miner.availability === "online"
                          ? "bg-ok"
                          : miner.availability === "offline"
                            ? "bg-bad"
                            : "bg-muted",
                      )}
                    />
                    {editingAddress === miner.address ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          className="input h-8 w-52 py-1 text-xs"
                          value={editingLabel}
                          onChange={(event) => setEditingLabel(event.target.value)}
                          maxLength={40}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="btn px-2 py-1 text-xs"
                          onClick={saveEdit}
                          disabled={busyAddress === miner.address || !editingLabel.trim()}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost px-2 py-1 text-xs"
                          onClick={() => setEditingAddress(null)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-medium text-fg">{miner.label}</span>
                        {!miner.enabled ? (
                          <span className="badge border-line bg-ink-800 text-muted">已停用</span>
                        ) : null}
                      </>
                    )}
                  </div>
                  <div className="mono mt-1 text-[11px] text-muted">{miner.address}</div>
                </div>

                <div className="hidden w-28 sm:block">
                  <StatusBadge availability={miner.availability} />
                </div>
                <div className="hidden w-32 lg:block">
                  <div className="mono text-xs text-fg">{formatCompact(miner.capGn, 2)} Gₙ/s</div>
                  <div className="text-[11px] text-muted">
                    {miner.gpuCount ?? 0} GPU · {formatFlopCompact(miner.totalStakeFlop)} FLOP
                  </div>
                </div>
                <div className="hidden w-32 xl:block">
                  <div className="text-xs text-fg">{formatRelative(miner.lastGoodAt)}</div>
                  <div className="text-[11px] text-muted">
                    {miner.error ? "有采集错误" : "采集正常"}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-ghost px-2 py-1.5 text-xs"
                    onClick={() => startEdit(miner)}
                    title="编辑备注"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost px-2 py-1.5 text-xs"
                    onClick={() => handleToggle(miner)}
                    disabled={busyAddress === miner.address}
                    title={miner.enabled ? "停用" : "启用"}
                  >
                    {miner.enabled ? <PowerOff className="h-3.5 w-3.5" /> : <Power className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost px-2 py-1.5 text-xs text-bad hover:text-bad"
                    onClick={() => handleRemove(miner)}
                    disabled={busyAddress === miner.address}
                    title="移除（保留历史）"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard
          title="采集器与上游"
          subtitle="上游抖动时自动退避；403/429/503 会打开熔断"
          actions={
            <button type="button" className="btn px-2.5 py-1 text-xs" onClick={() => void statusQuery.refetch()}>
              <Activity className="h-3.5 w-3.5" />
              刷新状态
            </button>
          }
        >
          {statusQuery.isLoading ? (
            <Skeleton className="h-40" />
          ) : statusQuery.isError ? (
            <InlineError message={statusQuery.error instanceof Error ? statusQuery.error.message : "状态加载失败"} />
          ) : status ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  ["采集器", status.status.running ? "运行中" : "已停止"],
                  ["轮询间隔", `${status.status.pollIntervalSeconds}s`],
                  ["最近矿机成功", formatRelative(status.status.lastMinerSuccessAt)],
                  ["最近网络成功", formatRelative(status.status.lastNetworkSuccessAt)],
                  ["最近 1 小时请求", `${status.status.requestsLastHour}`],
                  ["队列 / 熔断", status.status.circuitOpenUntil ? `熔断至 ${formatDateTime(status.status.circuitOpenUntil)}` : `${status.status.queueLength} / 无`],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-line/50 bg-ink-950/40 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.1em] text-muted">{label}</div>
                    <div className="mt-1 text-xs text-fg">{value}</div>
                  </div>
                ))}
              </div>
              {status.status.lastError ? (
                <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span className="break-words">{status.status.lastError}</span>
                </div>
              ) : (
                <div className="rounded-lg border border-ok/25 bg-ok/10 px-3 py-2 text-xs text-ok">
                  最近没有采集错误
                </div>
              )}
              <div className="text-[11px] leading-5 text-muted">
                上游：<span className="mono">{status.status.upstreamBaseUrl}</span>
                <br />
                数据库：{formatBytes(status.dbSizeBytes)} · {status.counts.miners} 矿机 ·{" "}
                {status.counts.snapshots.toLocaleString("en-US")} 快照 · {status.counts.events} 事件
              </div>
            </div>
          ) : null}
        </SectionCard>

        <SectionCard
          title="最近上游请求"
          subtitle="只记录元数据，不记录 Cookie 或密钥"
          bodyClassName="p-0"
        >
          {status?.status.recentRequests.length ? (
            <div className="max-h-[420px] overflow-auto">
              <table className="table-base min-w-[560px]">
                <thead>
                  <tr>
                    <th className="th">时间</th>
                    <th className="th">接口</th>
                    <th className="th">结果</th>
                    <th className="th">缓存</th>
                    <th className="th">耗时</th>
                  </tr>
                </thead>
                <tbody>
                  {status.status.recentRequests.map((request) => (
                    <tr key={`${request.ts}-${request.endpoint}-${request.status}`} className="hover:bg-ink-800/40">
                      <td className="td text-[11px] text-muted">
                        {new Date(request.ts).toLocaleTimeString("zh-CN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td className="td mono max-w-[220px] truncate text-[11px] text-fg">{request.endpoint}</td>
                      <td className="td">
                        <span
                          className={cn(
                            "badge",
                            request.ok
                              ? "border-ok/30 bg-ok/10 text-ok"
                              : "border-bad/30 bg-bad/10 text-bad",
                          )}
                        >
                          {request.ok ? request.status ?? "OK" : request.status ?? "ERR"}
                        </span>
                      </td>
                      <td className="td text-[11px] text-muted">{request.cacheStatus ?? "—"}</td>
                      <td className="td mono text-[11px] text-muted">{request.latencyMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="暂无上游请求记录" description="采集器启动后会自动记录每次请求的元数据。" />
          )}
        </SectionCard>
      </div>

      <SectionCard title="数据源与使用边界" subtitle="请保持低频、合规使用">
        <div className="grid gap-4 text-xs leading-6 text-muted md:grid-cols-3">
          <div className="rounded-xl border border-line/50 bg-ink-950/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-xs font-medium text-fg">
              <Server className="h-3.5 w-3.5 text-accent" />
              官方公共 API
            </div>
            testnet.flopscan.io 的 calibration-only JSON 接口。面板不抓 HTML、不跑无头浏览器，也不绕过 Cloudflare。
          </div>
          <div className="rounded-xl border border-line/50 bg-ink-950/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-xs font-medium text-fg">
              <Database className="h-3.5 w-3.5 text-accent" />
              本地 SQLite
            </div>
            状态、算力、质押、余额历史从首次采集开始积累。30 天后 5 分钟快照会滚动为小时级，保留 2 年。
          </div>
          <div className="rounded-xl border border-line/50 bg-ink-950/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-xs font-medium text-fg">
              <AlertTriangle className="h-3.5 w-3.5 text-warn" />
              不是官方产品
            </div>
            本面板与 FLOP 官方无关。上游字段可能变化；如运营方要求停止访问，请立即停用采集器。
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
