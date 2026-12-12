import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Database,
  RefreshCw,
  Server,
} from "lucide-react";
import { getStatus } from "../api/client";
import {
  apiErrorMessage,
  formatDateTimeI18n,
  formatRelativeI18n,
  useI18n,
} from "../i18n";
import {
  EmptyState,
  InlineError,
  PageHeader,
  SectionCard,
  Skeleton,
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

export function SystemPage() {
  const { t, lang } = useI18n();
  const statusQuery = useQuery({
    queryKey: ["status"],
    queryFn: getStatus,
    refetchInterval: 30_000,
  });
  const status = statusQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("system.title")}
        description={t("system.description")}
        actions={
          <button
            type="button"
            className="btn px-3 py-1.5 text-xs"
            onClick={() => void statusQuery.refetch()}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", statusQuery.isFetching && "animate-spin")} />
            {t("system.refreshStatus")}
          </button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard
          title={t("system.collectorTitle")}
          subtitle={t("system.collectorSubtitle")}
        >
          {statusQuery.isLoading ? (
            <Skeleton className="h-40" />
          ) : statusQuery.isError ? (
            <InlineError
              message={apiErrorMessage(statusQuery.error, t, lang) || t("system.statusLoadFailed")}
            />
          ) : status ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  [t("system.collector"), status.status.running ? t("system.running") : t("system.stopped")],
                  [t("system.pollInterval"), `${status.status.pollIntervalSeconds}s`],
                  [t("system.lastMinerSuccess"), formatRelativeI18n(status.status.lastMinerSuccessAt, lang)],
                  [t("system.lastNetworkSuccess"), formatRelativeI18n(status.status.lastNetworkSuccessAt, lang)],
                  [t("system.requestsLastHour"), `${status.status.requestsLastHour}`],
                  [
                    t("system.queueCircuit"),
                    status.status.circuitOpenUntil
                      ? t("system.circuitUntil", {
                          time: formatDateTimeI18n(status.status.circuitOpenUntil, lang),
                        })
                      : `${status.status.queueLength} / ${t("system.noCircuit")}`,
                  ],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-line/50 bg-ink-950/40 px-3 py-2"
                  >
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
                  {t("system.noRecentError")}
                </div>
              )}
              <div className="text-[11px] leading-5 text-muted">
                {t("system.upstream")}:{" "}
                <span className="mono">{status.status.upstreamBaseUrl}</span>
                <br />
                {t("system.database")}: {formatBytes(status.dbSizeBytes)} ·{" "}
                {t("system.counts", {
                  miners: status.counts.miners,
                  snapshots: status.counts.snapshots.toLocaleString("en-US"),
                  events: status.counts.events,
                })}
              </div>
            </div>
          ) : null}
        </SectionCard>

        <SectionCard
          title={t("system.requestsTitle")}
          subtitle={t("system.requestsSubtitle")}
          bodyClassName="p-0"
        >
          {status?.status.recentRequests.length ? (
            <div className="max-h-[420px] overflow-auto">
              <table className="table-base min-w-[560px]">
                <thead>
                  <tr>
                    <th className="th">{t("system.table.time")}</th>
                    <th className="th">{t("system.table.endpoint")}</th>
                    <th className="th">{t("system.table.result")}</th>
                    <th className="th">{t("system.table.cache")}</th>
                    <th className="th">{t("system.table.latency")}</th>
                  </tr>
                </thead>
                <tbody>
                  {status.status.recentRequests.map((request) => (
                    <tr
                      key={`${request.ts}-${request.endpoint}-${request.status}`}
                      className="hover:bg-ink-800/40"
                    >
                      <td className="td text-[11px] text-muted">
                        {new Date(request.ts).toLocaleTimeString(
                          lang === "zh" ? "zh-CN" : "en-US",
                          { hour: "2-digit", minute: "2-digit", second: "2-digit" },
                        )}
                      </td>
                      <td className="td mono max-w-[220px] truncate text-[11px] text-fg">
                        {request.endpoint}
                      </td>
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
                      <td className="td text-[11px] text-muted">
                        {request.cacheStatus ?? "—"}
                      </td>
                      <td className="td mono text-[11px] text-muted">{request.latencyMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title={t("system.requestsEmpty")}
              description={t("system.requestsEmptyDesc")}
            />
          )}
        </SectionCard>
      </div>

      <SectionCard title={t("system.dataTitle")} subtitle={t("system.dataSubtitle")}>
        <div className="grid gap-4 text-xs leading-6 text-muted md:grid-cols-3">
          <div className="rounded-xl border border-line/50 bg-ink-950/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-xs font-medium text-fg">
              <Server className="h-3.5 w-3.5 text-accent" />
              {t("system.publicApiTitle")}
            </div>
            {t("system.publicApiText")}
          </div>
          <div className="rounded-xl border border-line/50 bg-ink-950/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-xs font-medium text-fg">
              <Database className="h-3.5 w-3.5 text-accent" />
              {t("system.sqliteTitle")}
            </div>
            {t("system.sqliteText")}
          </div>
          <div className="rounded-xl border border-line/50 bg-ink-950/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-xs font-medium text-fg">
              <Activity className="h-3.5 w-3.5 text-warn" />
              {t("system.unofficialTitle")}
            </div>
            {t("system.unofficialText")}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
