import { db } from "@/lib/db";

/**
 * Calendar export (.ics) for Apple Calendar, Google Calendar or Outlook.
 * Only dates the student has CONFIRMED are included. Each event keeps the same
 * ID every time, so importing again updates events instead of duplicating them.
 * All-day events use plain dates (no time zone to get wrong); timed ones use
 * floating local time, which calendar apps read as "this time where I am".
 */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line: string) => {
  // RFC 5545: lines over 75 octets continue on the next line after a space.
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  out.push(rest);
  return out.join("\r\n");
};
const ymd = (d: string) => d.replace(/-/g, "");
const nextDay = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10).replace(/-/g, "");
};

export function calendarIcs(courseId?: string) {
  const rows = db()
    .prepare(
      `SELECT e.id, e.title, e.kind, e.date, e.weight, e.all_day, e.start_time, c.title course, c.code
         FROM calendar_events e JOIN courses c ON c.id = e.course_id
        WHERE e.confirmed = 1 ${courseId ? "AND e.course_id = ?" : ""} ORDER BY e.date`,
    )
    .all(...(courseId ? [courseId] : [])) as { id: string; title: string; kind: string; date: string; weight: number | null; all_day: number; start_time: string | null; course: string; code: string | null }[];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LectureLab//Study calendar//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:LectureLab"];
  for (const e of rows) {
    const label = `${e.code || e.course}: ${e.title}`;
    lines.push("BEGIN:VEVENT", `UID:${e.id}@lecturelab.local`, `DTSTAMP:${stamp}`);
    if (!e.all_day && e.start_time && /^\d{2}:\d{2}$/.test(e.start_time)) {
      const [h, m] = e.start_time.split(":");
      lines.push(`DTSTART:${ymd(e.date)}T${h}${m}00`, "DURATION:PT1H");
    } else {
      lines.push(`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${nextDay(e.date)}`);
    }
    lines.push(`SUMMARY:${esc(label)}`, `DESCRIPTION:${esc(`${e.kind}${e.weight != null ? ` · ${e.weight}% of the grade` : ""} · from LectureLab`)}`, `CATEGORIES:${esc(e.kind)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return { ics: lines.map(fold).join("\r\n") + "\r\n", count: rows.length };
}
