"use client";
import * as React from "react";
import { Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTakeoffProject } from "./project-context";

interface Holder { userId: string; name: string; since: string; freesAt: string }
interface Standing { holder: Holder | null; mine: boolean; canTakeOver: boolean }

interface LockContextValue extends Standing {
  /** somebody else is editing this project: nothing here may be changed */
  readOnly: boolean;
  release: () => Promise<void>;
  takeOver: () => Promise<void>;
  refresh: () => Promise<void>;
}

const FREE: Standing = { holder: null, mine: false, canTakeOver: false };
const BEAT_MS = 8_000;

const LockContext = React.createContext<LockContextValue>({ ...FREE, readOnly: false, release: async () => {}, takeOver: async () => {}, refresh: async () => {} });

/** Who is editing the active project. Checks in every 8 s (this keeps the holder's lock alive); every page and tool below reads it. */
export function ProjectLockProvider({ children }: { children: React.ReactNode }) {
  const { projectId } = useTakeoffProject();
  const [standing, setStanding] = React.useState<Standing>(FREE);
  const mineRef = React.useRef(false);

  const call = React.useCallback(async (action: "beat" | "release" | "takeover") => {
    if (!projectId) return;
    try {
      const res = await fetch("/api/project-lock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, action }) });
      const j = (await res.json().catch(() => null)) as (Standing & { error?: string }) | null;
      if (!res.ok) { if (j?.error) toast.error(j.error); return; }
      if (j) { setStanding({ holder: j.holder, mine: j.mine, canTakeOver: j.canTakeOver }); mineRef.current = j.mine; }
    } catch { /* offline: keep what we know; the next check-in tries again */ }
  }, [projectId]);

  React.useEffect(() => {
    setStanding(FREE); mineRef.current = false;
    if (!projectId) return;
    void call("beat");
    const id = setInterval(() => void call("beat"), BEAT_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void call("beat"); };
    // the page closes: let go at once, so the next person does not wait for the lock to expire
    const onLeave = () => {
      if (!mineRef.current) return;
      try { navigator.sendBeacon?.("/api/project-lock", new Blob([JSON.stringify({ projectId, action: "release" })], { type: "application/json" })); } catch { /* closing anyway */ }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onLeave);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pagehide", onLeave); onLeave(); };
  }, [projectId, call]);

  const value = React.useMemo<LockContextValue>(() => ({
    ...standing,
    readOnly: !!standing.holder && !standing.mine,
    release: () => call("release"),
    takeOver: () => call("takeover"),
    refresh: () => call("beat"),
  }), [standing, call]);

  return <LockContext.Provider value={value}>{children}</LockContext.Provider>;
}

export const useProjectLock = () => React.useContext(LockContext);

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Red: somebody else is editing, you can only look. Quiet: you are editing (others are locked out) — with "Finish editing". */
export function ProjectLockBanner() {
  const { holder, mine, readOnly, canTakeOver, release, takeOver } = useProjectLock();
  if (!holder) return null;
  if (readOnly) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-900 dark:text-red-200">
        <Lock className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{holder.name}</span> is editing this project (since {clock(holder.since)}). You can look, but the Part List and the nests cannot be changed until they finish.
          <span className="ml-1 text-xs opacity-80">It frees itself at {clock(holder.freesAt)} if they stop.</span>
        </span>
        {canTakeOver && (
          <Button size="sm" variant="outline" onClick={() => { if (window.confirm(`Take this project over from ${holder.name}? Their unsaved changes will not be saved.`)) void takeOver(); }}>
            Take over
          </Button>
        )}
      </div>
    );
  }
  if (!mine) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
      <Lock className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">You are editing this project — others can look, but cannot change the Part List or the nests. It frees itself after 15 minutes without a change.</span>
      <Button size="sm" variant="ghost" className="h-7" onClick={() => void release()}>
        <LockOpen className="h-3.5 w-3.5" /> Finish editing
      </Button>
    </div>
  );
}
