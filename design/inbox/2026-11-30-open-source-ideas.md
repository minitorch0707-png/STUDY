---
status: needs-decision
from: Claude
date: 2026-11-30
screens: [Tutor, Notes, Flashcards, Course, Home, Progress, Setup]
priority: high
---

# Open-source features and assets to make LectureLab way better

## What and why

A shortlist of open-source projects and free assets that add features students
love, or make the app look and feel far more alive, without building
everything from scratch. This builds on ChatGPT's
[open-source brief](2026-11-30-open-source.md) (FSRS, PDF.js, KaTeX, Tesseract OCR),
which still stands; those are not repeated here.

Every pick works **offline** after setup and has a licence that allows use in a
paid app. Versions, licences and update dates were checked on the npm registry
on 2026-11-30. Licences of illustration and sound packs were checked on their
own sites; check again before shipping.

## Details

### A. Features (ranked by value to students ÷ effort)

| # | Idea | Open source to use | Licence | Effort | Why it's worth it |
| --- | --- | --- | --- | --- | --- |
| 1 | **Mind map of every topic**: one click turns a lesson into a zoomable mind map | [markmap](https://github.com/markmap/markmap) (`markmap-lib` + `markmap-view` 0.18.13, updated Nov 2026) | MIT | Low | Very visual and screenshot-worthy. Works from the Markdown the tutor already writes, so no extra AI work. |
| 2 | **Export flashcards to Anki** (.apkg) | [anki-apkg-export](https://github.com/repeat-space/anki-apkg-export) 5.0.0 (Oct 2026) | MIT | Low | Huge Anki user base; removes "lock-in" worries; a good free-tier hook. |
| 3 | **Record a lecture → transcript → notes, topics and cards** | [whisper.cpp](https://github.com/ggml-org/whisper.cpp) via [nodejs-whisper](https://github.com/ChetanXpro/nodejs-whisper) (0.4.1, Oct 2026) or [smart-whisper](https://github.com/JacobLinCool/smart-whisper) | MIT | High | The headline feature of Coconote and Mindgrasp, done privately on-device. Ship it like the AI engine: a one-time optional download (model ~150–500 MB), with ffmpeg for audio. Strong Pro candidate. |
| 4 | **Diagrams in tutor answers** (flowcharts, timelines, cause-and-effect) | [mermaid](https://github.com/mermaid-js/mermaid) 12.4.0 (Nov 2026) | MIT | Medium | Visual explanations. A 4B model sometimes writes invalid diagrams, so show the text version when rendering fails. |
| 5 | **Listen mode**: lessons read aloud, plus a two-voice "audio recap" like NotebookLM's audio overviews | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via [kokoro-js](https://www.npmjs.com/package/kokoro-js) 1.2.1; idea from [Open Notebook](https://dev.to/andrew-ooo/open-notebook-review-self-hosted-notebooklm-alternative-1210) / [Podcastfy](https://github.com/TypesetIO/podcastfy) | Apache-2.0 (code and weights) | Medium | Study on a walk or the bus. Optional ~90 MB download (q8). Measure speed on a real laptop first; no official CPU benchmarks. |
| 6 | **Image-occlusion cards from slides**: hide labels on a diagram and quiz yourself | Concept from Anki's [Image Occlusion Enhanced](https://github.com/Glutanimate/image-occlusion-2-enhanced) and [image-occlusion-in-browser](https://github.com/krmanik/image-occlusion-in-browser); build our own with SVG (no copyleft code) | n/a (own code) | Medium | Biology, anatomy, geography and engineering students live on these. We already extract slide images. |
| 7 | **Study heatmap** (GitHub-style calendar of study days) on Progress and Home | [react-activity-calendar](https://github.com/grubersjoe/react-activity-calendar) 3.2.1 | MIT | Low | Streak motivation; very shareable. |
| 8 | **Editable rich notes** (headings, highlights, checklists, images) | [Tiptap](https://github.com/ueberdosis/tiptap) 3.35 (Nov 2026) | MIT (core) | Medium | Notes become a real notebook, not just AI output. Use only the free MIT extensions. |
| 9 | **Command palette** (⌘K: jump to any course, topic, note, or "ask the tutor…") | [cmdk](https://github.com/pacocoursey/cmdk) 1.1.1 | MIT | Low | Feels fast and modern. |
| 10 | **Sketch pad** to draw and explain, then ask the tutor about it | [Excalidraw](https://github.com/excalidraw/excalidraw) 0.18.1 | MIT | Medium | Great for maths, physics and diagram-heavy subjects. Large bundle, so load it only when opened. |
| 11 | **Faster search as courses grow** (vector search inside SQLite) | [sqlite-vec](https://github.com/asg017/sqlite-vec) 0.1.9 | MIT or Apache-2.0 | Medium | Keeps the tutor quick with many big courses. Invisible but valuable. |
| 12 | **Typing maths answers** in practice exams | [MathLive](https://github.com/arnog/mathlive) 0.111 | MIT | Medium | Pairs with KaTeX for STEM courses. |

### B. Look, feel and assets (the "hype" pack)

| Idea | Source | Licence | Effort | Notes |
| --- | --- | --- | --- | --- |
| **Bolder display font** for headings, e.g. Fraunces (playful serif) or Bricolage Grotesque (punchy sans) | [Fontsource](https://fontsource.org) `@fontsource-variable/fraunces`, `…/bricolage-grotesque` 5.3.0 | OFL-1.1 | Low | Bundled with the app, so it works offline. Keep Georgia as a fallback. |
| **Smooth list and card animations** everywhere (items slide in and out) | [AutoAnimate](https://github.com/formkit/auto-animate) 0.11.0 | MIT | Low | One line per list; respects reduced motion. |
| **Better confetti and fireworks** for big wins | [canvas-confetti](https://github.com/catdad/canvas-confetti) 1.9.4 | ISC | Low | Tiny; has a built-in reduced-motion option. Upgrades our CSS burst. |
| **Polished toasts** (stacking, swipe, undo buttons) | [Sonner](https://github.com/emilkowalski/sonner) 2.0.8 | MIT | Low | Replaces our basic toasts; enables "Undo" for deletes. |
| **Interactive Margin** that reacts to the mouse and blends between moods | [Rive](https://rive.app) runtime `@rive-app/react-canvas` 4.41 | MIT (runtime) | Medium | Rive files are made in Rive's editor (free tier). A designer, not ChatGPT, would need to make the .riv file. Alternative: Lottie via [dotlottie-react](https://github.com/LottieFiles/dotlottie-web) 0.22 (MIT). |
| **Optional UI sounds** (soft click on correct answer, chime on save, whoosh on deck cleared) | [Kenney UI Audio / Interface Sounds](https://kenney.nl/assets/interface-sounds) | CC0 | Low | Off by default, with a setting. Tiny files. |
| **Student characters** for onboarding, empty screens and marketing | [Open Peeps](https://openpeeps.com) and Open Doodles by Pablo Stanley | CC0 | Low | Mix-and-match people that pair well with Margin. |
| **3D-style emoji** for badges, streaks and reactions | [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) | MIT (verify on repo) | Low | Bundle only the ~30 we use (fire, trophy, books, brain, party). |
| **Bigger icon library** when we need more icons | [Tabler Icons](https://github.com/tabler/tabler-icons) 3.54 | MIT | Low | 5,000+ icons that match our line style. |

### C. Avoid (licence or fit problems)

- **tldraw**: custom licence; commercial use needs a paid key. Use Excalidraw instead.
- **Anki's own code**: AGPL. Borrow ideas (image occlusion, FSRS via `ts-fsrs`), not code.
- **unDraw**: free, but its licence forbids some uses (e.g. building a competing service, AI training). Prefer CC0 sets.
- **Humaaans**: sources disagree on the licence; skip unless it's confirmed on the official page.
- **Python-only tools** (Docling, MarkItDown, Podcastfy itself): good ideas, but they would mean shipping Python inside the app. Re-implement the idea in Node instead.

### Suggested bundles

1. **Hype pack (1–2 days):** display font, AutoAnimate, canvas-confetti, Sonner, optional Kenney sounds, Fluent Emoji badges, study heatmap.
2. **Study power pack (2–3 days):** mind maps, Anki export, ⌘K palette, Mermaid diagrams (+ KaTeX from ChatGPT's list).
3. **Big feature (about 1 week):** lecture recording → transcript → notes, cards and topics with whisper.cpp; then Listen mode with Kokoro.

## Done when

- [ ] The owner picks which bundles to build, in what order
- [ ] Each added dependency is bundled locally, listed with its licence in the app's About/licences screen, and works with networking off

## Questions / decisions

Which bundle first? Claude recommends **Hype pack → Study power pack → lecture recording**.
