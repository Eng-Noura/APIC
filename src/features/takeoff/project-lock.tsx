"use client";
import * as React from "react";
import { Lock, LockOpen, UserMinus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTakeoffProject } from "./project-context";

interface Holder { userId: string; name: string; since: string; freesAt: string }
interface Person { userId: string; name: string }
interface Standing {
  holder: Holder | null;
  /** I am the project's editor (the first to press "Start editing") */
  mine: boolean;
  /** the editor let me edit alongside them */
  editor: boolean;
  coEditors: Person[];
  /** people looking at the project right now (only sent to the editor) */
  viewers: Person[];
  canTakeOver: boolean;
  /** my role may edit the Part List (so "Start editing" is offered) */
  canEdit: boolean;
}

type Action = "claim" | "beat" | "release" | "takeover" | "grant" | "revoke";

interface LockContextValue extends Standing {
  /** I am not editing (nobody is, or somebody else is and I was not let in): nothing here may be changed until I press "Start editing" */
  readOnly: boolean;
  /** "Start editing": become the project's editor (refused when somebody else already is) */
  startEditing: () => Promise<void>;
  release: () => Promise<void>;
  takeOver: () => Promise<void>;
  grant: (userId: string) => Promise<void>;
  revoke: (userId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const FREE: Standing = { holder: null, mine: false, editor: false, coEditors: [], viewers: [], canTakeOver: false, canEdit: false };
const BEAT_MS = 8_000;
const noop = async () => {};

const LockContext = React.createContext<LockContextValue>({ ...FREE, readOnly: false, startEditing: noop, release: noop, takeOver: noop, grant: noop, revoke: noop, refresh: noop });

/**
 * Who is editing the active project. Opening the project only lets you look. The first person to press "Start editing" becomes
 * its editor; everybody else keeps looking (the editor may let them in). Checks in every 8 s (this keeps the editor's lock
 * alive); every page and tool below reads it.
 */
export function ProjectLockProvider({ children }: { children: React.ReactNode }) {
  const { projectId } = useTakeoffProject();
  const [standing, setStanding] = React.useState<Standing>(FREE);

  const call = React.useCallback(async (action: Action, userId?: string) => {
    if (!projectId) return;
    try {
      const res = await fetch("/api/project-lock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, action, userId }) });
      const j = (await res.json().catch(() => null)) as (Standing & { error?: string }) | null;
      if (!res.ok) { if (j?.error) toast.error(j.error); return; }
      if (j) {
        setStanding({ holder: j.holder, mine: j.mine, editor: j.editor, coEditors: j.coEditors ?? [], viewers: j.viewers ?? [], canTakeOver: j.canTakeOver, canEdit: j.canEdit });
        // somebody pressed it a moment before me
        if (action === "claim" && !j.mine && j.holder) toast.info(`${j.holder.name} is already editing this project.`);
      }
    } catch { /* offline: keep what we know; the next check-in tries again */ }
  }, [projectId]);

  React.useEffect(() => {
    setStanding(FREE);
    if (!projectId) return;
    void call("beat"); // opening the project: you look; "Start editing" is what makes you its editor
    const id = setInterval(() => void call("beat"), BEAT_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void call("beat"); };
    // the page closes: let go at once (the editor's lock, and everybody's permission with it), so the next person does not wait
    const onLeave = () => {
      try { navigator.sendBeacon?.("/api/project-lock", new Blob([JSON.stringify({ projectId, action: "release" })], { type: "application/json" })); } catch { /* closing anyway */ }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onLeave);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pagehide", onLeave); onLeave(); };
  }, [projectId, call]);

  const value = React.useMemo<LockContextValue>(() => ({
    ...standing,
    readOnly: !standing.mine && !standing.editor,
    startEditing: () => call("claim"),
    release: () => call("release"),
    takeOver: () => call("takeover"),
    grant: (userId) => call("grant", userId),
    revoke: (userId) => call("revoke", userId),
    refresh: () => call("beat"),
  }), [standing, call]);

  return <LockContext.Provider value={value}>{children}</LockContext.Provider>;
}

export const useProjectLock = () => React.useContext(LockContext);

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function PersonRow({ name, action }: { name: string; action: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background py-0.5 pl-2.5 pr-1 text-xs text-foreground">
      {name}
      {action}
    </span>
  );
}

/**
 * Free: "Start editing".  Red: somebody else is editing, you can only look.  Quiet: you were let in / you are the editor (others only look) —
 * the editor sees who is looking and can let them edit, and has "Finish editing".
 */
export function ProjectLockBanner() {
  const { holder, mine, editor, canEdit, canTakeOver, coEditors, viewers, startEditing, release, takeOver, grant, revoke } = useProjectLock();

  if (!holder) {
    if (!canEdit) return null;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
        <LockOpen className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1">Nobody is editing this project. You can look; press “Start editing” to change the Part List or the nests — others will then only look unless you let them in.</span>
        <Button size="sm" className="h-7" onClick={() => void startEditing()}>Start editing</Button>
      </div>
    );
  }

  if (!mine && !editor) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-900 dark:text-red-200">
        <Lock className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{holder.name}</span> is editing this project (since {clock(holder.since)}). You can look, but the Part List and the nests cannot be changed until they finish or let you edit.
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

  if (editor) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-900 dark:text-emerald-200">
        <Users className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1"><span className="font-semibold">{holder.name}</span> let you edit this project with them. This ends when they finish.</span>
      </div>
    );
  }

  if (!mine) return null;
  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Lock className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1">You are the editor of this project — others can look, but cannot change the Part List or the nests unless you let them. It frees itself after 15 minutes without a change.</span>
        <Button size="sm" variant="ghost" className="h-7" onClick={() => void release()}>
          <LockOpen className="h-3.5 w-3.5" /> Finish editing
        </Button>
      </div>
      {(coEditors.length > 0 || viewers.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-2">
          {coEditors.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5">
              <span>Editing with you:</span>
              {coEditors.map((p) => (
                <PersonRow key={p.userId} name={p.name} action={
                  <Button size="icon" variant="ghost" className="h-5 w-5 rounded-full" title={`Stop ${p.name} editing`} aria-label={`Stop ${p.name} editing`} onClick={() => void revoke(p.userId)}>
                    <UserMinus className="h-3 w-3" />
                  </Button>
                } />
              ))}
            </span>
          )}
          {viewers.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5">
              <span>Looking now:</span>
              {viewers.map((p) => (
                <PersonRow key={p.userId} name={p.name} action={
                  <Button size="icon" variant="ghost" className="h-5 w-5 rounded-full" title={`Let ${p.name} edit with you`} aria-label={`Let ${p.name} edit with you`} onClick={() => void grant(p.userId)}>
                    <UserPlus className="h-3 w-3" />
                  </Button>
                } />
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
