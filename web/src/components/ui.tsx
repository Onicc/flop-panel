import type { ReactNode } from "react";
import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Wifi,
  WifiOff,
  CircleHelp,
} from "lucide-react";
import type { Alert, Availability, RangeKey } from "@shared/types";
import { alertText, useI18n } from "../i18n";

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
      <Loader2 className="h-4 w-4 animate-spin" />
      {label ?? t("common.loading")}
    </div>
  );
}

export function StatusBadge({ availability }: { availability: Availability }) {
  const { t } = useI18n();
  if (availability === "online") {
    return (
      <span className="badge border-ok/30 bg-ok/10 text-ok">
        <Wifi className="h-3.5 w-3.5" />
        {t("status.online")}
      </span>
    );
  }
  if (availability === "offline") {
    return (
      <span className="badge border-bad/30 bg-bad/10 text-bad">
        <WifiOff className="h-3.5 w-3.5" />
        {t("status.offline")}
      </span>
    );
  }
  return (
    <span className="badge border-line bg-ink-800 text-muted">
      <CircleHelp className="h-3.5 w-3.5" />
      {t("status.unknown")}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: "default" | "accent" | "ok" | "warn" | "bad";
}) {
  const toneClass =
    tone === "accent"
      ? "text-accent"
      : tone === "ok"
        ? "text-ok"
        : tone === "warn"
          ? "text-warn"
          : tone === "bad"
            ? "text-bad"
            : "text-muted";
  return (
    <div className="card card-hover relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="text-xs font-medium uppercase tracking-[0.12em] text-muted">{label}</div>
        {icon ? <div className={cn("rounded-lg border border-line/70 bg-ink-800/70 p-2", toneClass)}>{icon}</div> : null}
      </div>
      <div className="mt-4 kpi-value">{value}</div>
      {sub ? <div className="mt-2 text-xs leading-5 text-muted">{sub}</div> : null}
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const textLabel = label ?? t("common.copy");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      type="button"
      className="btn btn-ghost px-2 py-1 text-xs"
      onClick={copy}
      title={t("ui.copyAddress", { label: textLabel })}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? t("common.copied") : textLabel}
    </button>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="rounded-2xl border border-line/70 bg-ink-800/60 p-3 text-muted">
        {icon ?? <CircleHelp className="h-6 w-6" />}
      </div>
      <div className="text-sm font-medium text-fg">{title}</div>
      {description ? <div className="max-w-md text-xs leading-5 text-muted">{description}</div> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="card border-bad/30 bg-bad/5 p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-bad" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-fg">{t("ui.loadError")}</div>
          <div className="mt-1 break-words text-xs leading-5 text-muted">{message}</div>
          {onRetry ? (
            <button type="button" className="btn mt-3" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" />
              {t("ui.retry")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("card overflow-hidden", className)}>
      {title || actions ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 px-5 py-4">
          <div>
            {title ? <h2 className="section-title">{title}</h2> : null}
            {subtitle ? <p className="mt-1 text-xs text-muted">{subtitle}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function RangeTabs({
  value,
  onChange,
  options = ["1h", "24h", "7d", "30d", "all"],
}: {
  value: RangeKey;
  onChange: (range: RangeKey) => void;
  options?: RangeKey[];
}) {
  const { t } = useI18n();
  const labels: Record<RangeKey, string> = {
    "1h": t("range.1h"),
    "24h": t("range.24h"),
    "7d": t("range.7d"),
    "30d": t("range.30d"),
    all: t("range.all"),
  };
  return (
    <div className="inline-flex rounded-lg border border-line bg-ink-950/60 p-1">
      {options.map((range) => (
        <button
          key={range}
          type="button"
          onClick={() => onChange(range)}
          className={cn(
            "rounded-md px-2.5 py-1.5 text-xs font-medium transition",
            value === range ? "bg-accent/15 text-accent" : "text-muted hover:text-fg",
          )}
        >
          {labels[range]}
        </button>
      ))}
    </div>
  );
}

export function AlertStrip({ alerts }: { alerts: Alert[] }) {
  const { t, lang } = useI18n();
  const [expanded, setExpanded] = useState(false);
  if (alerts.length === 0) return null;
  const visible = expanded ? alerts : alerts.slice(0, 3);
  return (
    <div className="space-y-2">
      {visible.map((alert) => {
        const tone =
          alert.level === "critical"
            ? "border-bad/30 bg-bad/10 text-bad"
            : alert.level === "warning"
              ? "border-warn/30 bg-warn/10 text-warn"
              : "border-accent/25 bg-accent/10 text-accent";
        return (
          <div
            key={`${alert.code}-${alert.message}`}
            className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs", tone)}
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="font-medium">{alertText(alert, t, lang)}</span>
            </div>
          </div>
        );
      })}
      {alerts.length > 3 ? (
        <button
          type="button"
          className="text-xs text-muted underline-offset-4 hover:text-fg hover:underline"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t("ui.collapse") : t("ui.expandAll", { count: alerts.length })}
        </button>
      ) : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-fg">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-ink-800/80", className)} />;
}

export function ProgressBar({ value, tone = "accent" }: { value: number | null; tone?: "accent" | "ok" | "warn" | "bad" }) {
  const percent = value === null ? 0 : Math.max(0, Math.min(1, value)) * 100;
  const color =
    tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-warn" : tone === "bad" ? "bg-bad" : "bg-accent";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-700/70">
      <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${percent}%` }} />
    </div>
  );
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-xs text-bad">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="break-words">{message}</span>
    </div>
  );
}
