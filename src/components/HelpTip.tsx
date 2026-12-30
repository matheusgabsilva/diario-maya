import { useId, useState, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";

interface HelpToggleButtonProps {
  open: boolean;
  onToggle: () => void;
  controlsId: string;
  label: string;
  size?: "sm" | "md";
}

export function HelpToggleButton({
  open,
  onToggle,
  controlsId,
  label,
  size = "sm",
}: HelpToggleButtonProps) {
  const sizeCls = size === "md" ? "w-7 h-7" : "w-6 h-6";
  const iconCls = size === "md" ? "w-4 h-4" : "w-3.5 h-3.5";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controlsId}
      aria-label={label}
      title="Ver explicação"
      className={`inline-flex items-center justify-center ${sizeCls} rounded-full border transition-colors shrink-0 cursor-pointer ${
        open
          ? "bg-primary text-white border-primary"
          : "bg-surface-muted/80 text-ink-muted border-border hover:text-primary hover:border-primary/40 hover:bg-primary-soft/50"
      }`}
    >
      <HelpCircle className={iconCls} />
    </button>
  );
}

interface HelpPanelProps {
  id: string;
  children: ReactNode;
  className?: string;
}

export function HelpPanel({ id, children, className = "" }: HelpPanelProps) {
  return (
    <div
      id={id}
      className={`rounded-xl border border-primary/25 bg-primary-soft/45 px-3 py-2 text-xs leading-relaxed text-ink space-y-1.5 ${className}`}
    >
      {children}
    </div>
  );
}

interface FieldHelpProps {
  label: string;
  children: ReactNode;
  className?: string;
}

export function useHelpToggle(initial = false) {
  const [open, setOpen] = useState(initial);
  const id = useId();
  return {
    open,
    id,
    toggle: () => setOpen((v) => !v),
  };
}

export function ClusterBadge({ compact = false }: { compact?: boolean }) {
  const help = useHelpToggle();
  return (
    <>
      <button
        type="button"
        onClick={help.toggle}
        aria-expanded={help.open}
        aria-controls={help.id}
        aria-label="O que significa Cluster 24h?"
        title="Toque para entender o que é Cluster 24h"
        className={`inline-flex items-center gap-1 rounded-md bg-warning-soft text-warning text-xs font-semibold border border-warning/25 hover:bg-warning/15 transition-colors cursor-pointer ${
          compact ? "px-2 py-0.5" : "px-2.5 py-0.5 rounded-lg"
        }`}
      >
        <span>Cluster 24h</span>
        <HelpCircle className="w-3 h-3 opacity-85" />
      </button>
      {help.open && (
        <div
          id={help.id}
          className="basis-full rounded-lg border border-warning/30 bg-warning-soft/75 px-2.5 py-1.5 text-xs text-ink leading-relaxed"
        >
          <strong className="text-warning">Cluster 24h:</strong> 2 ou mais crises em menos de 24 horas. Vale avisar o veterinário e acompanhar de perto.
        </div>
      )}
    </>
  );
}

export function InlineHelpBlock({ label, children, className = "" }: FieldHelpProps) {
  const help = useHelpToggle();
  return (
    <div className={className}>
      <HelpToggleButton open={help.open} onToggle={help.toggle} controlsId={help.id} label={label} />
      {help.open && (
        <HelpPanel id={help.id} className="mt-2">
          {children}
        </HelpPanel>
      )}
    </div>
  );
}
