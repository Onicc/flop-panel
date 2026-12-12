import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowRight, Database, LineChart, LockKeyhole, ShieldCheck } from "lucide-react";
import { ApiError, login } from "../api/client";
import { useSession } from "../hooks/useSession";
import { InlineError, Spinner } from "../components/ui";

export function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (session.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner label="正在检查会话…" />
      </div>
    );
  }
  if (session.data?.authenticated) return <Navigate to="/" replace />;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password.trim() || pending) return;
    setPending(true);
    setError(null);
    try {
      await login(password);
      await queryClient.invalidateQueries({ queryKey: ["session"] });
      navigate("/", { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "登录失败，请稍后再试");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_500px_at_15%_0%,rgba(56,189,248,0.14),transparent_60%),radial-gradient(700px_420px_at_90%_20%,rgba(37,99,235,0.12),transparent_55%)]" />
      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-12 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="hidden lg:block">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-accent to-blue-600 text-xl font-black text-ink-950 shadow-lg shadow-accent/25">
              F
            </div>
            <div>
              <div className="text-sm font-semibold tracking-wide">FLOP MINER PANEL</div>
              <div className="text-xs text-muted">Testnet monitoring console</div>
            </div>
          </div>

          <h1 className="mt-12 max-w-xl text-balance text-4xl font-semibold leading-tight tracking-tight">
            多台 FLOP 矿机，
            <br />
            一张不会因上游抖动而空白的面板。
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-muted">
            低频采集公开链上数据，写入本地 SQLite。官方页面显示 "Miner Not Found" 时，面板仍保留最后好值、
            历史曲线和明确的陈旧标记。
          </p>

          <div className="mt-10 grid max-w-xl gap-3 sm:grid-cols-2">
            {[
              { icon: Activity, title: "状态与算力", text: "在线、校准算力、H100e、最后 job" },
              { icon: LineChart, title: "汇总历史", text: "算力、在线率、质押、余额趋势" },
              { icon: Database, title: "缓存优先", text: "上游失败不覆盖，不删除矿机" },
              { icon: ShieldCheck, title: "单密码保护", text: "会话 Cookie、CSRF、登录限流" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="card p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-fg">
                    <Icon className="h-4 w-4 text-accent" />
                    {item.title}
                  </div>
                  <div className="mt-2 text-[11px] leading-5 text-muted">{item.text}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-accent to-blue-600 text-lg font-black text-ink-950">
              F
            </div>
            <div>
              <div className="text-sm font-semibold">FLOP 矿机监控台</div>
              <div className="text-xs text-muted">Testnet · 本地缓存</div>
            </div>
          </div>

          <div className="card p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-accent">
              <LockKeyhole className="h-4 w-4" />
              受保护面板
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">输入访问密码</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              这是单用户面板。密码由部署者在环境变量中设置，登录状态保存在 HttpOnly Cookie。
            </p>

            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
              <div>
                <label className="label" htmlFor="password">
                  密码
                </label>
                <input
                  id="password"
                  className="input"
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  placeholder="请输入面板密码"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={pending}
                />
              </div>
              <InlineError message={error} />
              <button type="submit" className="btn btn-primary w-full" disabled={pending || !password.trim()}>
                {pending ? "验证中…" : "进入面板"}
                {!pending ? <ArrowRight className="h-4 w-4" /> : null}
              </button>
            </form>

            <div className="mt-6 rounded-xl border border-line/70 bg-ink-950/50 p-3.5 text-[11px] leading-5 text-muted">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />
                <span>
                  面板只读取公开 API 的本地缓存，不接触你的钱包私钥。请使用强密码，并在公网部署时启用 HTTPS。
                </span>
              </div>
            </div>
          </div>

          <p className="mt-5 text-center text-[11px] text-muted/70">
            连续输错会触发限流；忘记密码请查看 README 重置方式。
          </p>
        </div>
      </div>
    </div>
  );
}
