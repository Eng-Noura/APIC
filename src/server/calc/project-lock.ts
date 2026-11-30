// Who may change a project right now. One person at a time; the rules here, no database.
//
//   free    nobody holds it                                  -> the first change takes it
//   mine    I hold it                                        -> I may change things
//   other   somebody else holds it                           -> every change is refused until it is free
//
// A lock is held while its owner's open page keeps checking in (a heartbeat) AND the owner changed something recently.
// A closed or crashed page stops checking in; a page left open overnight stops changing things — either way the
// project frees itself, so nobody stays locked out.

export const BEAT_TTL_MS = 150_000; // no heartbeat for 2.5 min (a hidden browser tab only checks in about once a minute)
export const IDLE_MS = 15 * 60_000; // no change for 15 min

export interface LockRow { userId: string; acquiredAt: Date | string; lastBeatAt: Date | string; lastWriteAt: Date | string }

const ms = (d: Date | string) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

/** Still held: the page checks in and the owner has been changing things. */
export function isActive(lock: LockRow | null, now = Date.now()): boolean {
  return !!lock && now - ms(lock.lastBeatAt) <= BEAT_TTL_MS && now - ms(lock.lastWriteAt) <= IDLE_MS;
}

export type LockStanding = "free" | "mine" | "other";

export function standing(lock: LockRow | null, userId: string, now = Date.now()): LockStanding {
  if (!isActive(lock, now)) return "free";
  return lock!.userId === userId ? "mine" : "other";
}

/** When the project frees itself if the holder does nothing more (for the "available again at 10:48" hint). */
export function freesAt(lock: LockRow, now = Date.now()): number {
  return Math.min(ms(lock.lastBeatAt) + BEAT_TTL_MS, ms(lock.lastWriteAt) + IDLE_MS);
}

/** What a refused change says. */
export function lockedMessage(holderName: string | null): string {
  return `${holderName ?? "Someone"} is editing this project. You can look, but nothing can be changed until they finish.`;
}

/** Who may take a project over from its holder (a stuck or forgotten session). */
export const TAKEOVER_ROLES = ["ADMIN", "MANAGER"] as const;
