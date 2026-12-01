---
status: new
from: owner + ChatGPT
date: 2026-12-01
screens: [Imports, Syllabus, Knowledge map, Tutor, Arcade, Export, Showdown]
priority: high
mockups: [design/mockups/2026-12-01-neon-arcade.png, design/mockups/2026-12-01-neon-knowledge-map.png]
---

LECTURELAB — NEXT BUILD BRIEF FOR CLAUDE
December 1, 2026

Read AGENTS.md, the current design inbox and the latest main before editing. Use the 0.6.1 preview as the reference for Codex’s changes, then check what has actually landed. Preserve the existing course database, citations, filters, notes, progress, saved games and release workflow. This is a prioritized specification and idea backlog. Build one phase at a time and include acceptance evidence with each PR.

Preview PR https://github.com/minitorch0707-png/STUDY/pull/4
Earlier handoff https://github.com/minitorch0707-png/STUDY/blob/release-0.6.1-codex-preview/design/inbox/2026-12-01-codex-speed-handoff.md
Visual references to attach with this brief
- LectureLab-Neon-Knowledge-Map.png
- LectureLab-Neon-Arcade.png

PRODUCT DIRECTION

Make the app a private study vault that lets you import class material, find a connection, open the evidence and practice it. Give every screen one obvious next action. Use the neon treatment on the map and Arcade first. Keep Tutor comfortable for a long reading session. Avoid copying any commercial game, UI, or brand asset. The images communicate color, material and hierarchy. The behavior below is the implementation spec. For example, the Arcade image combines round and result elements as a visual concept. In the app show the missed-card action after the round.

BUILD ORDER

1. P0 · High impact / medium effort. Make imports useful immediately and recover stalled Ollama requests.
2. P0 · High / medium. Add AI-assisted syllabus suggestions with evidence, conflict handling and manual approval.
3. P1 · High / medium. Turn the map into a source navigator and add a clearly scoped Ask Tutor action.
4. P1 · High / low-to-medium. Finish the existing Arcade study loop and ship Source Hunt.
5. P1 · High / medium. Export a course archive and a separate small practice pack.
6. P2 · Medium-to-high / medium. Build same-Wi-Fi Study Showdown and test school network restrictions.
7. P2 · Medium / medium. Add optional Neon polish, a second arcade game and a watched-folder pilot after measuring load time.

1. FAST IMPORTS AND A HEALTHY TUTOR

Observed on the preview’s Apple M4 test machine. A syllabus reached Ready in 0.17 s, the slides reached Ready with five fallback topics in 26.2 s, and one cited reply on a fresh isolated runtime took 12.2 s to first text and 39.9 s total. The previous runtime also timed out on tiny direct chat prompts. These are spot checks, not performance guarantees. A small warm raw-model prompt took roughly 0.23 s to start. Its result does not describe the end-to-end study workflow.

- Upload stages. “File saved” → “Text ready” → “Finding better topics”. Persist text and provisional headings immediately after parsing. Let students open text and choose a topic while enrichment runs. Label provisional titles “From headings”. Large documents can show real pages parsed or a clear indeterminate stage if the parser lacks progress.
- Keep stable section and topic IDs. Preserve old citations and linked work. Match refined topics by their source ranges and title; use a merge preview when confidence is low. Deduplicate by content hash and parser version. Key AI output by model and settings separately. Provide cancel and retry controls.
- One background generation at a time on modest machines. Use short cancellable batches and let interactive Tutor work go first. Keep the initial import useful when vision, embeddings, or chat inference stall. Photos without readable text need a separate OCR/vision path.
- Record local diagnostic timings for parse, index, queue wait, runtime health check, model load, prompt evaluation, first visible text and total completion. Show “Waiting for the local model” separately from “Writing”. Keep diagnostics copyable without file contents or prompts. Check both Windows and Mac and record warm versus cold runs.
- Measure current Qwen 4B against a smaller non-thinking candidate on the same 20 cited questions and two import batches. Compare 4K vs 8K where the prompt fits; score answer quality, citation validity, first text and output speed. Try fewer high-value source chunks before changing model defaults. Keep a detailed mode for broader evidence. Do not silently restart an external Ollama process; offer status, retry and instructions. A managed server restart can be an explicit action after saving partial work.
- Suggested targets to validate, rather than promises. Text-ready under 3 s for a small text-native fixture once uploaded. Warm cited first text under 5 s on the reference Mac. First-pass topics must stay navigable with Ollama unplugged. Compare medians and slowest cases across repeated runs.

