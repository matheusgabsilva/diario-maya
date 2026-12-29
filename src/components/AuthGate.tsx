import { useState } from "react";
import { Delete, ArrowRight } from "lucide-react";
import { apiFetch } from "../lib/api.ts";
import type { User } from "../types.ts";

const LAST_MEMBER_STORAGE_KEY = "maya_last_member_name";

function readSavedMemberName(): string {
  try {
    return window.localStorage.getItem(LAST_MEMBER_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveMemberName(name: string): void {
  try {
    window.localStorage.setItem(LAST_MEMBER_STORAGE_KEY, name);
  } catch {
    // Ignora falhas de storage em modo privado/restrito
  }
}

function clearSavedMemberName(): void {
  try {
    window.localStorage.removeItem(LAST_MEMBER_STORAGE_KEY);
  } catch {
    // Ignora falhas de storage
  }
}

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
      saveMemberName(res.user.name);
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
          <img
            src="/maya-logo.png"
            alt="Maya"
            className="w-12 h-12 object-contain shrink-0"
          />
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
              autoComplete="username"
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              placeholder="Digite seu nome"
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
            <div role="alert" className="rounded-xl bg-danger-soft border border-danger/25 px-3.5 py-2.5 text-sm text-danger">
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
  const [memberName, setMemberName] = useState(() => readSavedMemberName());
  const [hasRememberedName, setHasRememberedName] = useState(() => Boolean(readSavedMemberName()));
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submitLogin(rawName: string, currentPin: string) {
    setError("");
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: User }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ name: rawName.trim(), pin: currentPin }),
      });
      saveMemberName(res.user.name);
      onDone(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nome ou PIN incorretos.");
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

  function handleSwitchMember() {
    clearSavedMemberName();
    setHasRememberedName(false);
    setMemberName("");
    setPin("");
    setError("");
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!memberName.trim()) {
      setError("Informe seu nome para entrar.");
      return;
    }
    if (pin.length < 4) {
      setError("Digite seu PIN (4 a 6 dígitos).");
      return;
    }
    void submitLogin(memberName, pin);
  }

  const trimmedName = memberName.trim();

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <img
            src="/maya-logo.png"
            alt="Maya"
            className="w-12 h-12 object-contain shrink-0"
          />
          <div>
            <h1 className="text-xl font-bold text-ink leading-tight">Diário da Maya</h1>
            <p className="text-sm text-ink-muted">Informe seu nome e digite o PIN</p>
          </div>
        </div>

        <section
          aria-label="Acesso familiar"
          className="mb-5 rounded-xl border border-border bg-surface-muted/60 px-3.5 py-3 space-y-0.5"
        >
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink">
            Acesso familiar
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Cada pessoa deve selecionar ou informar o próprio nome e usar seu PIN pessoal para acessar o diário.
          </p>
        </section>

        <form onSubmit={handleFormSubmit} className="space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="member-name-input"
                className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
              >
                Familiar
              </label>
              {hasRememberedName && (
                <button
                  type="button"
                  onClick={handleSwitchMember}
                  className="text-xs font-medium text-primary hover:underline cursor-pointer"
                >
                  Trocar nome
                </button>
              )}
            </div>
            <input
              id="member-name-input"
              type="text"
              autoComplete="username"
              autoCapitalize="words"
              autoCorrect="off"
              maxLength={60}
              value={memberName}
              onChange={(e) => {
                setError("");
                setMemberName(e.target.value);
              }}
              placeholder="Digite seu nome cadastrado"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-medium text-ink placeholder:text-ink-muted/60"
            />
          </div>

          <div>
            <label htmlFor="pin-input" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted mb-2">
              PIN de acesso
            </label>
            <input
              id="pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              value={pin}
              onChange={(e) => {
                setError("");
                setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
              }}
              placeholder="4 a 6 dígitos"
              className="w-full text-center font-mono text-xl tracking-[0.45em] rounded-xl border border-border bg-surface-muted/60 px-4 py-3 text-ink placeholder:text-ink-muted placeholder:tracking-normal placeholder:text-sm"
            />
          </div>

          {/* Teclado numérico rápido para celular */}
          <div className="grid grid-cols-3 gap-2 select-none">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="h-12 rounded-xl border border-border bg-surface hover:bg-surface-muted active:scale-[0.96] active:bg-surface-muted/80 font-mono text-lg font-semibold text-ink transition-[transform,background-color] cursor-pointer"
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
            <div role="alert" className="rounded-xl bg-danger-soft border border-danger/25 px-3.5 py-2.5 text-sm text-danger">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !trimmedName || pin.length < 4}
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
