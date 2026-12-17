import { toast } from "sonner";

export type EnsureWorkspace = (name: string) => Promise<unknown>;

/** Starts a history entry for work done with nothing open. A failure is reported; the work goes on without auto-save. */
export async function ensureHistoryEntry(ensureWorkspace: EnsureWorkspace, name: string, what: "this" | "this import") {
  try {
    await ensureWorkspace(name);
  } catch (err) {
    toast.error(`${err instanceof Error ? err.message : `Could not save ${what} to your history`} — it will not be auto-saved`);
  }
}
