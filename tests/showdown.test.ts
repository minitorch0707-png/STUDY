import { afterAll, describe, expect, it } from "vitest";

process.env.LECTURELAB_SHOWDOWN_PORT = "0"; // any free port
afterAll(async () => (await import("@/lib/showdown/room")).stopRoom());

describe("Study Showdown room", () => {
  it("needs the invite key, hides answers until reveal, takes one answer each, exposes nothing else", async () => {
    const { startRoom } = await import("@/lib/showdown/room");
    const cards = ["Mens rea", "Actus reus", "Causation", "Omission", "Consent"].map((f, i) => ({ front: f, back: `Meaning ${i}` }));
    const room = await startRoom("Test", cards, 3);
    const base = `http://127.0.0.1:${room.port}`;
    const k = room.key;

    expect((await fetch(`${base}/`)).status).toBe(403);
    expect((await fetch(`${base}/?k=wrong-key-123`)).status).toBe(403);
    expect((await fetch(`${base}/?k=${k}`)).status).toBe(200);
    for (const p of ["/api/courses", "/api/settings", "/documents/x", "/../etc/passwd"]) expect([403, 404]).toContain((await fetch(`${base}${p}?k=${k}`)).status);

    const join = async (name: string) => (await (await fetch(`${base}/join?k=${k}`, { method: "POST", body: JSON.stringify({ name }) })).json()) as { id: string; token: string; name: string };
    const a = await join("Sam");
    const b = await join("sam"); // duplicate nickname gets a number
    expect(b.name).toBe("sam 2");

    room.start();
    const q = room.questions[0];
    const view = room.playerView(room.players.get(a.id)!);
    expect(view.question?.correct).toBeNull(); // answer key stays on the host
    const answer = (p: { id: string; token: string }, n: number, choice: number) =>
      fetch(`${base}/answer?k=${k}&p=${p.id}&t=${p.token}`, { method: "POST", body: JSON.stringify({ n, choice }) });
    expect((await answer({ id: a.id, token: "nope" }, 0, q.correct)).status).toBe(401);
    expect((await answer(a, 5, q.correct)).status).toBe(409); // stale question number
    expect((await answer(a, 0, q.correct)).status).toBe(200);
    expect((await answer(a, 0, (q.correct + 1) % 4)).status).toBe(409); // only one answer
    room.reveal();
    expect(room.players.get(a.id)!.score).toBeGreaterThanOrEqual(500);
    expect(room.players.get(b.id)!.score).toBe(0);
    expect(room.playerView(room.players.get(b.id)!).question?.correct).toBe(q.correct);
  });
});
