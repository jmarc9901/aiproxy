import type { ReactElement } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useApi } from "@/lib/client";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageLoader } from "@/components/ui/feedback";
import LoginPage from "@/pages/Login";
import OverviewPage from "@/pages/Overview";
import TrafficPage from "@/pages/Traffic";
import PoliciesPage from "@/pages/Policies";
import KeysPage from "@/pages/Keys";
import ProvidersPage from "@/pages/Providers";
import AgentsPage from "@/pages/Agents";
import AlertsPage from "@/pages/Alerts";
import AuditPage from "@/pages/Audit";
import SettingsPage from "@/pages/Settings";

function RequireAuth({ children }: { children: ReactElement }) {
  const { status } = useApi();
  const location = useLocation();

  if (status === "loading") {
    return (
      <div className="app-shell-bg flex min-h-dvh items-center justify-center">
        <PageLoader label="Conectando con AIProxy…" />
      </div>
    );
  }
  if (status === "anon") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<OverviewPage />} />
        <Route path="/traffic" element={<TrafficPage />} />
        <Route path="/policies" element={<PoliciesPage />} />
        <Route path="/keys" element={<KeysPage />} />
        <Route path="/providers" element={<ProvidersPage />} />
        <Route path="/agents" element={<AgentsPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
