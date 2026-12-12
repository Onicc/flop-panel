import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Cpu,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Server,
  Settings,
} from "lucide-react";
import { getStatus, logout, refresh } from "../api/client";
import { useNow } from "../hooks/useSession";
import {
  LanguageToggle,
  apiErrorMessage,
  formatRelativeI18n,
  useI18n,
} from "../i18n";
import { cn } from "./ui";

export function Layout() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const now = useNow(30_000);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const statusQuery = useQuery({
    queryKey: ["status"],
    queryFn: getStatus,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const status = statusQuery.data?.status;

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
      setNotice(t("layout.refreshQueued"));
      await queryClient.invalidateQueries();
    } catch (error) {
      setNotice(apiErrorMessage(error, t, lang) || t("layout.refreshFailed"));
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      queryClient.clear();
      navigate("/login", { replace: true });
    }
  };

  const navItems = [
    { to: "/", label: t("nav.overview"), icon: LayoutDashboard, end: true },
    { to: "/miners", label: t("nav.miners"), icon: Cpu, end: false },
    { to: "/system", label: t("nav.system"), icon: Server, end: false },
    { to: "/settings", label: t("nav.settings"), icon: Settings, end: false },
  ];

  const circuitOpen = status?.circuitOpenUntil && status.circuitOpenUntil > now;
  const statusLabel = !status
    ? t("layout.statusUnknown")
    : circuitOpen
      ? t("status.circuitOpen")
      : status.running
        ? t("status.collectorActive")
        : t("status.collectorPaused");
  const statusTone = !status ? "bg-muted" : circuitOpen ? "bg-warn" : status.running ? "bg-ok" : "bg-muted";

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line/70 bg-ink-950/80 p-4 backdrop-blur-xl lg:flex">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-accent to-blue-600 text-lg font-black text-ink-950 shadow-lg shadow-accent/20">
            F
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-fg">{t("appName")}</div>
            <div className="text-[11px] text-muted">{t("appTagline")}</div>
          </div>
        </div>

        <nav className="mt-6 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cn("nav-link", isActive && "nav-link-active")}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3 pt-6">
          <div className="px-2 text-[11px] text-muted">
            {t("layout.localTime")}{" "}
            {new Date(now).toLocaleTimeString(lang === "zh" ? "zh-CN" : "en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div>
          <button type="button" className="btn btn-ghost w-full justify-start" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            {t("common.logout")}
          </button>
          <div className="px-2 text-[11px] text-muted/70">v1.0.2</div>
        </div>
      </aside>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 border-b border-line/60 bg-ink-950/75 backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-accent to-blue-600 text-sm font-black text-ink-950">
                F
              </div>
              <span className="text-sm font-semibold sm:hidden">FLOP</span>
              <span className="hidden text-sm font-semibold sm:inline">{t("appName")}</span>
              <span
                className={cn("h-1.5 w-1.5 rounded-full", statusTone)}
                title={statusLabel}
              />
            </div>
            <div className="hidden items-center gap-2 text-xs text-muted lg:flex">
              <span className={cn("h-2 w-2 rounded-full", statusTone)} />
              <span>{statusLabel}</span>
              {status?.lastMinerSuccessAt ? (
                <span className="text-muted/70">
                  · {t("status.lastSuccess", { time: formatRelativeI18n(status.lastMinerSuccessAt, lang) })}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {notice ? (
                <span className="hidden max-w-[320px] truncate text-xs text-muted sm:block" aria-live="polite">
                  {notice}
                </span>
              ) : null}
              <LanguageToggle />
              <button
                type="button"
                className="btn px-2.5 py-1.5 text-xs"
                onClick={handleRefresh}
                disabled={refreshing}
                title={t("common.refresh")}
                aria-label={t("common.refresh")}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
                <span className="hidden sm:inline">{t("common.refresh")}</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost px-2.5 py-1.5 text-xs lg:hidden"
                onClick={handleLogout}
                aria-label={t("common.logout")}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] px-4 py-6 pb-24 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-ink-950/90 backdrop-blur-xl lg:hidden">
        <div className="grid grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center gap-1 py-3 text-[11px]",
                    isActive ? "text-accent" : "text-muted",
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
