import { useEffect } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Layout } from "./components/Layout";
import { useSession } from "./hooks/useSession";
import { useI18n } from "./i18n";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { MinerDetailPage } from "./pages/MinerDetailPage";
import { MinersPage } from "./pages/MinersPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SystemPage } from "./pages/SystemPage";

function FullPageLoader() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-screen place-items-center">
      <div className="flex items-center gap-3 text-sm text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-accent" />
        {t("common.loading")}
      </div>
    </div>
  );
}

function ProtectedRoute() {
  const session = useSession();
  const location = useLocation();
  if (session.isLoading) return <FullPageLoader />;
  if (!session.data?.authenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

function SessionEvents() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    const handler = () => {
      void queryClient.invalidateQueries({ queryKey: ["session"] });
      navigate("/login", { replace: true });
    };
    window.addEventListener("flop:unauthorized", handler);
    return () => window.removeEventListener("flop:unauthorized", handler);
  }, [navigate, queryClient]);
  return null;
}

function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <div className="text-5xl font-black text-accent">404</div>
        <div className="mt-3 text-sm text-muted">{t("error.not_found")}</div>
        <Link className="btn btn-primary mt-5" to="/">
          {t("nav.overview")}
        </Link>
      </div>
    </div>
  );
}

export function App() {
  return (
    <>
      <SessionEvents />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route index element={<DashboardPage />} />
            <Route path="miners" element={<MinersPage />} />
            <Route path="miners/:address" element={<MinerDetailPage />} />
            <Route path="system" element={<SystemPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
