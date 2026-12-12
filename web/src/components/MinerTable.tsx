import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
  Pencil,
  Power,
  PowerOff,
  Search,
  Trash2,
} from "lucide-react";
import type { MinerRow } from "@shared/types";
import {
  formatCompact,
  formatFlopCompact,
  formatH100e,
  formatPercent,
  shortAddress,
} from "@shared/format";
import { formatDurationI18n, formatRelativeI18n, useI18n } from "../i18n";
import { cn, EmptyState, ProgressBar, StatusBadge } from "./ui";

type SortKey = "status" | "label" | "cap" | "stake" | "uptime" | "lastJob";
type SortDir = "asc" | "desc";
type Filter = "all" | "online" | "offline" | "unknown";

const statusRank: Record<MinerRow["availability"], number> = {
  online: 0,
  unknown: 1,
  offline: 2,
};

function compareRows(a: MinerRow, b: MinerRow, key: SortKey, dir: SortDir): number {
  let result = 0;
  switch (key) {
    case "status":
      result = statusRank[a.availability] - statusRank[b.availability];
      if (result === 0) result = (b.capGn ?? -1) - (a.capGn ?? -1);
      break;
    case "label":
      result = a.label.localeCompare(b.label, "zh-CN");
      break;
    case "cap":
      result = (a.capGn ?? -1) - (b.capGn ?? -1);
      break;
    case "stake":
      result = (a.totalStakeFlop ?? -1) - (b.totalStakeFlop ?? -1);
      break;
    case "uptime":
      result = (a.uptime24h ?? -1) - (b.uptime24h ?? -1);
      break;
    case "lastJob":
      result = (a.lastJobAt ?? -1) - (b.lastJobAt ?? -1);
      break;
    default:
      result = 0;
  }
  return dir === "asc" ? result : -result;
}

function SortHeader({
  label,
  active,
  dir,
  onClick,
  className,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  className?: string;
}) {
  return (
    <th className={cn("th", className)}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "inline-flex items-center gap-1 uppercase tracking-[0.12em] transition hover:text-fg",
          active ? "text-accent" : "text-muted",
        )}
      >
        {label}
        {active ? (
          dir === "asc" ? (
            <ChevronUp className="h-3 w-3" />
          ) : (
            <ChevronDown className="h-3 w-3" />
          )
        ) : (
          <ArrowDownUp className="h-3 w-3 opacity-40" />
        )}
      </button>
    </th>
  );
}

export interface MinerTableManagement {
  onEdit: (miner: MinerRow) => void;
  onToggle: (miner: MinerRow) => void;
  onRemove: (miner: MinerRow) => void;
  busyAddress?: string | null;
}

