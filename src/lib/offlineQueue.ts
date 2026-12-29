const OFFLINE_QUEUE_KEY = "maya_offline_seizure_queue";

export interface QueuedSeizurePayload {
  localId: string;
  queuedAt: string;
  payload: Record<string, unknown>;
}

export function readOfflineSeizureQueue(): QueuedSeizurePayload[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedSeizurePayload[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineSeizure(payload: Record<string, unknown>): QueuedSeizurePayload {
  const item: QueuedSeizurePayload = {
    localId:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
    payload,
  };
  const current = readOfflineSeizureQueue();
  current.push(item);
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(current));
  } catch {
    // Ignora falhas de quota
  }
  return item;
}

export function removeOfflineSeizure(localId: string): void {
  const next = readOfflineSeizureQueue().filter((x) => x.localId !== localId);
  try {
    if (next.length === 0) {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignora falhas de storage
  }
}

export function clearOfflineSeizureQueue(): void {
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // Ignora
  }
}