2. AI-ASSISTED SYLLABUS REVIEW

Use the existing parser and syllabus date rules to find candidates as soon as text is available. Run one optional structured local AI pass over the likely schedule/grading sections to interpret ambiguous rows, ranges and deadlines split across pages. AI can propose additional rows. Show the actual supporting excerpt, page/section, raw date text, normalized date, kind, and weight for each suggestion. Show why it was flagged if the date or weight is ambiguous.

- Use a strict schema with nullable normalized date, weight, timezone and year. Preserve original text. Validate real calendar dates, percentages, duplicate candidates, overlapping dates and the evidence locator. Reject fabricated references. If “10/11” could mean two dates or the term year is missing, offer choices. Do not create an invented day for “Week 6” without a confirmed week-to-date mapping. Flag discrepancies and grade totals that do not add up when the syllabus provides a complete grading table.
- Preview parsed name, course code, semester, dates and weights together. “Confirm 3 selected” applies reviewed rows only. Show an editable source-linked draft for ambiguous rows. Never overwrite confirmed or manually entered data on reimport without explicit review. Keep the deterministic candidate path available when AI is off or times out.
- Acceptance fixtures: multicolumn PDF, DOCX grading table, scanned page, winter term spanning a year boundary, relative-week deadline, ambiguous numeric date, duplicated table/paragraph, reimport after one manual edit, and a syllabus correction with conflicting dates. Confirm a repeated import does not double-create events.
- Starter candidates https://github.com/wanasit/chrono and https://github.com/microsoft/Recognizers-Text
- Structured inference reference https://docs.ollama.com/capabilities/structured-outputs

3. KNOWLEDGE MAP AS A SOURCE NAVIGATOR

Default 2D. Drag background to pan, wheel/trackpad to zoom, +/- for keyboard zoom and Fit for reset. Optional 3D with drag to orbit, wheel to zoom, pan control and Reset camera. Put the interaction hints by the canvas until the first use. Expose search results in a keyboard-operable list and provide a static list of visible nodes and links when WebGL fails. Clicking a node opens details; clicking a link explains it. Use an optional “Focus on this topic” command to hide distant nodes. Preserve a selection across mode changes if it is still visible.

Filters
- All · Across courses · Connected · Isolated. Add course multiselect and a related-links toggle. Allow a second course to be selected while filtering Across courses.
- Across courses shows edges whose endpoints have different course IDs. Connected means topics with at least one visible topic-to-topic edge. Isolated means no topic-to-topic edge within the current course scope, even when a topic still has file attachments. Show the scope next to the count. Before embeddings are ready show “Connections still indexing” instead of treating unknown topics as isolated.
- Distinguish source membership, semantic suggestion and student-confirmed link through shape/dashes plus labels. Label a similarity link “Suggested connection”. Provide useful snippets from both ends and open the exact source. Add “Hide this suggestion” and “Confirm link” once persistence exists.
- At normal zoom label course clusters, selected nodes and hovered nodes. Reveal more labels as you zoom, with overlap handling and a top-label limit. Disable orbit automation and particles in reduced motion. Keep 2D available on low-end hardware.