export function MinerTable({
  miners,
  manage,
}: {
  miners: MinerRow[];
  manage?: MinerTableManagement;
}) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("status");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return miners
      .filter((miner) => filter === "all" || miner.availability === filter)
      .filter((miner) => {
        if (!needle) return true;
        return (
          miner.label.toLowerCase().includes(needle) ||
          miner.address.toLowerCase().includes(needle) ||
          miner.gpuModels.some((gpu) => gpu.name.toLowerCase().includes(needle))
        );
      })
      .sort((a, b) => compareRows(a, b, sortKey, sortDir));
  }, [miners, filter, query, sortKey, sortDir]);

  const updateSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "label" ? "asc" : "desc");
    }
  };

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              className="input h-9 w-56 py-1.5 pl-8 text-xs"
              placeholder={t("table.search")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="flex rounded-lg border border-line bg-ink-950/60 p-0.5">
            {(
              [
                ["all", t("common.all")],
                ["online", t("status.online")],
                ["offline", t("status.offline")],
                ["unknown", t("status.unknown")],
              ] as Array<[Filter, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-xs transition",
                  filter === value ? "bg-accent/15 text-accent" : "text-muted hover:text-fg",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="text-xs text-muted">
          {t("table.showing", { shown: filtered.length, total: miners.length })}
        </div>
      </div>

      {miners.length === 0 ? (
        <EmptyState
          title={t("table.noMiners")}
          description={t("table.noMinersDesc")}
        />
      ) : filtered.length === 0 ? (
        <EmptyState title={t("table.noMatches")} description={t("table.noMatchesDesc")} />
      ) : (
        <>
        <div className="hidden overflow-x-auto md:block">
          <table className="table-base min-w-[920px]">
            <thead>
              <tr>
                <SortHeader label={t("table.miner")} active={sortKey === "label"} dir={sortDir} onClick={() => updateSort("label")} />
                <SortHeader label={t("table.status")} active={sortKey === "status"} dir={sortDir} onClick={() => updateSort("status")} />
                <SortHeader label={t("table.capacity")} active={sortKey === "cap"} dir={sortDir} onClick={() => updateSort("cap")} />
                <SortHeader label={t("table.stake")} active={sortKey === "stake"} dir={sortDir} onClick={() => updateSort("stake")} className="hidden lg:table-cell" />
                <th className="th hidden lg:table-cell">{t("table.balance")}</th>
                <SortHeader label={t("table.lastJob")} active={sortKey === "lastJob"} dir={sortDir} onClick={() => updateSort("lastJob")} />
                <SortHeader label={t("table.uptime")} active={sortKey === "uptime"} dir={sortDir} onClick={() => updateSort("uptime")} className="hidden md:table-cell" />
                <th className="th hidden 2xl:table-cell">{t("table.version")}</th>
                <th className="th hidden 2xl:table-cell">{t("table.data")}</th>
                {manage ? <th className="th">{t("common.actions")}</th> : null}
              </tr>
            </thead>
            <tbody>
              {filtered.map((miner) => {
                const stale = (miner.dataAgeSeconds ?? 0) > 15 * 60;
                return (
                  <tr
                    key={miner.address}
                    className={cn(
                      "cursor-pointer transition hover:bg-ink-800/60",
                      !miner.enabled && "opacity-60",
                    )}
                    onClick={() => navigate(`/miners/${miner.address}`)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") navigate(`/miners/${miner.address}`);
                    }}
                    tabIndex={0}
                    role="link"
                    aria-label={t("table.viewAria", { label: miner.label })}
                  >
                    <td className="td">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "h-2 w-2 shrink-0 rounded-full",
                            miner.availability === "online"
                              ? "bg-ok"
                              : miner.availability === "offline"
                                ? "bg-bad"
                                : "bg-muted",
                          )}
                        />
                        <div className="min-w-0">
                          <div className="flex max-w-[240px] items-center gap-1.5">
                            <span className="truncate font-medium text-fg">{miner.label}</span>
                            {!miner.enabled ? (
                              <span className="badge shrink-0 border-line bg-ink-800 text-muted">
                                {t("miners.disabledBadge")}
                              </span>
                            ) : null}
                          </div>
                          <div className="mono mt-0.5 text-[11px] text-muted">{shortAddress(miner.address, 6, 6)}</div>
                          {miner.gpuModels.length > 0 ? (
                            <div className="mt-0.5 max-w-[240px] truncate text-[11px] text-muted/80">
                              {miner.gpuCount ?? 0}× {miner.gpuModels[0]!.name.replace(/^NVIDIA\s+/i, "")}
                              {miner.gpuModels.length > 1 ? ` +${miner.gpuModels.length - 1}` : ""}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="td">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge availability={miner.availability} />
                        {miner.error ? (
                          <span title={miner.error}>
                            <AlertTriangle className="h-3.5 w-3.5 text-warn" />
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="td">
                      <div className="mono text-fg">
                        {formatCompact(miner.capGn, 2)} <span className="text-[11px] text-muted">Gₙ/s</span>
                      </div>
                      <div className="text-[11px] text-muted">{formatH100e(miner.h100e)} H100e</div>
                    </td>
                    <td className="td mono hidden lg:table-cell">
                      {formatFlopCompact(miner.totalStakeFlop)} <span className="text-[11px] text-muted">FLOP</span>
                    </td>
                    <td className="td mono hidden lg:table-cell">
                      {formatFlopCompact(miner.balanceFlop)} <span className="text-[11px] text-muted">FLOP</span>
                    </td>
                    <td className="td">
                      <div className="text-xs text-fg">
                        {formatRelativeI18n(miner.lastJobAt, lang)}
                      </div>
                      <div className={cn("text-[11px]", stale ? "text-warn" : "text-muted")}>
                        {miner.lastJobKind ?? "—"}
                        {miner.lastGoodAt
                          ? ` · ${t("table.dataAge", {
                              age: formatDurationI18n(miner.dataAgeSeconds, lang),
                              ago: t("common.ago"),
                            })}`
                          : ""}
                      </div>
                    </td>
                    <td className="td hidden md:table-cell">
                      <div className="flex w-28 items-center gap-2">
                        <span className="mono w-10 text-xs text-fg">{formatPercent(miner.uptime24h, 0)}</span>
                        <ProgressBar
                          value={miner.uptime24h}
                          tone={miner.uptime24h === null ? "warn" : miner.uptime24h > 0.95 ? "ok" : "warn"}
                        />
                      </div>
                    </td>
                    <td className="td hidden 2xl:table-cell">
                      <div className="mono text-xs">{miner.version ?? "—"}</div>
                      {miner.upgradeStatus === "required" ? (
                        <div className="text-[11px] text-bad">{t("table.upgradeRequired")}</div>
                      ) : miner.upgradeStatus === "outdated" ? (
                        <div className="text-[11px] text-warn">{t("table.upgradeAvailable")}</div>
                      ) : null}
                    </td>
                    <td className="td hidden 2xl:table-cell">
                      <div className={cn("text-xs", stale ? "text-warn" : "text-muted")}>
                        {miner.lastGoodAt
                          ? `${formatDurationI18n(miner.dataAgeSeconds, lang)} ${t("common.ago")}`
                          : t("table.waiting")}
                      </div>
                      {miner.pollFailCount > 0 ? (
                        <div className="text-[11px] text-bad">
                          {t("table.failedCount", { count: miner.pollFailCount })}
                        </div>
                      ) : null}
                    </td>
                    {manage ? (
                      <td className="td">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className="btn btn-ghost px-1.5 py-1 text-xs"
                            title={t("miners.editLabel")}
                            aria-label={t("miners.editLabel")}
                            disabled={manage.busyAddress === miner.address}
                            onClick={(event) => {
                              event.stopPropagation();
                              manage.onEdit(miner);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost px-1.5 py-1 text-xs"
                            title={miner.enabled ? t("miners.disable") : t("miners.enable")}
                            aria-label={miner.enabled ? t("miners.disable") : t("miners.enable")}
                            disabled={manage.busyAddress === miner.address}
                            onClick={(event) => {
                              event.stopPropagation();
                              manage.onToggle(miner);
                            }}
                          >
                            {miner.enabled ? (
                              <PowerOff className="h-3.5 w-3.5" />
                            ) : (
                              <Power className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost px-1.5 py-1 text-xs text-bad hover:text-bad"
                            title={t("miners.remove")}
                            aria-label={t("miners.remove")}
                            disabled={manage.busyAddress === miner.address}
                            onClick={(event) => {
                              event.stopPropagation();
                              manage.onRemove(miner);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-line/40 md:hidden">
          {filtered.map((miner) => {
            const stale = (miner.dataAgeSeconds ?? 0) > 15 * 60;
            return (
              <div
                key={miner.address}
                role="link"
                tabIndex={0}
                className={cn(
                  "block w-full cursor-pointer px-4 py-3.5 text-left transition hover:bg-ink-800/60",
                  !miner.enabled && "opacity-60",
                )}
                onClick={() => navigate(`/miners/${miner.address}`)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") navigate(`/miners/${miner.address}`);
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-fg">{miner.label}</span>
                      {!miner.enabled ? (
                        <span className="badge shrink-0 border-line bg-ink-800 text-muted">
                          {t("miners.disabledBadge")}
                        </span>
                      ) : null}
                    </div>
                    <div className="mono mt-0.5 truncate text-[11px] text-muted">
                      {shortAddress(miner.address, 6, 6)}
                    </div>
                  </div>
                  <StatusBadge availability={miner.availability} />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <div className="text-muted">{t("table.capacity")}</div>
                    <div className="mono mt-0.5 text-fg">
                      {formatCompact(miner.capGn, 2)} Gₙ/s
                    </div>
                  </div>
                  <div>
                    <div className="text-muted">{t("table.stake")}</div>
                    <div className="mono mt-0.5 text-fg">
                      {formatFlopCompact(miner.totalStakeFlop)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted">{t("table.balance")}</div>
                    <div className="mono mt-0.5 text-fg">
                      {formatFlopCompact(miner.balanceFlop)}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 text-[11px]">
                  <span className={cn(stale ? "text-warn" : "text-muted")}>
                    {formatRelativeI18n(miner.lastJobAt, lang)}
                    {miner.lastGoodAt
                      ? ` · ${formatDurationI18n(miner.dataAgeSeconds, lang)} ${t("common.ago")}`
                      : ""}
                  </span>
                  <span className="flex w-24 items-center gap-2">
                    <span className="mono text-fg">{formatPercent(miner.uptime24h, 0)}</span>
                    <ProgressBar
                      value={miner.uptime24h}
                      tone={
                        miner.uptime24h === null
                          ? "warn"
                          : miner.uptime24h > 0.95
                            ? "ok"
                            : "warn"
                      }
                    />
                  </span>
                </div>
                {manage ? (
                  <div className="mt-3 flex items-center justify-end gap-1 border-t border-line/30 pt-2">
                    <button
                      type="button"
                      className="btn btn-ghost px-2 py-1 text-xs"
                      aria-label={t("miners.editLabel")}
                      disabled={manage.busyAddress === miner.address}
                      onClick={(event) => {
                        event.stopPropagation();
                        manage.onEdit(miner);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost px-2 py-1 text-xs"
                      aria-label={miner.enabled ? t("miners.disable") : t("miners.enable")}
                      disabled={manage.busyAddress === miner.address}
                      onClick={(event) => {
                        event.stopPropagation();
                        manage.onToggle(miner);
                      }}
                    >
                      {miner.enabled ? <PowerOff className="h-3.5 w-3.5" /> : <Power className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost px-2 py-1 text-xs text-bad hover:text-bad"
                      aria-label={t("miners.remove")}
                      disabled={manage.busyAddress === miner.address}
                      onClick={(event) => {
                        event.stopPropagation();
                        manage.onRemove(miner);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        </>
      )}
    </div>
  );
}
