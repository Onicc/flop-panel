import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { ApiError, logout, refresh } from "../api/client";
import { useNow, useSession } from "../hooks/useSession";
import { cn } from "./ui";

export function Layout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useSession();
  const now = useNow(30_000);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
      setNotice("已排队刷新，采集器会在限速范围内更新");
      await queryClient.invalidateQueries();
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "刷新失败");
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
    { to: "/", label: "总览", icon: LayoutDashboard, end: true },
    { to: "/settings", label: "矿机管理", icon: Settings, end: false },
  ];

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line/70 bg-ink-950/80 p-4 backdrop-blur-xl lg:flex">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-accent to-blue-600 text-lg font-black text-ink-950 shadow-lg shadow-accent/20">
            F
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-fg">FLOP 矿机监控台</div>
            <div className="text-[11px] text-muted">Testnet · 本地缓存</div>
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

        <div className="mt-6 rounded-xl border border-line/70 bg-ink-900/60 p-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-fg">
            <ShieldCheck className="h-4 w-4 text-ok" />
            低频采集 · 永不丢历史
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            浏览器只读本地 SQLite。上游异常时展示最后好值，不会清空矿机。
          </p>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" />
            testnet.flopscan.io
          </div>
        </div>

        <div className="mt-auto space-y-3 pt-6">
          <div className="rounded-xl border border-line/60 bg-ink-900/40 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs text-fg">
              <Activity className="h-3.5 w-3.5 text-accent" />
              本地时间 {new Date(now).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
            </div>
            <div className="mt-1 text-[11px] text-muted">会话：单用户密码保护</div>
          </div>
          <button type="button" className="btn btn-ghost w-full justify-start" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            退出登录
          </button>
          <div className="px-2 text-[11px] text-muted/70">
            v1.0.0 · {session.data?.authenticated ? "已认证" : "未认证"}
          </div>
        </div>
      </aside>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 border-b border-line/60 bg-ink-950/75 backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-accent to-blue-600 text-sm font-black text-ink-950">
                F
              </div>
              <span className="text-sm font-semibold">FLOP 监控台</span>
            </div>
            <div className="hidden items-center gap-2 text-xs text-muted lg:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" />
              只读缓存 · 上游低频采集
            </div>
            <div className="flex items-center gap-2">
              {notice ? (
                <span className="hidden max-w-[320px] truncate text-xs text-muted sm:block" aria-live="polite">
                  {notice}
                </span>
              ) : null}
              <button
                type="button"
                className="btn px-2.5 py-1.5 text-xs"
                onClick={handleRefresh}
                disabled={refreshing}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
                <span className="hidden sm:inline">刷新</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost px-2.5 py-1.5 text-xs lg:hidden"
                onClick={handleLogout}
                aria-label="退出登录"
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
        <div className="grid grid-cols-2">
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