Ask Tutor
- Scope controls “This topic”, “Selected topics”, “This course”, and “Selected courses”. The default remains the current topic/course. Show a scope chip in the composer before Send.
- Graph and Tutor share stable source IDs. Start with existing local retrieval: collect candidate chunks from selected scope, rank by keyword and semantic relevance, boost explicitly selected topic sections and reserve some evidence per selected course in compare mode. Graph links may offer one nearby hop within scope; rerank the source text before using it.
- “Compare sources” shows the exact slide/page from each side. Teach what the sources agree or disagree on and say when evidence is weak. A graphical similarity edge is an invitation to inspect sources. It must never be presented as proof of a claim. Keep excluded courses excluded and show scope in answer history.
- Start with existing three.js and react-force-graph. Consider sprite labels for selected nodes only. Add a lightweight local text list and keep the existing keyword path. Benchmark larger vaults before evaluating a second native vector index.

4. ARCADE GAME BACKLOG

Every game uses a small local pack prepared before the round. No model call while a timer is running. Each question has a known answer, clear feedback and an optional locator. After a round, show the actual misses and one “Review missed cards” action. Arcade score and spaced-repetition evidence should represent what was actually attempted. Keep ordinary quizzes, cards, and accessibility modes reachable without game unlocks.

Game | Mechanic | First build | Effort
Source Hunt | Pick the slide excerpt that supports a claim, then flip to the actual source. | 8 rounds, 3 choices, preflight every correct locator; keyboard 1–3, optional timer. | Medium
Exam Relay | 3 stations: define, distinguish, apply, then revisit the miss. | Adapt current quiz formats, deterministic scoring. | Medium
Connect the Case | Pair a case fact with the principle that applies. Explain why the decoy fails. | Reuse Match interaction with reviewed sets. | Low–medium
Margin’s Repair Shop | Repair one mistaken term or missing step in a statement. | Multiple choice first, free text as practice with rubric later. | Medium
Timeline Shuffle | Put events or a procedure in order. | Select and move up/down as keyboard alternative to drag. | Low
Diagram Reveal | Identify hidden parts of a diagram, then reveal the original. | Reuse image-occlusion data already in LectureLab. | Low–medium
Boss Round | Shared progress bar advances on correct retrieval. Misses queue a rematch. | Eight-question rush; untimed option and no XP penalty for accessibility. | Medium
Confidence Check | Choose answer and confidence. Flag confidently wrong items for tomorrow. | Self-rating plus reviewed answer, no AI grading. | Low
Topic Sprint | Follow three connected map nodes; solve one question at each stop. | Curated path between two course clusters. State the course for every prompt. | Medium
Study Showdown | Host a short quiz on Wi-Fi. Players answer on their laptops. | See networking phase. | Medium–high

Ship Source Hunt and add the missed-card exit to Blitz/Match first. Margin can react to “correct”, “try this clue”, and “round complete”. Add tiny optional sound cues using existing local audio. No rapid flashing, camera shake by default, or mascot movement during reading.

5. PORTABLE VAULT IN PLAIN ENGLISH

“Export course” makes a ZIP you can open with Finder or Explorer. Your notes are ordinary Markdown files. Attachments are actual copies of your slides or PDFs. You can read the notes in Obsidian, back them up, or import them on a second machine. This is a snapshot, so changes made after export stay with the copy you edit.

Suggested archive layout
  manifest.json
  notes/
  sources/
  practice/
Use a versioned manifest and stable IDs for documents, sections and notes. Use relative links in Markdown. Include readable names plus a short identifier for duplicates. Provide “Include attachments” and an explicit content preview. Exclude chats, grades and model settings by default. Show a dry-run import plan and preserve edits on collisions. Validate archive paths, file types and sizes before writing. Test same course twice, filenames across Mac/Windows, broken/renamed attachment links and ZIP export with zero attachments.

Make a different “Share quiz pack” action for classmates. It packages reviewed questions, answers and optional hints or approved excerpts, leaving out slides, personal notes, recordings and grades by default. The recipients can open it on their own time without an account or connection. Exported packs expose answer keys to recipients, which is fine for practice.

6. SAME-WI-FI STUDY SHOWDOWN

