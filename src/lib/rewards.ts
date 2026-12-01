/**
 * What levels unlock (shared by the app's server and screens). The point of
 * XP: every level gives you something to use (a look, a game, a Margin outfit).
 */
export type RewardKind = "theme" | "game" | "margin";
export interface Reward {
  id: string;
  level: number;
  kind: RewardKind;
  name: string;
  blurb: string;
}
export const REWARDS: Reward[] = [
  { id: "neon", level: 2, kind: "theme", name: "Neon theme", blurb: "Deep space, electric glow on everything." },
  { id: "gravity", level: 3, kind: "game", name: "Gravity", blurb: "Questions fall from the sky: pick the answer before they land." },
  { id: "aurora", level: 4, kind: "theme", name: "Aurora theme", blurb: "Northern-lights gradients in teal and pink." },
  { id: "shades", level: 5, kind: "margin", name: "Margin's shades", blurb: "Margin gets a pair of cool sunglasses." },
  { id: "boss", level: 7, kind: "game", name: "Boss Round", blurb: "Your exam as a boss with 8 HP: right answers deal damage, misses come back as rematches." },
];
export const unlocked = (level: number, id: string) => (REWARDS.find((r) => r.id === id)?.level ?? 1) <= level;

export interface Quest {
  id: string;
  title: string;
  goal: number;
  bonus: number;
}
/** Three daily quests; finishing one pays bonus XP once per day. */
export const QUESTS: Quest[] = [
  { id: "lesson", title: "Finish a lesson", goal: 1, bonus: 30 },
  { id: "cards", title: "Review 20 flashcards", goal: 20, bonus: 30 },
  { id: "arcade", title: "Play an arcade game", goal: 1, bonus: 20 },
];
