import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ll-mistakes-"));
process.env.LECTURELAB_DATA_DIR = tmp;
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("Mistake Book", () => {
  it("collects quiz and card misses, a redo fixes them, missing again reopens", async () => {
    const { db } = await import("@/lib/db");
    const { recordQuizMistakes, recordCardMistake, listMistakes, redoMistake } = await import("@/lib/services/mistakes");
    const now = new Date().toISOString();
    db().prepare("INSERT INTO courses (id, title, code, color, created_at, updated_at) VALUES ('c1', 'Criminal Law', 'LAW 101', 'indigo', ?, ?)").run(now, now);
    db().prepare("INSERT INTO quizzes (id, course_id, title, config, status, created_at) VALUES ('q1', 'c1', 'Quiz', '{}', 'ready', ?)").run(now);
    const ins = db().prepare("INSERT INTO questions (id, quiz_id, course_id, ord, type, difficulty, prompt, data, explanation, max_score, fingerprint) VALUES (?, 'q1', 'c1', ?, ?, 'easy', ?, ?, ?, ?, ?)");
    ins.run("Q1", 0, "mcq", "What is mens rea?", JSON.stringify({ options: ["Guilty act", "Guilty mind"], correctIndex: 1 }), "Mental element. [S1]", 1, "f1");
    ins.run("Q2", 1, "true_false", "Omissions are never crimes.", JSON.stringify({ correctBoolean: false }), null, 1, "f2");
    db().prepare("INSERT INTO attempts (id, quiz_id, status, started_at) VALUES ('a1', 'q1', 'graded', ?)").run(now);
    db().prepare("INSERT INTO responses (id, attempt_id, question_id, answer, score, status) VALUES ('r1', 'a1', 'Q1', '0', 0, 'graded')").run();
    db().prepare("INSERT INTO responses (id, attempt_id, question_id, answer, score, status) VALUES ('r2', 'a1', 'Q2', 'false', 1, 'graded')").run();

    recordQuizMistakes("a1");
    let book = listMistakes({ status: "open" });
    expect(book.mistakes).toHaveLength(1); // only the wrong one
    expect(book.mistakes[0]).toMatchObject({ prompt: "What is mens rea?", your_answer: "Guilty act", correct_answer: "Guilty mind", options: ["Guilty act", "Guilty mind"], explanation: "Mental element." });

    db().prepare("INSERT INTO decks (id, course_id, title, status, created_at) VALUES ('d1', 'c1', 'Deck', 'ready', ?)").run(now);
    db().prepare("INSERT INTO cards (id, deck_id, front, back, due_at, created_at, updated_at) VALUES ('k1', 'd1', 'Actus reus?', '**Guilty act**', ?, ?, ?)").run(now, now, now);
    recordCardMistake("k1", "card");
    recordCardMistake("k1", "arcade"); // same card missed in a game: one entry, counted twice
    book = listMistakes({ status: "open" });
    expect(book.open).toBe(2);
    const card = book.mistakes.find((m) => m.source === "card")!;
    expect(card).toMatchObject({ times_wrong: 2, correct_answer: "Guilty act" });

    redoMistake(card.id, true);
    expect(listMistakes({ status: "fixed" }).mistakes.map((m) => m.id)).toEqual([card.id]);
    recordCardMistake("k1", "card"); // forgot again later
    expect(listMistakes({ status: "open" }).open).toBe(2);
  });
});
