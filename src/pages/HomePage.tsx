import {
  Plus,
  Phone,
  MessageCircle,
  AlertTriangle,
  Pill,
  ShieldAlert,
  Video,
  Pencil,
  CalendarCheck,
  Activity,
} from "lucide-react";
import { MedicationRemindersCard } from "../components/MedicationRemindersCard.tsx";
import { ErrorCard } from "../components/StatusViews.tsx";
import { SEIZURE_TYPE_LABELS, formatDateTime, phoneHref, safeExternalUrl, whatsappHref } from "../lib/format.ts";
import type { DashboardData, Seizure, User } from "../types.ts";

interface HomePageProps {
  user: User;
  data: DashboardData | null;
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  onRefresh?: () => void;
  onNewSeizure: () => void;
  onEditSeizure: (s: Seizure) => void;
  onOpenTab: (tab: "history" | "record" | "report" | "admin") => void;
}

export function HomePage({
  user,
  data,
  loading,
  error,
  onRetry,
  onRefresh,
  onNewSeizure,
  onEditSeizure,
  onOpenTab,
}: HomePageProps) {
  if (error && !data) {
    return <ErrorCard message={error} onRetry={onRetry} />;
  }

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-2xl bg-surface border border-border animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 rounded-2xl bg-surface border border-border animate-pulse" />
          <div className="h-28 rounded-2xl bg-surface border border-border animate-pulse" />
          <div className="h-28 rounded-2xl bg-surface border border-border animate-pulse" />
        </div>
        <div className="h-48 rounded-2xl bg-surface border border-border animate-pulse" />
      </div>
    );
  }

  const { profile, activeMedications, latestWeight, daysWithoutSeizure, last30DaysCount, latestSeizure, recentSeizures } =
    data;

  return (
    <div className="space-y-6">
      {/* Ação principal pós-crise + contexto imediato */}
      <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-ink">
            Acompanhamento de {profile.name}
          </h1>
          <p className="text-sm text-ink-muted">
            {latestWeight ? (
              <>
                Peso atual:{" "}
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {latestWeight.weight_kg.toFixed(1)} kg
                </span>
              </>
            ) : (
              "Peso ainda não registrado"
            )}
            {profile.breed ? ` · ${profile.breed}` : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={onNewSeizure}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-danger hover:bg-danger/90 active:scale-[0.98] text-white font-semibold px-5 py-3.5 text-sm sm:text-base shadow-sm transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-5 h-5" />
          Registrar Crise
        </button>
      </section>

      {/* Alerta clínico recente */}
      {data.hasRecentAlert && (
        <div className="rounded-2xl bg-danger-soft border border-danger/30 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
          <div className="text-sm text-danger">
            <p className="font-semibold">Atenção clínica nos últimos 7 dias</p>
            <p className="mt-0.5 text-danger/90">
              {data.recentAlertReasons.prolonged && "Houve episódio com duração superior a 5 minutos. "}
              {data.recentAlertReasons.cluster24h && "Foram registradas 2 ou mais crises em um intervalo de 24 horas."}
            </p>
          </div>
        </div>
      )}

      {/* Indicadores objetivos */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted mb-2">
            <span>Dias sem crise</span>
            <CalendarCheck className="w-4 h-4 text-success" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold text-ink tabular-nums">
            {daysWithoutSeizure === null ? "—" : daysWithoutSeizure}
          </div>
          <p className="text-xs text-ink-muted mt-1">
            {daysWithoutSeizure === null
              ? "Nenhuma crise registrada"
              : daysWithoutSeizure === 0
                ? "Ocorrência registrada hoje"
                : "Desde a última ocorrência"}
          </p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted mb-2">
            <span>Crises nos últimos 30 dias</span>
            <Activity className="w-4 h-4 text-primary" />
          </div>
          <div className="font-mono text-2xl sm:text-3xl font-bold text-ink tabular-nums">
            {last30DaysCount}
          </div>
          <p className="text-xs text-ink-muted mt-1">
            <button
              type="button"
              onClick={() => onOpenTab("report")}
              className="text-primary font-medium hover:underline cursor-pointer"
            >
              Abrir relatório para o veterinário
            </button>
          </p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted mb-2">
            <span>Última crise</span>
          </div>
          {latestSeizure ? (
            <>
              <div className="font-mono text-sm font-semibold text-ink tabular-nums">
                {formatDateTime(latestSeizure.occurred_at)}
              </div>
              <p className="text-xs text-ink-muted mt-1">
                {latestSeizure.duration_bucket} · {SEIZURE_TYPE_LABELS[latestSeizure.seizure_type]}
              </p>
            </>
          ) : (
            <p className="text-sm text-ink-muted">Sem registros até o momento.</p>
          )}
        </div>
      </section>

      {/* Protocolo de Emergência + Medicações Vigentes */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-border rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Pill className="w-4 h-4 text-primary" />
              Medicações Contínuas Atuais
            </h2>
            <button
              type="button"
              onClick={() => onOpenTab("record")}
              className="text-xs font-medium text-primary hover:underline cursor-pointer shrink-0 whitespace-nowrap"
            >
              Gerenciar
            </button>
          </div>

          {activeMedications.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Nenhuma medicação cadastrada ainda. Use <strong>Gerenciar</strong> acima para adicionar manualmente ou ler uma receita com IA.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {activeMedications.map((med) => (
                <li key={med.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-sm text-ink">{med.name}</span>
                    <span className="font-mono text-xs font-semibold text-primary bg-primary-soft px-2 py-0.5 rounded-md">
                      {med.dosage}
                    </span>
                  </div>
                  {med.schedule_text && (
                    <p className="text-xs text-ink-muted mt-0.5">{med.schedule_text}</p>
                  )}
                  {med.notes && <p className="text-xs text-ink-muted/90 mt-0.5">{med.notes}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-surface border border-border rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-warning" />
              Protocolo de Resgate e Contatos
            </h2>
            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => onOpenTab("admin")}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                Editar
              </button>
            )}
          </div>

          {profile.rescue_protocol ? (
            <div className="rounded-xl bg-warning-soft border border-warning/25 p-3.5 text-sm text-ink whitespace-pre-line">
              {profile.rescue_protocol}
            </div>
          ) : (
            <p className="text-sm text-ink-muted">
              Nenhum protocolo de resgate preenchido ainda.
            </p>
          )}

          <div className="space-y-2.5 pt-1">
            {profile.vet_phone || profile.vet_name ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs text-ink-muted">Veterinário(a) responsável</div>
                  <div className="text-sm font-semibold text-ink truncate">
                    {profile.vet_name || "Veterinário"}
                  </div>
                </div>
                {profile.vet_phone && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={phoneHref(profile.vet_phone)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-muted hover:bg-border/60 text-xs font-medium text-ink"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Ligar
                    </a>
                    <a
                      href={whatsappHref(profile.vet_phone)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-success-soft hover:bg-success/15 text-xs font-medium text-success"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  </div>
                )}
              </div>
            ) : null}

            {profile.clinic_24h_phone || profile.clinic_24h_name ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs text-ink-muted">Clínica / Emergência 24h</div>
                  <div className="text-sm font-semibold text-ink truncate">
                    {profile.clinic_24h_name || "Pronto Socorro 24h"}
                  </div>
                </div>
                {profile.clinic_24h_phone && (
                  <a
                    href={phoneHref(profile.clinic_24h_phone)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-danger-soft hover:bg-danger/15 text-xs font-semibold text-danger shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Ligar 24h
                  </a>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Lembretes de medicação e notificações no celular */}
      <MedicationRemindersCard
        petName={profile.name}
        medications={activeMedications}
        onUpdated={() => onRefresh?.()}
      />

      {/* Registros recentes */}
      <section className="bg-surface border border-border rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">Registros Recentes</h2>
          <button
            type="button"
            onClick={() => onOpenTab("history")}
            className="text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            Ver histórico completo
          </button>
        </div>

        {recentSeizures.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm text-ink-muted">
              Nenhuma crise registrada até agora.
            </p>
            <p className="text-xs text-ink-muted">
              Quando houver necessidade, use o botão <strong>Registrar Crise</strong> acima para anotar tudo em segundos.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {recentSeizures.map((s) => {
              const canEdit = user.role === "admin" || s.recorded_by_id === user.id;
              return (
                <div key={s.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                        {formatDateTime(s.occurred_at)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-surface-muted text-xs font-mono font-medium text-ink">
                        {s.duration_minutes !== null && s.duration_minutes !== undefined ? `${s.duration_minutes} min` : s.duration_bucket}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {SEIZURE_TYPE_LABELS[s.seizure_type]}
                      </span>
                      {s.alerts.prolonged && (
                        <span className="px-2 py-0.5 rounded-md bg-danger-soft text-danger text-xs font-semibold">
                          &gt; 5 min
                        </span>
                      )}
                      {s.alerts.cluster24h && (
                        <span className="px-2 py-0.5 rounded-md bg-warning-soft text-warning text-xs font-semibold">
                          Cluster 24h
                        </span>
                      )}
                    </div>
                    {s.signs.length > 0 && (
                      <p className="text-xs text-ink-muted truncate">{s.signs.join(" · ")}</p>
                    )}
                    <p className="text-xs text-ink-muted/80">
                      Registrado por <strong className="font-medium text-ink">{s.recorded_by_name}</strong>
                      {s.rescue_given ? " · Resgate aplicado" : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {safeExternalUrl(s.video_url) && (
                      <a
                        href={safeExternalUrl(s.video_url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir vídeo"
                        aria-label="Abrir vídeo da crise"
                        className="p-2 rounded-lg text-primary hover:bg-primary-soft transition-colors"
                      >
                        <Video className="w-4 h-4" />
                      </a>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onEditSeizure(s)}
                        title="Editar registro"
                        aria-label="Editar registro"
                        className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
