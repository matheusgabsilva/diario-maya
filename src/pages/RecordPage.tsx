import { useEffect, useRef, useState } from "react";
import { Scale, Pill, Stethoscope, Plus, ExternalLink, Trash2, Sparkles, Check, X } from "lucide-react";
import { apiFetch } from "../lib/api.ts";
import {
  CHANGE_TYPE_LABELS,
  EXAM_KIND_LABELS,
  formatDate,
  safeExternalUrl,
  toLocalDateInput,
} from "../lib/format.ts";
import type {
  ExamKind,
  ExamRecord,
  Medication,
  MedicationChange,
  PetProfile,
  User,
  WeightLog,
} from "../types.ts";

interface ScannedMedDraft {
  checked: boolean;
  name: string;
  dosage: string;
  schedule_text: string;
  notes: string;
}

interface RecordPageProps {
  user: User;
  profile: PetProfile | null;
  onChanged: () => void;
}

export function RecordPage({ user, profile, onChanged }: RecordPageProps) {
  const [medications, setMedications] = useState<Medication[]>([]);
  const [changes, setChanges] = useState<MedicationChange[]>([]);
  const [weights, setWeights] = useState<WeightLog[]>([]);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // Medicação form & scanner
  const [showMedForm, setShowMedForm] = useState(false);
  const [newMed, setNewMed] = useState({
    name: "",
    dosage: "",
    schedule_text: "",
    notes: "",
    started_at: toLocalDateInput(),
    reason: "",
  });
  const [savingMed, setSavingMed] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanDrafts, setScanDrafts] = useState<ScannedMedDraft[] | null>(null);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [adjustingId, setAdjustingId] = useState<number | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    change_type: "ajuste" as "aumento" | "reducao" | "troca" | "suspensao" | "ajuste",
    new_dosage: "",
    schedule_text: "",
    reason: "",
    changed_at: toLocalDateInput(),
  });

  // Peso form
  const [weightKg, setWeightKg] = useState("");
  const [weightDate, setWeightDate] = useState(toLocalDateInput());
  const [weightNotes, setWeightNotes] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);

  // Exame form
  const [examDate, setExamDate] = useState(toLocalDateInput());
  const [examKind, setExamKind] = useState<ExamKind>("consulta");
  const [examTitle, setExamTitle] = useState("");
  const [examNotes, setExamNotes] = useState("");
  const [examUrl, setExamUrl] = useState("");
  const [savingExam, setSavingExam] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError("");
    try {
      const [medRes, wRes, exRes] = await Promise.all([
        apiFetch<{ medications: Medication[]; changes: MedicationChange[] }>("/api/medications"),
        apiFetch<{ weights: WeightLog[] }>("/api/weights"),
        apiFetch<{ exams: ExamRecord[] }>("/api/exams"),
      ]);
      setMedications(medRes.medications);
      setChanges(medRes.changes);
      setWeights(wRes.weights);
      setExams(exRes.exams);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar ficha.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  function flash(msg: string) {
    setError("");
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 3500);
  }

  async function handleAddMedication(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSavingMed(true);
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
      setShowMedForm(false);
      onChanged();
      await loadAll();
      flash("Medicação adicionada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao adicionar medicação.");
    } finally {
      setSavingMed(false);
    }
  }

  async function handleScanFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError("");
    setScanning(true);
    setScanDrafts(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/medications/scan", {
        method: "POST",
        body: formData,
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => ({}))) as {
        medications?: Array<{ name: string; dosage: string; schedule_text: string; notes: string }>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "Não foi possível ler a receita.");
      }
      const meds = json.medications ?? [];
      if (meds.length === 0) {
        setError("Nenhum medicamento legível foi encontrado nessa imagem/PDF. Tente uma foto mais nítida ou adicione manualmente.");
        return;
      }
      setScanDrafts(meds.map((m) => ({ ...m, checked: true })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao analisar receita.");
    } finally {
      setScanning(false);
    }
  }

  async function handleSaveScanDrafts() {
    if (!scanDrafts) return;
    const selected = scanDrafts.filter((d) => d.checked && d.name.trim());
    if (selected.length === 0) {
      setError("Selecione pelo menos um medicamento para salvar.");
      return;
    }

    setError("");
    setSavingDrafts(true);
    try {
      const today = toLocalDateInput();
      for (const item of selected) {
        await apiFetch("/api/medications", {
          method: "POST",
          body: JSON.stringify({
            name: item.name.trim(),
            dosage: item.dosage.trim() || "Conforme receita",
            schedule_text: item.schedule_text.trim(),
            notes: item.notes.trim(),
            started_at: today,
            reason: "Importado via leitura de receita (IA)",
          }),
        });
      }
      setScanDrafts(null);
      onChanged();
      await loadAll();
      flash(`${selected.length} medicamento(s) salvo(s) com sucesso.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar medicamentos.");
    } finally {
      setSavingDrafts(false);
    }
  }

  async function handleAdjustMedication(e: React.FormEvent, medId: number) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch(`/api/medications/${medId}/adjust`, {
        method: "POST",
        body: JSON.stringify(adjustForm),
      });
      setAdjustingId(null);
      onChanged();
      await loadAll();
      flash("Ajuste de medicação registrado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao registrar ajuste.");
    }
  }

  async function handleAddWeight(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSavingWeight(true);
    try {
      await apiFetch("/api/weights", {
        method: "POST",
        body: JSON.stringify({
          weight_kg: Number(weightKg.replace(",", ".")),
          measured_at: weightDate,
          notes: weightNotes,
        }),
      });
      setWeightKg("");
      setWeightNotes("");
      onChanged();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar peso.");
    } finally {
      setSavingWeight(false);
    }
  }

  async function handleDeleteWeight(id: number) {
    if (!window.confirm("Excluir este registro de peso?")) return;
    await apiFetch(`/api/weights/${id}`, { method: "DELETE" });
    onChanged();
    await loadAll();
  }

  async function handleAddExam(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSavingExam(true);
    try {
      await apiFetch("/api/exams", {
        method: "POST",
        body: JSON.stringify({
          event_date: examDate,
          kind: examKind,
          title: examTitle,
          vet_notes: examNotes,
          file_url: examUrl,
        }),
      });
      setExamTitle("");
      setExamNotes("");
      setExamUrl("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar exame/consulta.");
    } finally {
      setSavingExam(false);
    }
  }

  async function handleDeleteExam(id: number) {
    if (!window.confirm("Excluir este registro de exame/consulta?")) return;
    await apiFetch(`/api/exams/${id}`, { method: "DELETE" });
    await loadAll();
  }

  const activeMeds = medications.filter((m) => m.active === 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Ficha Clínica e Tratamento</h1>
        <p className="text-sm text-ink-muted">
          Dados base, controle de peso, histórico de medicações e exames
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-success-soft border border-success/25 px-4 py-2.5 text-sm text-success flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          {statusMsg}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-danger-soft border border-danger/25 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Ficha Base */}
      {profile && (
        <section className="bg-surface border border-border rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-xs text-ink-muted">Nome</div>
            <div className="font-semibold text-ink">{profile.name}</div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Raça / Porte</div>
            <div className="font-semibold text-ink">{profile.breed || "Não informado"}</div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Nascimento</div>
            <div className="font-semibold text-ink">
              {profile.birth_date ? formatDate(profile.birth_date) : "Não informado"}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">Alergias / Restrições</div>
            <div className="font-semibold text-ink">{profile.allergies || "Nenhuma registrada"}</div>
          </div>
        </section>
      )}

      {/* Medicações e Linha do Tempo de Ajustes */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-border rounded-2xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Pill className="w-4 h-4 text-primary" />
              Medicações Contínuas Ativas
            </h2>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => void handleScanFile(e)}
              />
              <button
                type="button"
                disabled={scanning}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft hover:bg-primary/15 disabled:opacity-60 text-primary text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {scanning ? "Lendo receita..." : "Ler receita (IA)"}
              </button>
              <button
                type="button"
                onClick={() => setShowMedForm((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </button>
            </div>
          </div>

          {scanDrafts && (
            <div className="rounded-xl border border-primary/30 bg-primary-soft/40 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-primary">Revise os medicamentos encontrados</div>
                  <p className="text-[11px] text-ink-muted">
                    Confira nome, dose e horário contra a receita original antes de salvar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setScanDrafts(null)}
                  aria-label="Descartar leitura"
                  className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2">
                {scanDrafts.map((draft, idx) => (
                  <div key={idx} className="rounded-lg bg-surface border border-border p-2.5 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.checked}
                        onChange={(e) =>
                          setScanDrafts((prev) =>
                            prev ? prev.map((it, i) => (i === idx ? { ...it, checked: e.target.checked } : it)) : prev
                          )
                        }
                        className="w-4 h-4 rounded"
                      />
                      Incluir este medicamento
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) =>
                          setScanDrafts((prev) =>
                            prev ? prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it)) : prev
                          )
                        }
                        placeholder="Nome"
                        className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                      />
                      <input
                        type="text"
                        value={draft.dosage}
                        onChange={(e) =>
                          setScanDrafts((prev) =>
                            prev ? prev.map((it, i) => (i === idx ? { ...it, dosage: e.target.value } : it)) : prev
                          )
                        }
                        placeholder="Dose"
                        className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                      />
                      <input
                        type="text"
                        value={draft.schedule_text}
                        onChange={(e) =>
                          setScanDrafts((prev) =>
                            prev ? prev.map((it, i) => (i === idx ? { ...it, schedule_text: e.target.value } : it)) : prev
                          )
                        }
                        placeholder="Horários / frequência"
                        className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                      />
                      <input
                        type="text"
                        value={draft.notes}
                        onChange={(e) =>
                          setScanDrafts((prev) =>
                            prev ? prev.map((it, i) => (i === idx ? { ...it, notes: e.target.value } : it)) : prev
                          )
                        }
                        placeholder="Observações"
                        className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setScanDrafts(null)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-ink cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingDrafts}
                  onClick={() => void handleSaveScanDrafts()}
                  className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingDrafts ? "Salvando..." : "Salvar selecionadas"}
                </button>
              </div>
            </div>
          )}

          {showMedForm && (
            <form onSubmit={handleAddMedication} className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newMed.name}
                  onChange={(e) => setNewMed({ ...newMed, name: e.target.value })}
                  placeholder="Nome (ex.: Fenobarbital)"
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
                />
                <input
                  type="text"
                  required
                  value={newMed.dosage}
                  onChange={(e) => setNewMed({ ...newMed, dosage: e.target.value })}
                  placeholder="Dose (ex.: 50 mg)"
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
                />
                <input
                  type="text"
                  value={newMed.schedule_text}
                  onChange={(e) => setNewMed({ ...newMed, schedule_text: e.target.value })}
                  placeholder="Horários (ex.: 12/12h)"
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
                />
                <input
                  type="date"
                  required
                  value={newMed.started_at}
                  onChange={(e) => setNewMed({ ...newMed, started_at: e.target.value })}
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
                />
              </div>
              <input
                type="text"
                value={newMed.notes}
                onChange={(e) => setNewMed({ ...newMed, notes: e.target.value })}
                placeholder="Observações (ex.: dar após comer)"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMedForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-ink cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingMed}
                  className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingMed ? "Salvando..." : "Salvar Medicação"}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="h-24 rounded-xl bg-surface-muted animate-pulse" />
          ) : activeMeds.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Nenhuma medicação contínua ativa. Use <strong>Adicionar</strong> ou <strong>Ler receita (IA)</strong> acima.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {activeMeds.map((m) => (
                <li key={m.id} className="rounded-xl border border-border px-3.5 py-2.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-ink">{m.name}</span>
                        <span className="font-mono text-xs font-semibold text-primary bg-primary-soft px-2 py-0.5 rounded-md">
                          {m.dosage}
                        </span>
                      </div>
                      {m.schedule_text && <p className="text-xs text-ink-muted mt-1">{m.schedule_text}</p>}
                      {m.notes && <p className="text-xs text-ink-muted/90">{m.notes}</p>}
                      <p className="text-xs text-ink-muted/80 mt-0.5">Desde {formatDate(m.started_at)}</p>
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
                      className="px-2.5 py-1 rounded-lg border border-border text-[11px] font-semibold text-ink hover:bg-surface-muted shrink-0 cursor-pointer"
                    >
                      Ajustar
                    </button>
                  </div>

                  {adjustingId === m.id && (
                    <form
                      onSubmit={(e) => void handleAdjustMedication(e, m.id)}
                      className="pt-2 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-2"
                    >
                      <select
                        value={adjustForm.change_type}
                        onChange={(e) =>
                          setAdjustForm({
                            ...adjustForm,
                            change_type: e.target.value as typeof adjustForm.change_type,
                          })
                        }
                        className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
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
                        className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink disabled:opacity-50"
                      />
                      <input
                        type="date"
                        required
                        value={adjustForm.changed_at}
                        onChange={(e) => setAdjustForm({ ...adjustForm, changed_at: e.target.value })}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
                      />
                      <input
                        type="text"
                        value={adjustForm.reason}
                        onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                        placeholder="Motivo (opcional)"
                        className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
                      />
                      <div className="sm:col-span-2 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setAdjustingId(null)}
                          className="px-2.5 py-1 rounded-lg border border-border text-xs cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="px-3 py-1 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer"
                        >
                          Salvar Ajuste
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-surface border border-border rounded-2xl p-5 space-y-3.5">
          <h2 className="text-base font-bold text-ink">Linha do Tempo de Ajustes de Dose</h2>
          {loading ? (
            <div className="h-24 rounded-xl bg-surface-muted animate-pulse" />
          ) : changes.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Alterações cadastradas aparecerão aqui para cruzar com as crises.
            </p>
          ) : (
            <ul className="divide-y divide-border max-h-72 overflow-y-auto pr-1">
              {changes.map((ch) => (
                <li key={ch.id} className="py-2.5 first:pt-0 last:pb-0 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">
                      {ch.medication_name} · {CHANGE_TYPE_LABELS[ch.change_type]}
                    </span>
                    <span className="font-mono text-xs text-ink-muted">{formatDate(ch.changed_at)}</span>
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {ch.previous_dosage ? `${ch.previous_dosage} → ` : ""}
                    <strong className="text-ink">{ch.new_dosage}</strong>
                    {ch.reason ? ` · ${ch.reason}` : ""}
                  </p>
                  <p className="text-[11px] text-ink-muted/80 mt-0.5">por {ch.recorded_by_name}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Controle de Peso */}
      <section className="bg-surface border border-border rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Scale className="w-4 h-4 text-primary" />
            Histórico de Peso
          </h2>
          {weights[0] && (
            <span className="font-mono text-sm font-bold text-primary tabular-nums">
              Atual: {weights[0].weight_kg.toFixed(1)} kg
            </span>
          )}
        </div>

        <form onSubmit={handleAddWeight} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="number"
            step="0.1"
            min="0.5"
            max="150"
            required
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            placeholder="Peso (kg)"
            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm font-mono text-ink"
          />
          <input
            type="date"
            required
            value={weightDate}
            onChange={(e) => setWeightDate(e.target.value)}
            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
          />
          <input
            type="text"
            value={weightNotes}
            onChange={(e) => setWeightNotes(e.target.value)}
            placeholder="Observação (opcional)"
            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
          />
          <button
            type="submit"
            disabled={savingWeight}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-4 py-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Registrar Peso
          </button>
        </form>

        {weights.length > 0 && (
          <div className="divide-y divide-border">
            {weights.slice(0, 10).map((w) => {
              const canDel = user.role === "admin" || w.recorded_by_id === user.id;
              return (
                <div key={w.id} className="py-2 flex items-center justify-between text-sm">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono font-semibold text-ink tabular-nums">
                      {w.weight_kg.toFixed(1)} kg
                    </span>
                    <span className="font-mono text-xs text-ink-muted">{formatDate(w.measured_at)}</span>
                    {w.notes && <span className="text-xs text-ink-muted">{w.notes}</span>}
                    <span className="text-xs text-ink-muted/80">por {w.recorded_by_name}</span>
                  </div>
                  {canDel && (
                    <button
                      type="button"
                      onClick={() => handleDeleteWeight(w.id)}
                      aria-label="Excluir pesagem"
                      className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Consultas e Exames */}
      <section className="bg-surface border border-border rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-bold text-ink flex items-center gap-2">
          <Stethoscope className="w-4 h-4 text-primary" />
          Consultas e Exames
        </h2>

        <form onSubmit={handleAddExam} className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="date"
              required
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
            <select
              value={examKind}
              onChange={(e) => setExamKind(e.target.value as ExamKind)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            >
              {(Object.keys(EXAM_KIND_LABELS) as ExamKind[]).map((k) => (
                <option key={k} value={k}>
                  {EXAM_KIND_LABELS[k]}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="Título (ex.: Dosagem Fenobarbital)"
              className="sm:col-span-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={examNotes}
              onChange={(e) => setExamNotes(e.target.value)}
              placeholder="Resultado ou conduta do veterinário"
              className="sm:col-span-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
            <input
              type="url"
              value={examUrl}
              onChange={(e) => setExamUrl(e.target.value)}
              placeholder="Link do laudo/PDF (opcional)"
              className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingExam}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-4 py-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Adicionar Exame / Consulta
            </button>
          </div>
        </form>

        {exams.length === 0 ? (
          <p className="text-sm text-ink-muted">Nenhum exame ou consulta registrado ainda.</p>
        ) : (
          <div className="divide-y divide-border">
            {exams.map((ex) => {
              const canDel = user.role === "admin" || ex.recorded_by_id === user.id;
              return (
                <div key={ex.id} className="py-3 flex items-start justify-between gap-3 text-sm">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-ink-muted">{formatDate(ex.event_date)}</span>
                      <span className="px-2 py-0.5 rounded-md bg-surface-muted text-xs font-medium text-ink">
                        {EXAM_KIND_LABELS[ex.kind]}
                      </span>
                      <span className="font-semibold text-ink">{ex.title}</span>
                    </div>
                    {ex.vet_notes && <p className="text-ink-muted">{ex.vet_notes}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {safeExternalUrl(ex.file_url) && (
                      <a
                        href={safeExternalUrl(ex.file_url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary-soft text-primary text-xs font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Laudo
                      </a>
                    )}
                    {canDel && (
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(ex.id)}
                        aria-label="Excluir exame"
                        className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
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
