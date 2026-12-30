import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Phone, MessageCircle, ShieldAlert, Pill, WifiOff, RefreshCw, CloudUpload } from "lucide-react";
import { AuthGate } from "./components/AuthGate.tsx";
import { Layout, type NavTab } from "./components/Layout.tsx";
import { SeizureFormModal } from "./components/SeizureFormModal.tsx";
import { ErrorCard } from "./components/StatusViews.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { ApiError, apiFetch } from "./lib/api.ts";
import { phoneHref, toLocalDateInput, whatsappHref } from "./lib/format.ts";
import { readOfflineSeizureQueue, removeOfflineSeizure } from "./lib/offlineQueue.ts";
import {
  isNotificationsEnabled,
  markReminderFiredToday,
  showMedicationNotification,
  wasReminderFiredToday,
} from "./lib/reminders.ts";
import type { DashboardData, Seizure, User } from "./types.ts";

const HistoryPage = lazy(() => import("./pages/HistoryPage.tsx").then((m) => ({ default: m.HistoryPage })));
const RecordPage = lazy(() => import("./pages/RecordPage.tsx").then((m) => ({ default: m.RecordPage })));
const ReportPage = lazy(() => import("./pages/ReportPage.tsx").then((m) => ({ default: m.ReportPage })));
const AdminPage = lazy(() => import("./pages/AdminPage.tsx").then((m) => ({ default: m.AdminPage })));
const SharedVetPage = lazy(() => import("./pages/SharedVetPage.tsx").then((m) => ({ default: m.SharedVetPage })));

const EMERGENCY_SNAPSHOT_KEY = "maya_emergency_snapshot";

interface EmergencySnapshot {
  petName: string;
  rescue_protocol: string;
  vet_name: string;
  vet_phone: string;
  clinic_24h_name: string;
  clinic_24h_phone: string;
  activeMedications: Array<{ name: string; dosage: string; schedule_text: string }>;
  savedAt: string;
}

