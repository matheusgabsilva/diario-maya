import type { DurationBucket, ExamKind, MedicationChangeType, Seizure, SeizureType } from "../types.ts";

export const DURATION_BUCKETS: DurationBucket[] = ["< 1 min", "1-2 min", "2-5 min", "> 5 min"];

export const SEIZURE_TYPE_LABELS: Record<SeizureType, string> = {
  generalizada: "Generalizada (tônico-clônica)",
  focal: "Focal / Parcial",
  atipica: "Ausência / Atípica",
};

export const SEIZURE_TYPE_DESCRIPTIONS: Record<SeizureType, string> = {
  generalizada:
    "Afeta o corpo inteiro. Normalmente a Maya cai de lado, fica rígida e depois faz movimentos de pedalada, podendo babar, chorar ou soltar xixi/cocô, sem responder quando chamada.",
  focal:
    'Afeta apenas uma parte do corpo, como tremor no rosto, orelha, boca ("mastigando o ar") ou em uma pata. Costuma ocorrer com ela acordada ou parcialmente consciente.',
  atipica:
    'Episódio breve e fora do padrão clássico: pode parecer "desligada" olhando para o nada, perder o equilíbrio de repente ou apresentar movimentos incomuns sem rigidez nem pedalada.',
};

export const EXAM_KIND_LABELS: Record<ExamKind, string> = {
  consulta: "Consulta",
  exame_sangue: "Exame de Sangue",
  dosagem_serica: "Dosagem Sérica",
  imagem: "Exame de Imagem",
  outro: "Outro",
};

export const CHANGE_TYPE_LABELS: Record<MedicationChangeType, string> = {
  inicio: "Início",
  aumento: "Aumento de dose",
  reducao: "Redução de dose",
  troca: "Troca",
  suspensao: "Suspensão",
  ajuste: "Ajuste",
};

export const OBSERVED_SIGNS_OPTIONS = [
  "Perda de consciência",
  "Salivação / espuma",
  "Rigidez muscular",
  "Movimento de pedalada",
  "Urina (xixi)",
  "Fezes (cocô)",
  "Vocalização (choro/latido)",
  "Tremor facial / orelha",
];

export const TRIGGER_OPTIONS = [
  "Dormindo",
  "Acordando",
  "Inquietação / grude",
  "Barulho / fogos",
  "Estresse / visita",
  "Calor excessivo",
  "Vômito antes",
  "Atraso na medicação",
];

export function toLocalDateTimeInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function toLocalDateInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatDate(isoOrYmd: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)) {
    const [y, m, d] = isoOrYmd.split("-");
    return `${d}/${m}/${y}`;
  }
  const d = new Date(isoOrYmd);
  if (Number.isNaN(d.getTime())) return isoOrYmd;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function phoneHref(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "#";
}

export function whatsappHref(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "#";
  const withCountry = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}`;
}

export function safeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function exportSeizuresToCsv(seizures: Seizure[]): string {
  const headers = [
    "ID",
    "Data/Hora",
    "Faixa de Duração",
    "Duração (min)",
    "Tipo",
    "Sinais",
    "Gatilhos",
    "Pré-crise",
    "Pós-crise",
    "Recuperação (min)",
    "Resgate Aplicado",
    "Detalhes Resgate",
    "Link Vídeo",
    "Observações",
    "Registrado Por",
  ];

  const escapeCsv = (val: unknown) => {
    let str = val === null || val === undefined ? "" : String(val);
    // Neutraliza injeção de fórmulas em planilhas (Excel / Google Sheets)
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const rows = seizures.map((s) =>
    [
      s.id,
      formatDateTime(s.occurred_at),
      s.duration_bucket,
      s.duration_minutes ?? "",
      SEIZURE_TYPE_LABELS[s.seizure_type],
      s.signs.join("; "),
      s.triggers.join("; "),
      s.pre_ictal,
      s.post_ictal,
      s.recovery_minutes ?? "",
      s.rescue_given ? "Sim" : "Não",
      s.rescue_details,
      s.video_url,
      s.notes,
      s.recorded_by_name,
    ]
      .map(escapeCsv)
      .join(",")
  );

  return "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
}