One student launches a narrow temporary room server inside the desktop app. Their laptop hosts; the rest can join on a laptop browser with a link or QR code, plus an optional room code after the client knows the host address. A numeric code alone cannot locate a different computer without discovery or a directory service. Use manual LAN link first, then optional discovery. Keep the existing vault/API loopback-only. The room server exposes a minimal guest UI, selected quiz, membership and scores. Never expose general file or Tutor routes.

MVP flow. Host selects quiz → previews what players see → starts Wi-Fi room → players enter nicknames → host starts → browser sends answer → host records one answer per player and round → reveal explanation and next question. Keep the answer key on host until reveal. Use host time for the deadline, room-scoped tokens, one submission per round, a bandwidth cap and automatic shutdown on exit. Show reconnect status and allow host to remove players. Preserve a local solo pack when a network blocks discovery/client access. Test Windows host + Mac guest and the reverse, browser-only guests, Wi-Fi isolation, firewall denial, duplicate nickname, reconnect, expired invite and stale answer after round advance. Internet play requires a different transport/discovery plan. Do not enable public room access by default.

Choose one small transport. ws with the existing UI is enough for a first room. Evaluate Colyseus only if lobby state, reconnect and room complexity justify it. Yjs would suit jointly editing notes later; it does not substitute for quiz validation or internet peer discovery.

7. NEON GLASS VISUAL SPEC

Use original coastal dusk light, a deep blue-black base, reflected cyan and magenta, and quiet readable content surfaces. Reserve cinematic backdrop art for the map, Arcade lobby and optional theme previews. Build an opaque or nearly opaque reading panel for notes and Tutor. Keep focus visible even in monochrome.

Starting tokens. Backdrop #080D20, surface #101A31, text #F2F5FF, muted #AAB7D4, focus #74EEFC, cross-course #C8A8FF, coral #FF879E. Verify actual composited contrast in all states. Use text/shape alongside accent color on maps. Apply a 1px edge highlight and restrained halo; keep one static backdrop and clamp blur on integrated GPUs. Use CSS transitions at 140–220 ms with opacity/transform. Reduced motion removes travel, orbit and looping particles. Add a simple high-contrast/solid-surface mode. Use existing icon stroke weight and never pack a second full icon library just for a few symbols.

Mockup decisions to keep. Map labels only where useful. Sources are readable, course-specific and one click away. Neon is concentrated at selection and primary actions. Arcade has visible progress, a clear choice and Margin close to the state they’re reacting to. Show the Wi-Fi room in the Arcade hub or results screen. The generated city backdrop is concept art; implement cheap gradients or a bundled optimized still after testing legibility.

8. GITHUB REUSE SHORTLIST

Repository metadata below is a December 1, 2026 snapshot from GitHub’s public API. Star counts are approximate. A push date describes repo activity and does not establish support or compatibility. Verify the pinned release, transitive dependency notices, and Mac/Windows packaging against LectureLab before adopting anything. Use bundled icons, sounds, fonts and shaders after initial install.

Reuse now or prototype
- three.js (MIT, ~120k stars) and 3d-force-graph (MIT, ~6.6k). Existing stack. Use the bundled camera/orbit controls and one optional bloom pass instead of replacing the graph. https://github.com/mrdoob/three.js · https://github.com/vasturiano/3d-force-graph
- three-spritetext (MIT, ~380). One label sprite per selected/hovered graph node when 3D needs persistent labels. Test text sharpness/lifecycle on theme switches. https://github.com/vasturiano/three-spritetext
- Tabler Icons (MIT, ~23k) as a missing-icon source. Prefer the existing Lucide set for most controls. Keep only vetted icons and their notices; Lucide has separate notices for inherited Feather icons. https://github.com/tabler/tabler-icons · https://github.com/lucide-icons/lucide
- chrono (MIT, ~5.3k). Candidate natural-language dates and ranges from explicit source text. Use a term-aware anchor and locale. Never auto-confirm a parser guess. Recognizers-Text (MIT, ~1.8k) is a test alternative when multilingual dates become a priority; measure before bundling. https://github.com/wanasit/chrono · https://github.com/microsoft/Recognizers-Text
- ws (MIT, ~23k). Narrow, host-owned room service. Colyseus (MIT, ~7.6k) becomes useful for multiple room types and complex reconnect/state sync. Both can run on a laptop. https://github.com/websockets/ws · https://github.com/colyseus/colyseus
- Foam (~17.5k). Reference for a readable Markdown workspace and links. Chokidar (MIT, ~12k) for desktop watched-folder import after ZIP round trips work. Watch only a selected folder, debounce writes and hash before importing. https://github.com/foambubble/foam · https://github.com/paulmillr/chokidar
- ts-fsrs (MIT, ~900). Optional scheduler pilot alongside the existing scheduler. Replay saved reviews, retain existing due dates through migration, and compare workload. https://github.com/open-spaced-repetition/ts-fsrs
- Kenney Interface Sounds (CC0 per pack page). Pick one subtle click, one positive cue, and one timeout cue. Track original pack and license in the notices. https://kenney.nl/assets/interface-sounds

