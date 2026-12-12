import { useEffect } from "react";
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Layout } from "./components/Layout";
import { useSession } from "./hooks/useSession";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { MinerDetailPage } from "./pages/MinerDetailPage";
import { SettingsPage } from "./pages/SettingsPage";

function FullPageLoader() {
  return (
    <div className="grid min-h-screen place-items-center">
      <div className="flex items-center gap-3 text-sm text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-accent" />
        正在连接面板…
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
  return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <div className="text-5xl font-black text-accent">404</div>
        <div className="mt-3 text-sm text-muted">页面不存在</div>
        <a className="btn btn-primary mt-5" href="/">
          返回总览
        </a>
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
            <Route path="miners/:address" element={<MinerDetailPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
