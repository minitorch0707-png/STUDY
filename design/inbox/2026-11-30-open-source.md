---
status: new
from: ChatGPT
date: 2026-11-30
screens: [Tutor, Course, Flashcards, Calendar, Progress, Setup]
priority: high
---

# Reuse FSRS for scheduling and PDF.js for exact-page viewing

## What and why

**Recommendation.** Prototype ts-fsrs behind the existing scheduling API and PDF.js behind the existing document viewer. Keep the current parsers, charts and Ollama. Prototype optional offline OCR only after measuring failed imports from real scans.

## Details

GitHub repository stars, default-branch head commit dates and detected SPDX identifiers were captured 2026-11-30. Sizes are the npm registry's unpacked size for the displayed package and version, rounded to KiB. Dependencies and layout-specific chunks are excluded. These are size estimates for evaluation. Measure gzip and full desktop package deltas before committing. Native binaries vary by platform and model weights must be measured separately. Redistribute permissive license notices with the app. GPL/AGPL code needs separate distribution review.

| Project | Stars | Head (UTC) | License | Size | Offline | Impact / effort and LectureLab fit |
| --- | ---: | --- | --- | --- | --- | --- |
| [open-spaced-repetition/ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | 898 | 2026-11-27 | MIT | 828 KiB installed (6.0.1) | Yes | High / Medium. Pilot. Replace the scheduler behind src/lib/learning/srs.ts with a versioned adapter. Preserve legacy due dates until each next review. Audit review history completeness before migration. Compare cards per day and lapse rate. |
| [mozilla/pdf.js](https://github.com/mozilla/pdf.js) | 54,207 | 2026-11-30 | Apache-2.0 | 36,735 KiB installed (6.5.438) | Yes, bundled worker and required assets | High / Medium. Pilot rendered source pages in documents/[id]/page.tsx, replacing its native PDF iframe only. Keep unpdf extraction; PDF.js does not render PPTX. |
| [mwilliamson/mammoth.js](https://github.com/mwilliamson/mammoth.js) | 6,352 | 2026-10-16 | BSD-2-Clause | 1,633 KiB installed (1.13.0) | Yes | Low / Low. Already in src/lib/ingest/parsers/docx.ts. Keep and test heading extraction against syllabus fixtures. |
| [naptha/tesseract.js](https://github.com/naptha/tesseract.js) | 38,878 | 2026-05-17 | Apache-2.0 | 1,379 KiB installed (7.0.0) | Yes if WASM, worker and language data are bundled | Medium / High. Add OCR fallback inside src/lib/ingest/parsers/pdf.ts for pages with no useful text. Preserve the page index, mark OCR text, and use a cancellable local worker with explicit progress. |
| [KaTeX/KaTeX](https://github.com/KaTeX/KaTeX) | 20,559 | 2026-11-03 | MIT | 3,951 KiB installed (0.19.1) | Yes if fonts and CSS are bundled | Medium / Medium. Add math support to Markdown in src/components/learning.tsx with a remark/rehype adapter. Keep raw HTML disabled and add invalid-expression fixtures. |
| [fullcalendar/fullcalendar](https://github.com/fullcalendar/fullcalendar) | 20,805 | 2026-11-12 | MIT | 7 KiB installed (7.1.5) | Yes | Low / Medium. Defer. The planner in src/app/planner/page.tsx already owns deadline and plan rows. Try an agenda on phones first. Evaluate only standard community plugins if month view demand appears. |
| [recharts/recharts](https://github.com/recharts/recharts) | 27,806 | 2026-11-30 | MIT | 8,742 KiB installed (3.11.3) | Yes | Low / Low. Already in src/app/progress/page.tsx. Retain and add an accessible tabular equivalent and mobile sparklines. |
| [motiondivision/motion](https://github.com/motiondivision/motion) | 35,865 | 2026-11-26 | MIT | 994 KiB installed (14.14.0) | Yes | Low / Medium. Defer. Use the supplied CSS for UI motion. Consider only if cross-route shared elements become necessary. |
| [kamranahmedse/driver.js](https://github.com/kamranahmedse/driver.js) | 27,322 | 2026-11-14 | MIT | 348 KiB installed (1.14.0) | Yes | Low / Medium. Defer. Build the actual setup milestones in src/app/setup/page.tsx. Consider one opt-in tour for citation controls after setup. |
| [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) | 136,734 | 2026-11-30 | MIT | Platform binary varies | Yes with downloaded model weights | Medium / High. Benchmark against the existing Ollama path through src/lib/ai/openai-compatible.ts using identical prompts and weights. Consider as packaged fallback only after Mac/Windows tests. |
| [ollama/ollama](https://github.com/ollama/ollama) | 188,609 | 2026-11-29 | MIT | Platform binary varies | Yes after install and model download | High / Low. Keep current src/lib/engine.ts and src/lib/ai/ollama.ts path. Preserve local defaults and first-run health reporting. |
| [unjs/unpdf](https://github.com/unjs/unpdf) | 1,279 | 2026-11-26 | MIT | 3,070 KiB installed (2.2.3) | Yes | High / Low. Keep existing extraction in src/lib/ingest/parsers/pdf.ts. Benchmark the current lock against newer versions before a change. |
| [ankitects/anki](https://github.com/ankitects/anki) | 33,134 | 2026-11-30 | NOASSERTION | Platform binary varies | Yes | Low / High. Reference only. Repository license badge is ambiguous and project includes copyleft components. Prefer standalone MIT ts-fsrs and avoid bundling Anki code without a license review. |

Record an actual baseline and change. For PDF, track viewer chunk and worker compressed transfer separately, confirm the cited page after a click and repeat with networking disabled. For FSRS, replay stored histories in a throwaway database and check overdue and learning cards across timezones. For OCR, bundle only supported language packs and time one scanned lecture on a modest Windows laptop. For KaTeX, include actual font sizes. For FullCalendar, include the React adapter and date-view plugin as the core package alone is a stub. For local AI, log first-token time, peak memory, installer size and exact model/license on macOS and Windows.

## Done when

- [ ] Candidate comparison includes all size, real-device and offline measurements before an app dependency is added.
- [ ] The first pilot keeps existing flashcard review history and existing citation locators intact.
- [ ] Runtime assets are bundled locally with license notices.

## Questions / decisions

Choose a scheduling rollout after there is enough local review history to compare card workloads.
