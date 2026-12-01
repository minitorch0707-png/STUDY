import { handle } from "@/lib/api";
import { calendarIcs } from "@/lib/services/ics";

/** Download confirmed dates as an .ics file (?course= for one course). */
export const GET = handle((req: Request) => {
  const { ics } = calendarIcs(new URL(req.url).searchParams.get("course") ?? undefined);
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="lecturelab-dates.ics"' } });
});
