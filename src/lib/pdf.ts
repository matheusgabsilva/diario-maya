import { jsPDF } from "jspdf";
import {
  CHANGE_TYPE_LABELS,
  EXAM_KIND_LABELS,
  SEIZURE_TYPE_LABELS,
  formatDate,
  formatDateTime,
  toLocalDateInput,
} from "./format.ts";
import { computeSeizurePatterns, type MonthlyChartBucket } from "./patterns.ts";
import type { ReportData } from "../types.ts";

const INK = [36, 26, 20] as const;       // #241A14
const MUTED = [103, 85, 72] as const;    // #675548
const BORDER = [231, 218, 201] as const; // #E7DAC9
const PRIMARY = [166, 82, 38] as const;  // #A65226
const DANGER = [180, 35, 24] as const;   // #B42318
const WARNING = [180, 83, 9] as const;   // #B45309
const SOFT = [249, 237, 228] as const;   // #F9EDE4

function pdfSafeText(text: string): string {
  return text
    .replace(/→/g, "->")
    .replace(/←/g, "<-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/…/g, "...")
    // Mantém caracteres imprimíveis ASCII e Latin-1 (acentos pt-BR) + travessão/meia-risca suportados pelo WinAnsi
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2022]/g, "");
}

export function downloadReportPdf(
  report: ReportData,
  monthlyChart: MonthlyChartBucket[],
  options: { includeWeights: boolean; includeExams: boolean }
): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  function ensureSpace(needed: number) {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  }

  function writeText(
    text: string | string[],
    tx: number,
    ty: number,
    options?: { align?: "left" | "center" | "right" }
  ) {
    const safe = Array.isArray(text) ? text.map(pdfSafeText) : pdfSafeText(text);
    doc.text(safe, tx, ty, options);
  }

  function splitSafe(text: string, maxW: number): string[] {
    return doc.splitTextToSize(pdfSafeText(text), maxW) as string[];
  }

  function sectionTitle(text: string) {
    ensureSpace(12);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    writeText(text.toUpperCase(), margin, y);
    y += 4;
  }

  // Cabeçalho
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...INK);
  writeText(`Prontuário de Acompanhamento — ${report.profile.name}`, margin, y + 4);

  const headerWeight = report.latestWeight ?? report.weights[0];
  const metaParts = [
    report.profile.breed,
    report.profile.birth_date ? `Nasc.: ${formatDate(report.profile.birth_date)}` : "",
    headerWeight ? `Último peso: ${headerWeight.weight_kg.toFixed(1)} kg` : "",
  ].filter(Boolean);
  if (metaParts.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...MUTED);
    writeText(metaParts.join(" · "), margin, y + 10);
  }

  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  const periodLine = `Período: ${report.period.from ? formatDate(report.period.from) : "Início"} até ${report.period.to ? formatDate(report.period.to) : "Hoje"}`;
  writeText(periodLine, pageWidth - margin, y + 2, { align: "right" });
  writeText(`Gerado em: ${formatDateTime(report.generatedAt)}`, pageWidth - margin, y + 6, { align: "right" });
  if (report.profile.vet_name) {
    writeText(`Veterinário: ${report.profile.vet_name}`, pageWidth - margin, y + 10, { align: "right" });
  }

  y += 14;
  if (report.profile.allergies) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...DANGER);
    const allergyLines = splitSafe(`Alergias / restrições: ${report.profile.allergies}`, contentWidth);
    writeText(allergyLines, margin, y);
    y += allergyLines.length * 4 + 1;
  }

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Resumo do período
  sectionTitle("Resumo do Período");
  const kpiGap = 3;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 16;
  const kpis = [
    { label: "Total de crises", value: String(report.summary.totalSeizures) },
    {
      label: "Duração média",
      value: report.summary.avgDurationMin !== null ? `${report.summary.avgDurationMin} min` : "—",
    },
    {
      label: "Intervalo médio",
      value: report.summary.avgIntervalDays !== null ? `${report.summary.avgIntervalDays} d` : "—",
    },
    {
      label: "Alertas (>5m / cluster)",
      value: `${report.summary.prolongedCount} / ${report.summary.clusterCount}`,
    },
  ];
  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(x, y, kpiW, kpiH, 2.5, 2.5, "S");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    writeText(kpi.label, x + 3, y + 5.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...INK);
    writeText(kpi.value, x + 3, y + 12.2);
  });
  y += kpiH + 7;

  // Gráfico mensal cruzado com ajustes de medicação
  if (monthlyChart.length > 0) {
    sectionTitle("Frequência Mensal x Ajustes de Dose");
    const boxH = 42;
    ensureSpace(boxH + 4);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(margin, y, contentWidth, boxH, 2.5, 2.5, "S");

    const maxCount = Math.max(...monthlyChart.map((b) => b.count), 1);
    const barSlot = contentWidth / monthlyChart.length;
    const barW = Math.min(16, barSlot * 0.55);
    const maxBarH = 20;
    const baseLineY = y + boxH - 8;

    monthlyChart.forEach((b, idx) => {
      const barH = Math.max(3, (b.count / maxCount) * maxBarH);
      const bx = margin + idx * barSlot + (barSlot - barW) / 2;
      const by = baseLineY - barH;
      const color: readonly [number, number, number] = b.prolonged > 0 ? DANGER : PRIMARY;
      doc.setFillColor(...color);
      doc.roundedRect(bx, by, barW, barH, 1.5, 1.5, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      writeText(String(b.count), bx + barW / 2, by - 1.8, { align: "center" });

      if (b.changes.length > 0) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.8);
        doc.setTextColor(...WARNING);
        writeText(`${b.changes.length} aj.`, bx + barW / 2, by - 5.2, { align: "center" });
      }

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      writeText(b.label, bx + barW / 2, baseLineY + 4.5, { align: "center" });
    });

    y += boxH + 7;
  }

  // Padrões observados (Gatilhos e Horários)
  if (report.seizures.length > 0) {
    const patterns = computeSeizurePatterns(report.seizures);
    sectionTitle("Padrões Observados no Período");
    ensureSpace(18);
    const halfW = (contentWidth - 3) / 2;
    const patH = 17;
    doc.setDrawColor(...BORDER);
    doc.roundedRect(margin, y, halfW, patH, 2, 2, "S");
    doc.roundedRect(margin + halfW + 3, y, halfW, patH, 2, 2, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    writeText("Principais gatilhos:", margin + 3, y + 4.8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...INK);
    const trigText =
      patterns.topTriggers.length > 0
        ? patterns.topTriggers.map((t) => `${t.name} (${t.count}x)`).join(" · ")
        : "Nenhum gatilho marcado";
    writeText(splitSafe(trigText, halfW - 6).slice(0, 2), margin + 3, y + 9.2);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    writeText("Período do dia:", margin + halfW + 6, y + 4.8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...INK);
    const periodText = patterns.timeOfDay.map((p) => `${p.label}: ${p.count} (${p.pct}%)`).join(" · ");
    writeText(splitSafe(periodText, halfW - 6).slice(0, 2), margin + halfW + 6, y + 9.2);

    y += patH + 6;
  }

  // Medicações contínuas
  sectionTitle("Medicações Contínuas Atuais");
  if (report.activeMedications.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    writeText("Nenhuma medicação contínua registrada.", margin, y + 3);
    y += 8;
  } else {
    report.activeMedications.forEach((m) => {
      const rowH = m.schedule_text ? 11.5 : 8;
      ensureSpace(rowH + 2);
      doc.setDrawColor(...BORDER);
      doc.roundedRect(margin, y, contentWidth, rowH, 2, 2, "S");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      writeText(m.name, margin + 3, y + 5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...PRIMARY);
      writeText(m.dosage, pageWidth - margin - 3, y + 5, { align: "right" });
      if (m.schedule_text) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.8);
        doc.setTextColor(...MUTED);
        writeText(m.schedule_text, margin + 3, y + 9.2);
      }
      y += rowH + 2;
    });
    y += 4;
  }

  // Ajustes de dose
  if (report.medicationChanges.length > 0) {
    sectionTitle("Ajustes de Dose no Período");
    report.medicationChanges.forEach((ch) => {
      ensureSpace(12);
      doc.setDrawColor(...BORDER);
      doc.roundedRect(margin, y, contentWidth, 10.5, 2, 2, "S");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      writeText(`${ch.medication_name} (${CHANGE_TYPE_LABELS[ch.change_type]})`, margin + 3, y + 4.5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(...MUTED);
      writeText(formatDate(ch.changed_at), pageWidth - margin - 3, y + 4.5, { align: "right" });
      const detail = `${ch.previous_dosage ? `${ch.previous_dosage} -> ` : ""}${ch.new_dosage}${ch.reason ? ` · ${ch.reason}` : ""}`;
      writeText(splitSafe(detail, contentWidth - 6)[0] ?? detail, margin + 3, y + 8.5);
      y += 12.2;
    });
    y += 4;
  }

  // Registro detalhado de crises
  sectionTitle(`Registro Detalhado de Crises (${report.seizures.length})`);
  if (report.seizures.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    writeText("Nenhuma crise registrada no período.", margin, y + 3);
    y += 8;
  } else {
    report.seizures.forEach((s) => {
      const lines: Array<{ text: string; color: readonly [number, number, number]; bold?: boolean }> = [];
      if (s.signs.length > 0) {
        lines.push({ text: `Sinais: ${s.signs.join(", ")}`, color: INK });
      }
      if (s.triggers.length > 0 || s.pre_ictal) {
        const sep = s.triggers.length > 0 && s.pre_ictal ? " — " : "";
        lines.push({ text: `Antes: ${s.triggers.join(", ")}${sep}${s.pre_ictal}`, color: MUTED });
      }
      if (s.post_ictal || s.recovery_minutes !== null) {
        const rec = s.recovery_minutes !== null ? ` (~${s.recovery_minutes} min)` : "";
        lines.push({ text: `Depois: ${s.post_ictal}${rec}`, color: MUTED });
      }
      if (s.rescue_given) {
        lines.push({ text: `Resgate aplicado: ${s.rescue_details || "Sim"}`, color: WARNING, bold: true });
      }
      if (s.notes) {
        lines.push({ text: `Obs.: ${s.notes}`, color: MUTED });
      }
      if (s.video_url) {
        lines.push({ text: `Vídeo: ${s.video_url}`, color: PRIMARY });
      }

      const wrapped = lines.map((l) => ({
        rows: splitSafe(l.text, contentWidth - 6),
        color: l.color,
        bold: l.bold,
      }));
      const extraH = wrapped.reduce((sum, w) => sum + w.rows.length * 4, 0);
      const cardH = 10 + extraH;
      ensureSpace(cardH + 3);

      doc.setDrawColor(...BORDER);
      doc.roundedRect(margin, y, contentWidth, cardH, 2.5, 2.5, "S");

      const durText = s.duration_minutes !== null && s.duration_minutes !== undefined ? `${s.duration_minutes} min` : s.duration_bucket;
      const flags = [
        s.alerts.prolonged ? "[> 5 min]" : "",
        s.alerts.cluster24h ? "[Cluster 24h]" : "",
      ]
        .filter(Boolean)
        .join(" ");

      doc.setFillColor(...SOFT);
      doc.roundedRect(margin + 3, y + 2.5, contentWidth - 6, 5.5, 1, 1, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.8);
      doc.setTextColor(...INK);
      writeText(
        `${formatDateTime(s.occurred_at)}  ·  ${durText}  ·  ${SEIZURE_TYPE_LABELS[s.seizure_type]}${flags ? `  ${flags}` : ""}`,
        margin + 4.5,
        y + 6.4
      );
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      writeText(`Por: ${s.recorded_by_name}`, pageWidth - margin - 4.5, y + 6.4, { align: "right" });

      let ly = y + 11.8;
      wrapped.forEach((w) => {
        doc.setFont("helvetica", w.bold ? "bold" : "normal");
        doc.setFontSize(8.2);
        doc.setTextColor(...w.color);
        writeText(w.rows, margin + 3.5, ly);
        ly += w.rows.length * 4;
      });

      y += cardH + 3;
    });
  }

  // Pesos
  if (options.includeWeights && report.weights.length > 0) {
    y += 2;
    sectionTitle("Histórico Recente de Peso");
    const items = report.weights.slice(0, 8);
    const cols = 4;
    const gap = 2.5;
    const bw = (contentWidth - gap * (cols - 1)) / cols;
    const rows = Math.ceil(items.length / cols);
    ensureSpace(rows * 13 + 2);
    items.forEach((w, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = margin + col * (bw + gap);
      const wy = y + row * 12.5;
      doc.setDrawColor(...BORDER);
      doc.roundedRect(x, wy, bw, 10.5, 1.8, 1.8, "S");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      writeText(`${w.weight_kg.toFixed(1)} kg`, x + 2.5, wy + 4.6);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(...MUTED);
      writeText(formatDate(w.measured_at), x + 2.5, wy + 8.4);
    });
    y += rows * 12.5 + 5;
  }

  // Exames
  if (options.includeExams && report.exams.length > 0) {
    y += 2;
    sectionTitle("Consultas e Exames Recentes");
    report.exams.slice(0, 12).forEach((ex) => {
      const noteRows = ex.vet_notes ? splitSafe(ex.vet_notes, contentWidth - 6) : [];
      const h = 8.5 + noteRows.length * 3.8;
      ensureSpace(h + 2);
      doc.setDrawColor(...BORDER);
      doc.roundedRect(margin, y, contentWidth, h, 2, 2, "S");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.3);
      doc.setTextColor(...INK);
      writeText(`${EXAM_KIND_LABELS[ex.kind]}: ${ex.title}`, margin + 3, y + 4.8);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      writeText(formatDate(ex.event_date), pageWidth - margin - 3, y + 4.8, { align: "right" });
      if (noteRows.length > 0) {
        doc.setFontSize(7.8);
        writeText(noteRows, margin + 3, y + 8.8);
      }
      y += h + 2;
    });
  }

  doc.save(`prontuario-maya-${toLocalDateInput()}.pdf`);
}
