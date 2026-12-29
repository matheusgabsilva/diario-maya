import { useEffect, useState } from "react";
import { Save, Plus, Download, UserPlus, KeyRound, ShieldCheck, Check } from "lucide-react";
import { PrescriptionScanner } from "../components/PrescriptionScanner.tsx";
import { apiFetch } from "../lib/api.ts";
import { exportSeizuresToCsv, formatDate, toLocalDateInput } from "../lib/format.ts";
import type { Medication, PetProfile, Seizure, User, UserRole } from "../types.ts";

interface AdminPageProps {
  profile: PetProfile | null;
  onUpdated: () => void;
}

type AdminSection = "profile" | "meds" | "users" | "backup";

export function AdminPage({ profile, onUpdated }: AdminPageProps) {
  const [section, setSection] = useState<AdminSection>("profile");
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  // Profile state
  const [formProfile, setFormProfile] = useState({
    name: profile?.name ?? "Maya",
    breed: profile?.breed ?? "",
    birth_date: profile?.birth_date ?? "",
    allergies: profile?.allergies ?? "",
    vet_name: profile?.vet_name ?? "",
    vet_phone: profile?.vet_phone ?? "",
    clinic_24h_name: profile?.clinic_24h_name ?? "",
    clinic_24h_phone: profile?.clinic_24h_phone ?? "",
    rescue_protocol: profile?.rescue_protocol ?? "",
    notes: profile?.notes ?? "",
  });

  // Medications state
  const [meds, setMeds] = useState<Medication[]>([]);
  const [newMed, setNewMed] = useState({
    name: "",
    dosage: "",
    schedule_text: "",
    notes: "",
    started_at: toLocalDateInput(),
    reason: "",
  });
  const [adjustingId, setAdjustingId] = useState<number | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    change_type: "ajuste" as "aumento" | "reducao" | "troca" | "suspensao" | "ajuste",
    new_dosage: "",
    schedule_text: "",
    reason: "",
    changed_at: toLocalDateInput(),
  });

  // Users state
  const [users, setUsers] = useState<User[]>([]);
  const [newUser, setNewUser] = useState({ name: "", pin: "", role: "family" as UserRole });
  const [resetPinId, setResetPinId] = useState<number | null>(null);
  const [resetPinVal, setResetPinVal] = useState("");

  useEffect(() => {
    if (profile) {
      setFormProfile({
        name: profile.name,
        breed: profile.breed,
        birth_date: profile.birth_date,
        allergies: profile.allergies,
        vet_name: profile.vet_name,
        vet_phone: profile.vet_phone,
        clinic_24h_name: profile.clinic_24h_name,
        clinic_24h_phone: profile.clinic_24h_phone,
        rescue_protocol: profile.rescue_protocol,
        notes: profile.notes,
      });
    }
  }, [profile]);

  async function loadAdminData() {
    try {
      const [medRes, userRes] = await Promise.all([
        apiFetch<{ medications: Medication[] }>("/api/medications"),
        apiFetch<{ users: User[] }>("/api/admin/users"),
      ]);
      setMeds(medRes.medications);
      setUsers(userRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar painel Admin.");
    }
  }

  useEffect(() => {
    void loadAdminData();
  }, []);

  function flash(msg: string) {
    setError("");
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 3500);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/admin/profile", {
        method: "PUT",
        body: JSON.stringify(formProfile),
      });
      onUpdated();
      flash("Ficha cadastral atualizada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar ficha.");
    }
  }

  async function addMedication(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/medications", {
        method: "POST",
        body: JSON.stringify(newMed),
      });
      setNewMed({
        name: "",
        dosage: "",
        schedule_text: "",
        notes: "",
        started_at: toLocalDateInput(),
        reason: "",
      });
      onUpdated();
      await loadAdminData();
      flash("Medicação adicionada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao adicionar medicação.");
    }
  }

  async function submitAdjustment(e: React.FormEvent, medId: number) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch(`/api/medications/${medId}/adjust`, {
        method: "POST",
        body: JSON.stringify(adjustForm),
      });
      setAdjustingId(null);
      onUpdated();
      await loadAdminData();
      flash("Ajuste de medicação registrado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao registrar ajuste.");
    }
  }

  async function addUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        body: JSON.stringify(newUser),
      });
      setNewUser({ name: "", pin: "", role: "family" });
      await loadAdminData();
      flash("Familiar adicionado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao adicionar familiar.");
    }
  }

  async function updateUser(id: number, patch: Record<string, unknown>, msg: string) {
    setError("");
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      setResetPinId(null);
      setResetPinVal("");
      await loadAdminData();
      flash(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar usuário.");
    }
  }

  async function downloadJsonBackup() {
    setError("");
    try {
      const data = await apiFetch<Record<string, unknown>>("/api/admin/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `backup-maya-${toLocalDateInput()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar backup JSON.");
    }
  }

  async function downloadCsvSeizures() {
    setError("");
    try {
      const all: Seizure[] = [];
      let offset = 0;
      const limit = 500;
      while (true) {
        const res = await apiFetch<{
          seizures: Seizure[];
          pagination?: { hasMore: boolean };
        }>(`/api/seizures?limit=${limit}&offset=${offset}`);
        all.push(...res.seizures);
        if (!res.pagination?.hasMore || res.seizures.length === 0) break;
        offset += res.seizures.length;
      }
      const csv = exportSeizuresToCsv(all);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `crises-maya-${toLocalDateInput()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao exportar CSV.");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink">Administração e Configurações</h1>
        <p className="text-sm text-ink-muted">
          Gerencie ficha da Maya, medicações, acessos da família e backup dos dados
        </p>
      </div>

      {/* Sub-navegação */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "profile", label: "Ficha & Emergência" },
          { id: "meds", label: "Medicações & Ajustes" },
          { id: "users", label: "Familiares & PINs" },
          { id: "backup", label: "Backup" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id as AdminSection)}
            className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
              section === tab.id
                ? "bg-primary text-white border-primary"
                : "bg-surface text-ink border-border hover:bg-surface-muted"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-success-soft border border-success/25 px-4 py-2.5 text-sm text-success flex items-center gap-2">
          <Check className="w-4 h-4" />
          {statusMsg}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-danger-soft border border-danger/25 px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      )}

      {section === "profile" && (
        <form onSubmit={saveProfile} className="bg-surface border border-border rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-ink">Ficha Cadastral, Contatos e Resgate</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Nome</label>
              <input
                type="text"
                required
                value={formProfile.name}
                onChange={(e) => setFormProfile({ ...formProfile, name: e.target.value })}
                className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Raça / Porte</label>
              <input
                type="text"
                value={formProfile.breed}
                onChange={(e) => setFormProfile({ ...formProfile, breed: e.target.value })}
                className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Data de nascimento</label>
              <input
                type="date"
                value={formProfile.birth_date}
                onChange={(e) => setFormProfile({ ...formProfile, birth_date: e.target.value })}
                className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Alergias / restrições</label>
            <input
              type="text"
              value={formProfile.allergies}
              onChange={(e) => setFormProfile({ ...formProfile, allergies: e.target.value })}
              placeholder="Opcional"
              className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Veterinário(a) responsável</label>
              <input
                type="text"
                value={formProfile.vet_name}
                onChange={(e) => setFormProfile({ ...formProfile, vet_name: e.target.value })}
                placeholder="Nome do vet / neurologista"
                className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Telefone / WhatsApp Vet</label>
              <input
                type="text"
                value={formProfile.vet_phone}
                onChange={(e) => setFormProfile({ ...formProfile, vet_phone: e.target.value })}
                placeholder="(11) 99999-9999"
                className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Clínica 24h</label>
              <input
                type="text"
                value={formProfile.clinic_24h_name}
                onChange={(e) => setFormProfile({ ...formProfile, clinic_24h_name: e.target.value })}
                placeholder="Nome da clínica 24h"
                className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">Telefone Clínica 24h</label>
              <input
                type="text"
                value={formProfile.clinic_24h_phone}
                onChange={(e) => setFormProfile({ ...formProfile, clinic_24h_phone: e.target.value })}
                placeholder="(11) 3333-4444"
                className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">
              Protocolo de resgate em crise (visível para toda a família na tela inicial)
            </label>
            <textarea
              rows={3}
              value={formProfile.rescue_protocol}
              onChange={(e) => setFormProfile({ ...formProfile, rescue_protocol: e.target.value })}
              placeholder="Ex.: Se a crise durar mais de 3 minutos ou houver 2 crises seguidas, aplicar medicação X conforme orientação..."
              className="w-full rounded-xl border border-border px-3 py-2 text-sm text-ink"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-5 py-2.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Salvar Ficha
            </button>
          </div>
        </form>
      )}

      {section === "meds" && (
        <div className="space-y-4">
          <form onSubmit={addMedication} className="bg-surface border border-border rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">Adicionar Medicação Contínua</h2>
              <PrescriptionScanner
                onError={(msg) => setError(msg)}
                onSaved={async (count) => {
                  onUpdated();
                  await loadAdminData();
                  flash(`${count} medicamento(s) salvo(s) com sucesso.`);
                }}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newMed.name}
                onChange={(e) => setNewMed({ ...newMed, name: e.target.value })}
                placeholder="Nome (ex.: Fenobarbital)"
                className="rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
              <input
                type="text"
                required
                value={newMed.dosage}
                onChange={(e) => setNewMed({ ...newMed, dosage: e.target.value })}
                placeholder="Dose (ex.: 50 mg)"
                className="rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
              <input
                type="date"
                required
                value={newMed.started_at}
                onChange={(e) => setNewMed({ ...newMed, started_at: e.target.value })}
                className="rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={newMed.schedule_text}
                onChange={(e) => setNewMed({ ...newMed, schedule_text: e.target.value })}
                placeholder="Horários (ex.: 12/12h — 08:00 e 20:00)"
                className="rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
              <input
                type="text"
                value={newMed.notes}
                onChange={(e) => setNewMed({ ...newMed, notes: e.target.value })}
                placeholder="Observações (ex.: dar após comer)"
                className="rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-4 py-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Cadastrar Medicação
              </button>
            </div>
          </form>

          <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-ink">Medicações Cadastradas & Ajustes de Dose</h2>
            {meds.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhuma medicação cadastrada.</p>
            ) : (
              <div className="space-y-3">
                {meds.map((m) => (
                  <div key={m.id} className="rounded-xl border border-border p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-sm text-ink">{m.name}</span>{" "}
                        <span className="font-mono text-xs font-semibold text-primary bg-primary-soft px-2 py-0.5 rounded">
                          {m.dosage}
                        </span>
                        {m.active === 0 && (
                          <span className="ml-2 text-xs font-medium text-ink-muted">(Suspensa)</span>
                        )}
                        {m.schedule_text && (
                          <p className="text-xs text-ink-muted mt-0.5">{m.schedule_text}</p>
                        )}
                        <p className="text-xs text-ink-muted/80">Início: {formatDate(m.started_at)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustingId(adjustingId === m.id ? null : m.id);
                          setAdjustForm({
                            change_type: "ajuste",
                            new_dosage: m.dosage,
                            schedule_text: m.schedule_text,
                            reason: "",
                            changed_at: toLocalDateInput(),
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
                      >
                        Registrar Ajuste / Suspensão
                      </button>
                    </div>

                    {adjustingId === m.id && (
                      <form
                        onSubmit={(e) => submitAdjustment(e, m.id)}
                        className="pt-2.5 border-t border-border grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                      >
                        <select
                          value={adjustForm.change_type}
                          onChange={(e) =>
                            setAdjustForm({
                              ...adjustForm,
                              change_type: e.target.value as typeof adjustForm.change_type,
                            })
                          }
                          className="rounded-xl border border-border px-3 py-2 text-xs text-ink"
                        >
                          <option value="aumento">Aumento de dose</option>
                          <option value="reducao">Redução de dose</option>
                          <option value="ajuste">Ajuste de horário/dose</option>
                          <option value="troca">Troca</option>
                          <option value="suspensao">Suspensão</option>
                        </select>
                        <input
                          type="text"
                          value={adjustForm.new_dosage}
                          onChange={(e) => setAdjustForm({ ...adjustForm, new_dosage: e.target.value })}
                          placeholder="Nova dose"
                          disabled={adjustForm.change_type === "suspensao"}
                          className="rounded-xl border border-border px-3 py-2 text-xs text-ink disabled:opacity-50"
                        />
                        <input
                          type="date"
                          required
                          value={adjustForm.changed_at}
                          onChange={(e) => setAdjustForm({ ...adjustForm, changed_at: e.target.value })}
                          className="rounded-xl border border-border px-3 py-2 text-xs text-ink"
                        />
                        <input
                          type="text"
                          value={adjustForm.reason}
                          onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                          placeholder="Motivo (opcional)"
                          className="sm:col-span-3 rounded-xl border border-border px-3 py-2 text-xs text-ink"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-primary text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                        >
                          Salvar Ajuste
                        </button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === "users" && (
        <div className="space-y-4">
          <form onSubmit={addUser} className="bg-surface border border-border rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-primary" />
              Adicionar Familiar
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                placeholder="Nome do familiar"
                className="sm:col-span-2 rounded-xl border border-border px-3 py-2 text-sm text-ink"
              />
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4,6}"
                maxLength={6}
                required
                value={newUser.pin}
                onChange={(e) => setNewUser({ ...newUser, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                placeholder="PIN (4-6 dígitos)"
                className="rounded-xl border border-border px-3 py-2 text-sm font-mono text-ink"
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                className="rounded-xl border border-border px-3 py-2 text-sm text-ink"
              >
                <option value="family">Familiar (Editor)</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-4 py-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Criar Acesso
              </button>
            </div>
          </form>

          <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold text-ink">Membros Cadastrados</h2>
            <div className="divide-y divide-border">
              {users.map((u) => (
                <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold text-sm ${u.active === 0 ? "line-through text-ink-muted" : "text-ink"}`}>
                      {u.name}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-muted text-xs font-medium text-ink">
                      {u.role === "admin" && <ShieldCheck className="w-3.5 h-3.5 text-primary" />}
                      {u.role === "admin" ? "Admin" : "Familiar"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {resetPinId === u.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={resetPinVal}
                          onChange={(e) => setResetPinVal(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          placeholder="Novo PIN"
                          className="w-24 rounded-lg border border-border px-2.5 py-1 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { pin: resetPinVal }, "PIN redefinido.")}
                          className="px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetPinId(null);
                            setResetPinVal("");
                          }}
                          className="px-2 py-1 rounded-lg border border-border text-xs cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setResetPinId(u.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-surface-muted cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Trocar PIN
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        updateUser(
                          u.id,
                          { role: u.role === "admin" ? "family" : "admin" },
                          "Perfil atualizado."
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-surface-muted cursor-pointer"
                    >
                      {u.role === "admin" ? "Tornar Familiar" : "Tornar Admin"}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateUser(
                          u.id,
                          { active: u.active === 1 ? false : true },
                          u.active === 1 ? "Acesso desativado." : "Acesso reativado."
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-surface-muted cursor-pointer"
                    >
                      {u.active === 1 ? "Desativar" : "Reativar"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === "backup" && (
        <div className="bg-surface border border-border rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-ink">Exportar Cópia dos Dados</h2>
          <p className="text-sm text-ink-muted">
            Baixe os dados completos do banco em JSON ou a planilha de crises em CSV para guardar no seu computador ou enviar.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void downloadJsonBackup()}
              className="inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-4 py-2.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Baixar Backup Completo (JSON)
            </button>
            <button
              type="button"
              onClick={() => void downloadCsvSeizures()}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-ink text-sm font-semibold px-4 py-2.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Exportar Crises (CSV)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
