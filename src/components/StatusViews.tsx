import { AlertCircle, RefreshCw } from "lucide-react";

interface ErrorCardProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorCard({ message, onRetry, retryLabel = "Tentar novamente" }: ErrorCardProps) {
  return (
    <div
      role="alert"
      className="rounded-2xl bg-danger-soft border border-danger/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 text-sm text-danger">
        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-danger/30 bg-surface hover:bg-danger-soft text-danger text-xs font-semibold px-3.5 py-2 cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}
