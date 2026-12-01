import { handle } from "@/lib/api";
import { db } from "@/lib/db";
import { dashboard } from "@/lib/services/progress";
import { resumeTarget } from "@/lib/services/tutor";
import { xpSummary } from "@/lib/services/xp";

export const GET = handle(() => {
  const count = (sql: string) => (db().prepare(sql).get() as { n: number }).n;
  return Response.json({
    ...dashboard(),
    resume: resumeTarget(),
    xp: xpSummary(),
    vault: { topics: count("SELECT COUNT(*) n FROM topics"), files: count("SELECT COUNT(*) n FROM documents"), notes: count("SELECT COUNT(*) n FROM notes"), cards: count("SELECT COUNT(*) n FROM cards") },
  });
});