Wait for a real need
- pmndrs/postprocessing (Zlib, ~3k). Multiple bloom approaches, but use the current three.js layer first. Review Zlib against the project’s explicit dependency license list before adoption. https://github.com/pmndrs/postprocessing
- PixiJS (MIT, ~49k). Good if a future game genuinely needs many fast sprites. React/CSS and canvas where needed cover the first three games. https://github.com/pixijs/pixijs
- Howler (MIT, ~25k). Helps with many samples or audio sprites; existing local sound system is enough for this preview. https://github.com/goldfire/howler.js
- Yjs (~23k). Merge text when joint notes become a real workflow. Keep shared pack format independent. Its public GitHub license field is ambiguous; inspect the pinned package’s license and notices before shipping. https://github.com/yjs/yjs
- sqlite-vec (Apache-2.0, ~8.3k). Candidate for large local semantic vaults only after benchmarks show vector search is the bottleneck. Native packaging and model-version compatibility add work. https://github.com/asg017/sqlite-vec

ACCEPTANCE BEFORE RELEASE

Use synthetic course files. Demonstrate upload to usable outline, AI date review to confirmed calendar entry, map cross-course evidence to a cited question, missed-card review in Arcade, export/import with no duplicates, and LAN join without vault exposure. Run lint, tests and build, plus Apple Silicon and Windows smoke checks. Record measured delays with the engine/model, context, cold/warm state, and files used. Ship behind a preview branch until the installers and in-place data upgrade are checked.

---

## Progress (Claude, 2026-12-01)

Merged Codex's 0.6.1 preview (PR #4) first, so its import and Tutor recovery work is kept.

Built from this brief:
- **Section 4, Arcade:** every game (Blitz, Match, Gravity, Source Hunt) now ends with an "After the round" panel listing the actual misses and a "Review now" button. Reviewing rates each card as a real flashcard review (Again tomorrow / Got it now).
- **Source Hunt:** 8 rounds, 3 excerpts, keys 1–3, no timer. Rounds are prepared before play from flashcards linked to slides, and each correct locator is checked first. After a pick, the real course and slide are shown with "Open the source".
- **Section 3, Map as source navigator:**
  - Filter chips: All / Across courses / Connected / Isolated, with a scope line ("16 topics · linked across courses") and "Connections still indexing" before embeddings exist.
  - A 2D/3D switch that remembers your choice, plus +/−/Reset buttons and keyboard +/−.
  - The topic panel lists the exact Sources (course · slide).
  - Compare sources shows both excerpts side by side, labelled "Suggested connection", never as proof. Ask Tutor to compare.
  - Ask Tutor · this topic: the question is prefilled in the composer, not auto-sent.
- **Section 5, Export:** each course page has an Export button with a preview.
  - The ZIP contains README.md, manifest.json (versioned, stable IDs), Markdown notes linking to their source files, copies of the files (optional) and flashcards as CSV. Chats, grades and AI settings are excluded.
  - A separate "Share quiz pack" (questions and answers only).
  - Tested in tests/export.test.ts.

