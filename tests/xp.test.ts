import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-xp-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("XP and levels", () => {
  it("levels up at 0, 100, 300, 600 … XP", async () => {
    const { levelFor } = await import("@/lib/services/xp");
    expect(levelFor(0)).toEqual({ level: 1, into: 0, need: 100 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toEqual({ level: 2, into: 0, need: 200 });
    expect(levelFor(650)).toEqual({ level: 4, into: 50, need: 400 });
  });

  it("awards each action only once", async () => {
    const { awardXp, xpSummary } = await import("@/lib/services/xp");
    expect(awardXp("lesson", "L1", 50)).toBe(true);
    expect(awardXp("lesson", "L1", 50)).toBe(false); // same lesson again: no double XP
    expect(awardXp("answer", "A1", 5)).toBe(true);
    expect(awardXp("game", "G1", 0)).toBe(false); // nothing for zero
    const s = xpSummary();
    // 50 + 5, plus the "Finish a lesson" daily quest bonus (+30), paid once.
    expect(s.total).toBe(85);
    expect(xpSummary().total).toBe(85);
    expect(s.quests.find((q) => q.id === "lesson")).toMatchObject({ done: true, progress: 1 });
    expect(s.quests.find((q) => q.id === "cards")).toMatchObject({ done: false, progress: 0 });
    expect(s.level).toBe(1);
    expect(s.rewards.find((r) => r.id === "neon")!.unlocked).toBe(false); // needs level 2
  });
});
