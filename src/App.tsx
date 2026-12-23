import { useCallback, useEffect, useState } from "react";
import { AuthGate } from "./components/AuthGate.tsx";
import { Layout, type NavTab } from "./components/Layout.tsx";
import { SeizureFormModal } from "./components/SeizureFormModal.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { HistoryPage } from "./pages/HistoryPage.tsx";
import { RecordPage } from "./pages/RecordPage.tsx";
import { ReportPage } from "./pages/ReportPage.tsx";
import { AdminPage } from "./pages/AdminPage.tsx";
import { apiFetch } from "./lib/api.ts";
import type { DashboardData, Seizure, User } from "./types.ts";

export default function App() {
  const [booting, setBooting] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("home");

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  const [seizureModalOpen, setSeizureModalOpen] = useState(false);
  const [editingSeizure, setEditingSeizure] = useState<Seizure | null>(null);

  const loadAuthStatus = useCallback(async () => {
    setBooting(true);
    try {
      const res = await apiFetch<{ needsSetup: boolean; user: User | null }>("/api/auth/status");
      setNeedsSetup(res.needsSetup);
      setUser(res.user);
    } finally {
      setBooting(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    try {
      const data = await apiFetch<DashboardData>("/api/dashboard");
      setDashboard(data);
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  useEffect(() => {
    if (user) {
      void loadDashboard();
    }
  }, [user, refreshToken, loadDashboard]);

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setDashboard(null);
    setActiveTab("home");
    await loadAuthStatus();
  }

  function triggerRefresh() {
    setRefreshToken((t) => t + 1);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="text-sm text-ink-muted">Carregando Diário da Maya...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        needsSetup={needsSetup}
        onAuthenticated={(loggedUser) => {
          setNeedsSetup(false);
          setUser(loggedUser);
        }}
      />
    );
  }

  return (
    <>
      <Layout
        user={user}
        petName={dashboard?.profile.name ?? "Maya"}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onLogout={() => void handleLogout()}
      >
        {activeTab === "home" && (
          <HomePage
            user={user}
            data={dashboard}
            loading={loadingDashboard}
            onNewSeizure={() => {
              setEditingSeizure(null);
              setSeizureModalOpen(true);
            }}
            onEditSeizure={(s) => {
              setEditingSeizure(s);
              setSeizureModalOpen(true);
            }}
            onOpenTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === "history" && (
          <HistoryPage
            user={user}
            refreshToken={refreshToken}
            onNewSeizure={() => {
              setEditingSeizure(null);
              setSeizureModalOpen(true);
            }}
            onEditSeizure={(s) => {
              setEditingSeizure(s);
              setSeizureModalOpen(true);
            }}
            onDeleted={triggerRefresh}
          />
        )}

        {activeTab === "record" && (
          <RecordPage
            user={user}
            profile={dashboard?.profile ?? null}
            onChanged={triggerRefresh}
          />
        )}

        {activeTab === "report" && <ReportPage />}

        {activeTab === "admin" && user.role === "admin" && (
          <AdminPage
            profile={dashboard?.profile ?? null}
            onUpdated={triggerRefresh}
          />
        )}
      </Layout>

      {seizureModalOpen && (
        <SeizureFormModal
          initial={editingSeizure}
          onClose={() => {
            setSeizureModalOpen(false);
            setEditingSeizure(null);
          }}
          onSaved={() => {
            setSeizureModalOpen(false);
            setEditingSeizure(null);
            triggerRefresh();
          }}
        />
      )}
    </>
  );
}
