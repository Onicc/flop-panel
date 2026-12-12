import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Database,
  LineChart,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { login } from "../api/client";
import { apiErrorMessage, LanguageToggle, useI18n } from "../i18n";
import { useSession } from "../hooks/useSession";
import { InlineError, Spinner } from "../components/ui";

export function LoginPage() {
  const { t, lang } = useI18n();
  const session = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (session.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner label={t("login.checking")} />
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
      setError(apiErrorMessage(caught, t, lang) || t("login.failed"));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_500px_at_15%_0%,rgba(56,189,248,0.14),transparent_60%),radial-gradient(700px_420px_at_90%_20%,rgba(37,99,235,0.12),transparent_55%)]" />
      <div className="absolute right-5 top-5 z-10">
        <LanguageToggle />
      </div>
      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-12 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="hidden lg:block">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-accent to-blue-600 text-xl font-black text-ink-950 shadow-lg shadow-accent/25">
              F
            </div>
            <div>
              <div className="text-sm font-semibold tracking-wide">{t("appName")}</div>
              <div className="text-xs text-muted">{t("appTagline")}</div>
            </div>
          </div>

          <h1 className="mt-12 max-w-xl text-balance text-4xl font-semibold leading-tight tracking-tight">
            {t("login.headline1")}
            <br />
            {t("login.headline2")}
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-muted">{t("login.intro")}</p>

          <div className="mt-10 grid max-w-xl gap-3 sm:grid-cols-2">
            {[
              {
                icon: Activity,
                title: t("login.featureStatusTitle"),
                text: t("login.featureStatusText"),
              },
              {
                icon: LineChart,
                title: t("login.featureHistoryTitle"),
                text: t("login.featureHistoryText"),
              },
              {
                icon: Database,
                title: t("login.featureCacheTitle"),
                text: t("login.featureCacheText"),
              },
              {
                icon: ShieldCheck,
                title: t("login.featureSecurityTitle"),
                text: t("login.featureSecurityText"),
              },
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
              <div className="text-sm font-semibold">{t("appName")}</div>
              <div className="text-xs text-muted">{t("appTagline")}</div>
            </div>
          </div>

          <div className="card p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-accent">
              <LockKeyhole className="h-4 w-4" />
              {t("login.protected")}
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">{t("login.title")}</h2>
            <p className="mt-2 text-sm leading-6 text-muted">{t("login.description")}</p>

            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
              <div>
                <label className="label" htmlFor="password">
                  {t("login.password")}
                </label>
                <input
                  id="password"
                  className="input"
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  placeholder={t("login.placeholder")}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={pending}
                />
              </div>
              <InlineError message={error} />
              <button
                type="submit"
                className="btn btn-primary w-full"
                disabled={pending || !password.trim()}
              >
                {pending ? t("login.submitting") : t("login.submit")}
                {!pending ? <ArrowRight className="h-4 w-4" /> : null}
              </button>
            </form>

            <div className="mt-6 rounded-xl border border-line/70 bg-ink-950/50 p-3.5 text-[11px] leading-5 text-muted">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />
                <span>{t("login.note")}</span>
              </div>
            </div>
          </div>

          <p className="mt-5 text-center text-[11px] text-muted/70">{t("login.footer")}</p>
        </div>
      </div>
    </div>
  );
}
