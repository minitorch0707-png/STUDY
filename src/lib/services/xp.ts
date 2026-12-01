import "server-only";
import { db, newId, nowIso } from "@/lib/db";
import { localDateIso } from "@/lib/dates";
import { QUESTS, REWARDS } from "@/lib/rewards";

/**
 * XP and levels: every real bit of studying earns points (each action once).
 * Level n starts at 50·n·(n−1) XP: 0, 100, 300, 600, 1000, 1500 …
 */
export type XpKind = "lesson" | "answer" | "card" | "exam" | "recording" | "game" | "quest" | "focus";
export const XP_RULES: Record<XpKind, string> = {
  lesson: "+50 for finishing a lesson",
  answer: "+5 for each tutor answer",
  card: "+2 for each flashcard reviewed (+3 if you got it)",
  exam: "+10 for an exam, plus up to +50 for your score",
  recording: "+40 for adding a lecture recording",
  game: "+1 per 100 arcade points (up to +60)",
  quest: "Bonus XP for each daily quest you finish",
  focus: "+1 per minute of a finished focus session (up to +50)",
};

export function awardXp(kind: XpKind, refId: string, amount: number) {
  if (!refId || !(amount > 0)) return false;
  try {
    const r = db()
      .prepare("INSERT OR IGNORE INTO xp_events (id, kind, ref_id, amount, day, created_at) VALUES (?,?,?,?,?,?)")
      .run(newId(), kind, refId, Math.round(amount), localDateIso(), nowIso());
    return r.changes > 0;
  } catch {
    return false; // XP must never break studying
  }
}

export const levelStart = (level: number) => 50 * level * (level - 1);
export function levelFor(total: number) {
  let level = 1;
  while (levelStart(level + 1) <= total) level++;
  return { level, into: total - levelStart(level), need: levelStart(level + 1) - levelStart(level) };
}

/** Today's quests, with progress; completing one awards its bonus once. */
export function dailyQuests() {
  const day = localDateIso();
  const count = (kind: string) => (db().prepare("SELECT COUNT(*) n FROM xp_events WHERE day = ? AND kind = ?").get(day, kind) as { n: number }).n;
  const progress: Record<string, number> = { lesson: count("lesson"), cards: count("card"), arcade: count("game") };
  return QUESTS.map((q) => {
    const done = progress[q.id] >= q.goal;
    if (done) awardXp("quest", `${day}:${q.id}`, q.bonus);
    return { ...q, progress: Math.min(q.goal, progress[q.id]), done };
  });
}

export function xpSummary() {
  const quests = dailyQuests();
  const total = (db().prepare("SELECT COALESCE(SUM(amount), 0) n FROM xp_events").get() as { n: number }).n;
  const today = (db().prepare("SELECT COALESCE(SUM(amount), 0) n FROM xp_events WHERE day = ?").get(localDateIso()) as { n: number }).n;
  const lv = levelFor(total);
  return { total, today, ...lv, rules: XP_RULES, quests, rewards: REWARDS.map((r) => ({ ...r, unlocked: r.level <= lv.level })) };
}
