import { useEffect, useState } from "react";
import { ShieldCheck, Delete, ArrowRight, HeartPulse } from "lucide-react";
import { apiFetch } from "../lib/api.ts";
import type { User } from "../types.ts";

interface AuthGateProps {
  needsSetup: boolean;
  onAuthenticated: (user: User) => void;
}

export function AuthGate({ needsSetup, onAuthenticated }: AuthGateProps) {
  if (needsSetup) {
    return <InitialSetupForm onDone={onAuthenticated} />;
  }
  return <PinLoginScreen onDone={onAuthenticated} />;
}

function InitialSetupForm({ onDone }: { onDone: (user: User) => void }) {
  const [adminName, setAdminName] = useState("");
  const [pin, setPin] = useState("");
  const [petName, setPetName] = useState("Maya");
  const [breed, setBreed] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: User }>("/api/auth/setup", {
        method: "POST",
        body: JSON.stringify({ adminName, pin, petName, breed, birthDate }),
      });
      onDone(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir a configuração.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
            <HeartPulse className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink leading-tight">Configuração Inicial</h1>
            <p className="text-sm text-ink-muted">Crie o primeiro acesso Admin e a ficha base</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="setup-admin">
              Seu nome (Admin)
            </label>
            <input
              id="setup-admin"
              type="text"
              required
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              placeholder="Ex.: Matheus"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="setup-pin">
              PIN de acesso (4 a 6 números)
            </label>
            <input
              id="setup-pin"
              type="password"
              inputMode="numeric"
              pattern="\d{4,6}"
              maxLength={6}
              required
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="••••"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-mono tracking-widest text-ink placeholder:text-ink-muted/60"
            />
          </div>

          <div className="pt-2 border-t border-border space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="setup-pet">
                  Nome da pet
                </label>
                <input
                  id="setup-pet"
                  type="text"
                  required
                  value={petName}
                  onChange={(e) => setPetName(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="setup-birth">
                  Nascimento (opcional)
                </label>
                <input
                  id="setup-birth"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="setup-breed">
                Raça / porte (opcional)
              </label>
              <input
                id="setup-breed"
                type="text"
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
                placeholder="Ex.: SRD, porte médio"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-danger-soft border border-danger/25 px-3.5 py-2.5 text-sm text-danger">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-60 text-white font-semibold py-3 px-4 text-sm transition-colors cursor-pointer"
          >
            {submitting ? "Criando acesso..." : "Concluir e entrar"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

function PinLoginScreen({ onDone }: { onDone: (user: User) => void }) {
  const [members, setMembers] = useState<User[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch<{ members: User[] }>("/api/auth/members")
      .then((res) => {
        setMembers(res.members);
        if (res.members.length === 1) {
          setSelectedId(res.members[0].id);
        }
      })
      .catch(() => setError("Não foi possível carregar os membros da família."))
      .finally(() => setLoadingMembers(false));
  }, []);

  async function submitLogin(userId: number, currentPin: string) {
    setError("");
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: User }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ userId, pin: currentPin }),
      });
      onDone(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PIN inválido.");
      setPin("");
    } finally {
      setSubmitting(false);
    }
  }

  function appendDigit(digit: string) {
    if (submitting || pin.length >= 6) return;
    setError("");
    setPin((prev) => prev + digit);
  }

  function handleBackspace() {
    if (submitting) return;
    setPin((prev) => prev.slice(0, -1));
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId) {
      setError("Selecione quem está acessando.");
      return;
    }
    if (pin.length < 4) {
      setError("Digite seu PIN (4 a 6 dígitos).");
      return;
    }
    void submitLogin(selectedId, pin);
  }

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
            <HeartPulse className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink leading-tight">Diário da Maya</h1>
            <p className="text-sm text-ink-muted">Selecione seu nome e digite o PIN</p>
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-5">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
              Familiar
            </span>
            {loadingMembers ? (
              <div className="grid grid-cols-2 gap-2">
                <div className="h-11 rounded-xl bg-surface-muted animate-pulse" />
                <div className="h-11 rounded-xl bg-surface-muted animate-pulse" />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {members.map((m) => {
                  const active = selectedId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(m.id);
                        setError("");
                      }}
                      className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-primary-soft border-primary text-primary"
                          : "bg-surface border-border text-ink hover:bg-surface-muted"
                      }`}
                    >
                      <span className="truncate">{m.name}</span>
                      {m.role === "admin" && (
                        <ShieldCheck className="w-4 h-4 shrink-0 opacity-80" aria-label="Administrador" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="pin-input" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
              PIN de acesso
            </label>
            <input
              id="pin-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => {
                setError("");
                setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
              }}
              placeholder="4 a 6 dígitos"
              className="w-full text-center font-mono text-xl tracking-[0.45em] rounded-xl border border-border bg-surface-muted/60 px-4 py-3 text-ink"
            />
          </div>

          {/* Teclado numérico rápido para celular */}
          <div className="grid grid-cols-3 gap-2 select-none">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="h-12 rounded-xl border border-border bg-surface hover:bg-surface-muted active:scale-[0.96] active:bg-surface-muted/80 font-mono text-lg font-semibold text-ink transition-transform transition-colors cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPin("")}
              className="h-12 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink-muted transition-colors cursor-pointer"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={() => appendDigit("0")}
              className="h-12 rounded-xl border border-border bg-surface hover:bg-surface-muted font-mono text-lg font-semibold text-ink transition-colors cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Apagar dígito"
              className="h-12 rounded-xl border border-border bg-surface hover:bg-surface-muted flex items-center justify-center text-ink-muted transition-colors cursor-pointer"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-danger-soft border border-danger/25 px-3.5 py-2.5 text-sm text-danger">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !selectedId || pin.length < 4}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-semibold py-3 px-4 text-sm transition-colors cursor-pointer"
          >
            {submitting ? "Entrando..." : "Entrar"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
