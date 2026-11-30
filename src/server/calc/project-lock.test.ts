import { describe, expect, it } from "vitest";
import { BEAT_TTL_MS, IDLE_MS, VIEWER_TTL_MS, freesAt, isActive, lockedMessage, standing, viewersOf } from "./project-lock";

const NOW = 1_700_000_000_000;
const lock = (userId: string, beatAgo: number, writeAgo: number) => ({
  userId, acquiredAt: new Date(NOW - 3_600_000), lastBeatAt: new Date(NOW - beatAgo), lastWriteAt: new Date(NOW - writeAgo),
});

describe("isActive / standing", () => {
  it("no lock = free", () => {
    expect(isActive(null, NOW)).toBe(false);
    expect(standing(null, "me", NOW)).toBe("free");
  });
  it("held while the page checks in and the owner changes things", () => {
    expect(standing(lock("me", 5_000, 60_000), "me", NOW)).toBe("mine");
    expect(standing(lock("ahmed", 5_000, 60_000), "me", NOW)).toBe("other");
  });
  it("frees itself when the page stops checking in (closed tab, crash)", () => {
    expect(standing(lock("ahmed", BEAT_TTL_MS + 1, 1_000), "me", NOW)).toBe("free");
  });
  it("frees itself when the owner stops changing things (page left open)", () => {
    expect(standing(lock("ahmed", 1_000, IDLE_MS + 1), "me", NOW)).toBe("free");
  });
  it("exactly at the limit is still held", () => {
    expect(isActive(lock("ahmed", BEAT_TTL_MS, IDLE_MS), NOW)).toBe(true);
  });
});

describe("freesAt / lockedMessage", () => {
  it("is the earlier of the two deadlines", () => {
    expect(freesAt(lock("a", 10_000, 0), NOW)).toBe(NOW - 10_000 + BEAT_TTL_MS);
    expect(freesAt(lock("a", 0, IDLE_MS - 1_000), NOW)).toBe(NOW + 1_000);
  });
  it("names the person", () => {
    expect(lockedMessage("Ahmed")).toContain("Ahmed is editing this project");
    expect(lockedMessage(null)).toContain("Someone is editing");
  });
});

describe("co-editors (the holder lets somebody edit alongside)", () => {
  const withEditors = (userId: string, coEditors: string[], beatAgo = 1_000, writeAgo = 1_000) => ({ ...lock(userId, beatAgo, writeAgo), coEditors });

  it("a person let in is an editor, everybody else only looks", () => {
    const l = withEditors("ahmed", ["sara"]);
    expect(standing(l, "ahmed", NOW)).toBe("mine");
    expect(standing(l, "sara", NOW)).toBe("editor");
    expect(standing(l, "omar", NOW)).toBe("other");
  });
  it("the permission dies with the holder's session", () => {
    const l = withEditors("ahmed", ["sara"], BEAT_TTL_MS + 1);
    expect(standing(l, "sara", NOW)).toBe("free");
    expect(standing(l, "omar", NOW)).toBe("free");
  });
  it("a lock without a coEditors list still works", () => {
    expect(standing(lock("ahmed", 1_000, 1_000), "sara", NOW)).toBe("other");
  });
});

describe("viewersOf", () => {
  const seen = (userId: string, ago: number) => ({ userId, lastSeenAt: new Date(NOW - ago) });
  it("lists who is looking, without the editor and the people let in", () => {
    const l = { ...lock("ahmed", 1_000, 1_000), coEditors: ["sara"] };
    const rows = [seen("ahmed", 1_000), seen("sara", 1_000), seen("omar", 1_000)];
    expect(viewersOf(rows, l, NOW).map((r) => r.userId)).toEqual(["omar"]);
  });
  it("drops people who stopped checking in", () => {
    expect(viewersOf([seen("omar", VIEWER_TTL_MS + 1), seen("mona", 1_000)], null, NOW).map((r) => r.userId)).toEqual(["mona"]);
  });
});
