/**
 * Flashcard quality gate. A card is kept only if it:
 *  - stands alone (names what it asks about; no "according to the sources",
 *    no "the second element", no "this process" without saying which),
 *  - tests one idea (one question, not two joined together),
 *  - has a short answer,
 *  - links to an exact slide or page (the generator passes the chunk it used).
 * Anything ambiguous is skipped rather than guessed.
 */
export interface CardCheck {
  ok: boolean;
  front: string;
  back: string;
  reason?: string;
}

const SOURCE_PHRASE = /\s*,?\s*\b(according to|as (stated|described|mentioned|shown) in|based on|in|from)\s+(the\s+)?(sources?|slides?|lecture|lectures|text|passage|material|reading|notes|document)\b\s*,?/gi;
const VAGUE_REF = /\b(first|second|third|fourth|fifth|sixth|\d+(st|nd|rd|th)|another|other|next|previous|last|final|remaining|main|major|key)\b[^?]{0,30}\b(element|elements|factor|factors|point|points|item|items|step|steps|component|components|type|types|reason|reasons|principle|principles|stage|stages|thing|things|aspect|aspects|part|parts|feature|features|category|categories|concept|concepts|idea|ideas)\b/i;
const DANGLING = /^\s*(what|which|how|why|who|when|where)?\s*(is|are|does|do|did|was|were)?\s*(this|that|these|those|it|they|the above|the following)\b/i;
const GENERIC = new Set(
  "what which how why who when where whats is are was were does do did the a an of to in on for and or by with as at from into about according source sources slide slides lecture lectures text passage material reading notes document major main key important first second third fourth fifth sixth another other next previous last final remaining element elements factor factors point points item items step steps component components type types reason reasons principle principles stage stages thing things aspect aspects part parts feature features category categories concept concepts idea ideas this that these those it they them its their mentioned described stated shown listed discussed given named called define definition explain describe term terms example examples process processes method methods theory theories approach effect effects model models structure structures result results mean means produce produces cause causes happen happens involve involves include includes affect affects lead leads role function use used".split(
    " ",
  ),
);

/** Content words: what the card is actually about. */
export function subjectWords(text: string) {
  return (text.toLowerCase().match(/[a-z][a-z0-9'-]{2,}/g) ?? []).map((w) => w.replace(/'s$/, "")).filter((w) => !GENERIC.has(w));
}

export function checkCard(rawFront: string, rawBack: string, opts: { hasSource: boolean; maxAnswerWords?: number }): CardCheck {
  const clean = (s: string) => s.replace(/\s*\[S?\d+(?:\s*,\s*S?\d+)*\]/g, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  let front = clean(rawFront);
  const back = clean(rawBack);
  const fail = (reason: string): CardCheck => ({ ok: false, front, back, reason });
  if (!opts.hasSource) return fail("no exact slide or page to link to");
  if (front.length < 6 || !back) return fail("too short to stand alone");
  // "according to the sources" adds nothing on a card that names its subject.
  const stripped = front.replace(SOURCE_PHRASE, " ").replace(/\s+([?,.])/g, "$1").replace(/\s+/g, " ").trim();
  const subject = subjectWords(stripped);
  if (VAGUE_REF.test(front) && subject.length === 0) return fail("refers to a position in the sources without naming the subject");
  if (DANGLING.test(stripped) && subject.length < 2) return fail("points at 'this' or 'it' without saying what");
  if (subject.length === 0) return fail("doesn't name what it's asking about");
  if ((front.match(/\?/g) ?? []).length > 1) return fail("asks more than one question");
  const words = back.split(/\s+/).length;
  if (words > (opts.maxAnswerWords ?? 30)) return fail("answer is too long for one card");
  front = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  return { ok: true, front, back };
}