function saveEmergencySnapshot(data: DashboardData): void {
  try {
    const snapshot: EmergencySnapshot = {
      petName: data.profile.name,
      rescue_protocol: data.profile.rescue_protocol,
      vet_name: data.profile.vet_name,
      vet_phone: data.profile.vet_phone,
      clinic_24h_name: data.profile.clinic_24h_name,
      clinic_24h_phone: data.profile.clinic_24h_phone,
      activeMedications: data.activeMedications.map((m) => ({
        name: m.name,
        dosage: m.dosage,
        schedule_text: m.schedule_text,
      })),
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(EMERGENCY_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignora falhas de storage
  }
}

function readEmergencySnapshot(): EmergencySnapshot | null {
  try {
    const raw = window.localStorage.getItem(EMERGENCY_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as EmergencySnapshot;
  } catch {
    return null;
  }
}

function clearEmergencySnapshot(): void {
  try {
    window.localStorage.removeItem(EMERGENCY_SNAPSHOT_KEY);
  } catch {
    // Ignora falhas de storage
  }
}

function OfflineEmergencyCard({ snapshot }: { snapshot: EmergencySnapshot }) {
  return (
    <section className="bg-surface border border-border rounded-2xl p-5 space-y-4">
      <div className="flex items-center gap-2 text-warning">
        <WifiOff className="w-4 h-4 shrink-0" />
        <h2 className="text-sm font-bold uppercase tracking-wide">
          Modo Offline — Consulta de Emergência ({snapshot.petName})
        </h2>
      </div>

      {snapshot.rescue_protocol && (
        <div className="rounded-xl bg-warning-soft border border-warning/25 p-3.5 space-y-1">
          <div className="text-xs font-bold text-warning flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            Protocolo de Resgate
          </div>
          <p className="text-sm text-ink whitespace-pre-line">{snapshot.rescue_protocol}</p>
        </div>
      )}

      {(snapshot.vet_phone || snapshot.clinic_24h_phone) && (
        <div className="space-y-2">
          {snapshot.vet_phone && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-xs text-ink-muted">Veterinário(a)</div>
                <div className="text-sm font-semibold text-ink truncate">
                  {snapshot.vet_name || "Veterinário"}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={phoneHref(snapshot.vet_phone)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-muted text-xs font-medium text-ink"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Ligar
                </a>
                <a
                  href={whatsappHref(snapshot.vet_phone)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-success-soft text-xs font-medium text-success"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              </div>
            </div>
          )}

          {snapshot.clinic_24h_phone && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-xs text-ink-muted">Clínica / Emergência 24h</div>
                <div className="text-sm font-semibold text-ink truncate">
                  {snapshot.clinic_24h_name || "Pronto Socorro 24h"}
                </div>
              </div>
              <a
                href={phoneHref(snapshot.clinic_24h_phone)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-danger-soft text-xs font-semibold text-danger shrink-0"
              >
                <Phone className="w-3.5 h-3.5" />
                Ligar 24h
              </a>
            </div>
          )}
        </div>
      )}

      {snapshot.activeMedications.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wide text-ink-muted flex items-center gap-1.5">
            <Pill className="w-3.5 h-3.5 text-primary" />
            Medicações Contínuas (última cópia salva)
          </div>
          <ul className="divide-y divide-border rounded-xl border border-border px-3.5">
            {snapshot.activeMedications.map((m, idx) => (
              <li key={idx} className="py-2 text-xs flex items-baseline justify-between gap-2">
                <div>
                  <span className="font-semibold text-ink">{m.name}</span>
                  {m.schedule_text && <span className="text-ink-muted"> · {m.schedule_text}</span>}
                </div>
                <span className="font-mono font-semibold text-primary shrink-0">{m.dosage}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function App() {
  const vetToken = new URLSearchParams(window.location.search).get("vet")?.trim() || "";

  if (vetToken) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
            <div className="text-sm text-ink-muted">Carregando prontuário...</div>
          </div>
        }
      >
        <SharedVetPage token={vetToken} />
      </Suspense>
    );
  }

  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState("");
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("home");

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  const [seizureModalOpen, setSeizureModalOpen] = useState(false);
  const [editingSeizure, setEditingSeizure] = useState<Seizure | null>(null);

  const [pendingOfflineCount, setPendingOfflineCount] = useState(() => readOfflineSeizureQueue().length);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineBannerMsg, setOfflineBannerMsg] = useState("");

  const loadAuthStatus = useCallback(async () => {
    setBooting(true);
    setAuthError("");
    try {
      const res = await apiFetch<{ needsSetup: boolean; user: User | null }>("/api/auth/status");
      setNeedsSetup(res.needsSetup);
      setUser(res.user);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : "Não foi possível conectar ao servidor. Verifique sua conexão."
      );
    } finally {
      setBooting(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    setDashboardError("");
    try {
      const data = await apiFetch<DashboardData>("/api/dashboard");
      setDashboard(data);
      saveEmergencySnapshot(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setDashboard(null);
        setActiveTab("home");
        return;
      }
      setDashboardError(
        err instanceof Error ? err.message : "Não foi possível carregar os dados da tela inicial."
      );
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshToken((t) => t + 1);
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const queue = readOfflineSeizureQueue();
    setPendingOfflineCount(queue.length);
    if (!user || queue.length === 0 || syncingOffline) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    setSyncingOffline(true);
    let synced = 0;
    try {
      for (const item of queue) {
        try {
          await apiFetch("/api/seizures", {
            method: "POST",
            body: JSON.stringify(item.payload),
          });
          removeOfflineSeizure(item.localId);
          synced += 1;
        } catch (err) {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 401) {
            // Payload inválido não deve travar a fila permanentemente
            removeOfflineSeizure(item.localId);
          } else {
            break;
          }
        }
      }
    } finally {
      setSyncingOffline(false);
      setPendingOfflineCount(readOfflineSeizureQueue().length);
      if (synced > 0) {
        setOfflineBannerMsg(`${synced} registro(s) salvo(s) offline sincronizado(s) com sucesso.`);
        setTimeout(() => setOfflineBannerMsg(""), 4000);
        triggerRefresh();
      }
    }
  }, [user, syncingOffline, triggerRefresh]);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  useEffect(() => {
    if (user) {
      void loadDashboard();
    }
  }, [user, refreshToken, loadDashboard]);

  useEffect(() => {
    if (!user) return;
    void syncOfflineQueue();
    const handleOnline = () => {
      void syncOfflineQueue();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [user, syncOfflineQueue]);

  // Agendador de lembretes de medicação enquanto o app/PWA está aberto
  useEffect(() => {
    if (!user || !dashboard?.activeMedications.length) return;
    const checkReminders = () => {
      if (!isNotificationsEnabled()) return;
      const now = new Date();
      const todayYmd = toLocalDateInput(now);
      const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      for (const med of dashboard.activeMedications) {
        if (!med.reminder_times?.includes(hm)) continue;
        if (wasReminderFiredToday(med.id, hm, todayYmd)) continue;
        markReminderFiredToday(med.id, hm, todayYmd);
        void showMedicationNotification(
          `Hora da medicação da ${dashboard.profile.name}`,
          `${med.name} — ${med.dosage}${med.schedule_text ? ` (${med.schedule_text})` : ""}`
        );
      }
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 30_000);
    return () => window.clearInterval(interval);
  }, [user, dashboard]);

  async function handleLogout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Mesmo em falha de rede, limpa o estado local da sessão
    }
    clearEmergencySnapshot();
    setUser(null);
    setDashboard(null);
    setDashboardError("");
    setActiveTab("home");
    await loadAuthStatus();
  }

  function openNewSeizureModal() {
    setEditingSeizure(null);
    setSeizureModalOpen(true);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="text-sm text-ink-muted">Carregando Diário da Maya...</div>
      </div>
    );
  }

  if (authError && !user) {
    const offlineSnapshot = readEmergencySnapshot();
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="w-full max-w-lg space-y-4">
          <ErrorCard message={authError} onRetry={() => void loadAuthStatus()} />
          {offlineSnapshot && <OfflineEmergencyCard snapshot={offlineSnapshot} />}
        </div>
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

  const tabFallback = <div className="h-48 rounded-2xl bg-surface border border-border animate-pulse" />;
  const offlineSnapshot = dashboardError && !dashboard ? readEmergencySnapshot() : null;

  return (
    <>
      <Layout
        user={user}
        petName={dashboard?.profile.name ?? "Maya"}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onNewSeizure={openNewSeizureModal}
        onLogout={() => void handleLogout()}
      >
        {(pendingOfflineCount > 0 || offlineBannerMsg) && (
          <div className="no-print mb-4 rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-warning">
            <div className="flex items-center gap-2 font-medium">
              <CloudUpload className="w-4 h-4 shrink-0" />
              {pendingOfflineCount > 0
                ? `${pendingOfflineCount} registro(s) de crise salvo(s) offline aguardando conexão para sincronizar.`
                : offlineBannerMsg}
            </div>
            {pendingOfflineCount > 0 && (
              <button
                type="button"
                disabled={syncingOffline}
                onClick={() => void syncOfflineQueue()}
                className="inline-flex items-center gap-1 rounded-lg bg-warning text-white px-2.5 py-1 font-semibold cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? "animate-spin" : ""}`} />
                {syncingOffline ? "Sincronizando..." : "Sincronizar agora"}
              </button>
            )}
          </div>
        )}

        {activeTab === "home" && (
          <div className="space-y-4">
            <HomePage
              user={user}
              data={dashboard}
              loading={loadingDashboard}
              error={dashboardError}
              onRetry={() => void loadDashboard()}
              onRefresh={triggerRefresh}
              onNewSeizure={openNewSeizureModal}
              onEditSeizure={(s) => {
                setEditingSeizure(s);
                setSeizureModalOpen(true);
              }}
              onOpenTab={(tab) => setActiveTab(tab)}
            />
            {offlineSnapshot && <OfflineEmergencyCard snapshot={offlineSnapshot} />}
          </div>
        )}

        <Suspense fallback={tabFallback}>
          {activeTab === "history" && (
            <HistoryPage
              user={user}
              refreshToken={refreshToken}
              onNewSeizure={openNewSeizureModal}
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
        </Suspense>
      </Layout>

      {seizureModalOpen && (
        <SeizureFormModal
          initial={editingSeizure}
          rescueProtocol={dashboard?.profile.rescue_protocol}
          onClose={() => {
            setSeizureModalOpen(false);
            setEditingSeizure(null);
          }}
          onSaved={() => {
            setSeizureModalOpen(false);
            setEditingSeizure(null);
            triggerRefresh();
          }}
          onQueued={() => {
            setSeizureModalOpen(false);
            setEditingSeizure(null);
            setPendingOfflineCount(readOfflineSeizureQueue().length);
            setOfflineBannerMsg("");
          }}
        />
      )}
    </>
  );
}
