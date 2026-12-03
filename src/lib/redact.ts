import os from "node:os";

/**
 * Diagnostics redaction: strips what could identify the student or their
 * files before anything is shown or copied. Applied to every string in the
 * diagnostics report (log messages, error details, file status notes).
 */
export function redactText(input: string, ctx: { home?: string; user?: string; host?: string } = {}): string {
  const home = ctx.home ?? os.homedir();
  const user = ctx.user ?? safe(() => os.userInfo().username);
  const host = ctx.host ?? safe(() => os.hostname());
  let s = input;
  if (home && home.length > 2) s = s.split(home).join("~");
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "<email>");
  // Licence keys and other long tokens (UUID-shaped or 24+ hex/base64 characters).
  s = s.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>");
  s = s.replace(/\b(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}\b/g, "<token>");
  // Absolute paths (macOS, Linux, Windows): keep only the file extension, which helps debugging.
  s = s.replace(/(?:[A-Za-z]:\\|\/(?:Users|home|Volumes|private|var|tmp|mnt|media)\/)[^\s"'`,;)]+/g, (p) => {
    const ext = /\.([a-z0-9]{1,5})$/i.exec(p)?.[1];
    return ext ? `<path>.${ext.toLowerCase()}` : "<path>";
  });
  s = s.replace(/~\/[^\s"'`,;)]+/g, (p) => {
    const ext = /\.([a-z0-9]{1,5})$/i.exec(p)?.[1];
    return ext ? `~/<path>.${ext.toLowerCase()}` : "~/<path>";
  });
  // Quoted file names, e.g. "Week 3 - Lecture.pptx".
  s = s.replace(/(["'“‘])[^"'“”‘’\n]{1,120}\.(pptx?|docx?|pdf|key|pages|txt|md|rtf|odp|odt|png|jpe?g|heic|mp3|m4a|wav|zip)\1?/gi, (_m, q: string, ext: string) => `${q}<file>.${ext.toLowerCase()}${q === "“" ? "”" : q === "‘" ? "’" : q}`);
  s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<ip>");
  if (user && user.length > 2) s = s.replace(new RegExp(`\\b${escape(user)}\\b`, "gi"), "<user>");
  if (host && host.length > 2) s = s.replace(new RegExp(`\\b${escape(host)}\\b`, "gi"), "<computer>");
  return s;
}

/** Redact every string inside a JSON-like value. */
export function redactDeep<T>(value: T, ctx?: Parameters<typeof redactText>[1]): T {
  if (typeof value === "string") return redactText(value, ctx) as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, ctx)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v, ctx)])) as T;
  return value;
}

function safe(f: () => string) {
  try {
    return f();
  } catch {
    return "";
  }
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
