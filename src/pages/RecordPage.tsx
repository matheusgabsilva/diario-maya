import { useEffect, useState } from "react";
import { Scale, Pill, Stethoscope, Plus, ExternalLink, Trash2 } from "lucide-react";
import { apiFetch } from "../lib/api.ts";
import {
  CHANGE_TYPE_LABELS,
  EXAM_KIND_LABELS,
  formatDate,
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
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Pill className="w-4 h-4 text-primary" />
            Medicações Contínuas Ativas
          </h2>
          {loading ? (
            <div className="h-24 rounded-xl bg-surface-muted animate-pulse" />
          ) : activeMeds.length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhuma medicação contínua ativa.</p>
          ) : (
            <ul className="space-y-2.5">
              {activeMeds.map((m) => (
                <li key={m.id} className="rounded-xl border border-border px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-ink">{m.name}</span>
                    <span className="font-mono text-xs font-semibold text-primary bg-primary-soft px-2 py-0.5 rounded-md">
                      {m.dosage}
                    </span>
                  </div>
                  {m.schedule_text && <p className="text-xs text-ink-muted mt-1">{m.schedule_text}</p>}
                  <p className="text-xs text-ink-muted/80 mt-0.5">Desde {formatDate(m.started_at)}</p>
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
              Alterações cadastradas no Admin aparecerão aqui para cruzar com as crises.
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
                    {ex.file_url && (
                      <a
                        href={ex.file_url}
                        target="_blank"
                        rel="noreferrer"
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