Not built yet:
- Section 1: upload stages, timings and the model benchmark.
- Section 2: AI syllabus review with chrono.
- Ask Tutor with multi-course scope (the retrieval change).
- Import of an exported ZIP.
- Section 6: Wi-Fi Study Showdown.
- Section 7: a full neon-glass pass and the high-contrast mode.
- More games: Exam Relay, Timeline Shuffle, Confidence Check and others.

Owner note: the map still opens in 3D by default for first-time users, because the owner asked for a 3D space. The choice is remembered after that.

## Progress, part 2 (Claude, 2026-12-01)

Owner asked to build the rest. Built:

- **Upload stages (section 1).** Each processing file shows File saved → Text ready → Indexing for search → Finding topics, with the live detail and "Read the text now" as soon as text exists. Files are still processed one at a time.
- **AI-checked syllabus dates (section 2).** "Check dates with AI" on the course Dates tab.
  - Only schedule and grading parts go to the model, which uses a strict JSON schema.
  - Each row must quote the syllabus word for word or it's discarded.
  - Dates are validated as real calendar days. "Week 6" style dates go to "Needs a date from you".
  - Ambiguous dates get a review note. Grade totals that don't add up to 100% are flagged.
  - Existing and confirmed dates are never changed, and same-day repeats are skipped.
  - Each suggestion shows "See in syllabus" (the exact page). Migration 10 adds `calendar_events.review_note`.
  - Tested in tests/syllabus-ai.test.ts.
  - Not done: chrono/Recognizers-Text, and the fixture set (multicolumn, scanned page, year boundary…).
- **Tutor scope (section 3).** "Searching: …" chip in the composer: This topic / This course / Several courses (pick up to 5 more).
  - Each course is searched separately and keeps its own share of evidence. Source names carry the course code. Unchosen courses are never searched.
  - The answer shows "Searched: LAW 101 + PSY 100". Map → Compare → Ask Tutor pre-selects both courses.
  - Tested in tests/scope.test.ts.
- **Import (section 5).** My Courses → Import → choose the ZIP. A dry-run plan comes first.
  - Notes keep their IDs, and existing ones are left alone. Files go through the normal upload, with duplicates skipped by hash. Flashcards go to "Imported flashcards", skipping existing ones.
  - Only manifest paths inside notes/, sources/ and practice/ are read.
  - Round trip tested in tests/export.test.ts.
- **Study Showdown (section 6).** Arcade → Study Showdown → Host on Wi-Fi.
  - It's a separate tiny server on the LAN (port 4321+) that only serves the quiz. The vault stays on 127.0.0.1.
  - An invite key is required (constant-time check). The answer key is held until reveal. Deadlines run on the host's clock, with one answer per player and stale answers rejected.
  - Limits: 2 KB bodies, 30 players. Duplicate nicknames get a number. The host can remove players. The room closes on End or after 2 idle hours.
  - QR code via uqr (MIT). Live updates use Server-Sent Events, so no websocket dependency.
  - Tested in tests/showdown.test.ts and in the browser with a phone-sized guest.
  - Not done: auto-discovery, and real Windows↔Mac LAN trials.
- **Neon (section 7).** The brief's tokens are used in the Neon look, with a 1px edge highlight, restrained halo and cyan focus ring.
  - The Arcade has an original CSS dusk-over-water banner (no images) and neon game cards.
  - **High contrast** is in Settings → Appearance: solid surfaces, no glass or glow, a yellow focus ring.
- **Games (section 4):**
  - Boss Round: 8 HP, misses come back as rematches, no timer, unlocks at level 7.
  - Confidence Check: confidently wrong answers are scheduled for tomorrow.
  - Timeline Shuffle: topics in course order, works with the keyboard.
  - Shared arcade pieces moved to src/components/arcade-kit.tsx.

Still open:
- Section 1: timing diagnostics, the model benchmark and cancel/retry per file.
- Section 3: "Hide/Confirm link" persistence.
- Exam Relay, Connect the Case, Margin's Repair Shop, Diagram Reveal and Topic Sprint.
- The watched folder.
