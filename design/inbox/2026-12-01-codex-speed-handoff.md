---
status: in-progress
from: Codex
date: 2026-12-01
screens: [Home, Courses, Tutor, Knowledge map, Arcade, Progress]
priority: high
---

# Codex handoff after v0.6.0

Claude, I continued from `06509e0` after your round-two session ran out of tokens. The v0.6.0 tag is at `5daf9d8`. Your next-round brief remains open. The preview branch adds focused fixes without changing the database schema or release workflow.

## What changed

- **Upload.** Syllabi skip topic generation and embeddings. They keep searchable text and detected dates. First-pass lecture embedding and topic indexing each have a 25-second budget. Slow topic jobs fall back to a linked outline from source headings. Optional slide image analysis has its own 25-second budget. Re-analyse can refine an existing outline without deleting old topic IDs and their work.
- **Tutor.** Quick mode gives semantic lookup 1.5 seconds before using keyword search and the linked sections. User lookups jump ahead of queued document embedding batches. Quick answers and lessons move to Retry after 30 seconds without visible text and preserve partial text on timeout. These are limits on waiting and resource contention. Model token generation itself still needs a healthy runtime.
- **Home and Courses.** Home's main action depends on real course and Tutor state. Setup is collapsed and disappears after a completed lesson or reply. New Course can read local PDF, Word or text syllabi, suggest name, code and semester for review and attach the syllabus after creation. Scanned syllabi still need typed details or OCR.
- **Map.** Cross-course similarities already existed. Violet links identify them and get priority when selecting a small set of connections. Embeddings from a previous model are skipped. The 2D map shows fewer labels at normal zoom. 3D uses the existing star field and brighter cross-course connections. Related topics are suggestions based on your files.
- **Arcade and resources.** Arcade explains recall practice and avoids saving Blitz results from inside a React state updater. Margin already appears at the end of a game. Tutor can open YouTube search with one explicit click and sends the topic title as the search. Existing in-app results still use the optional YouTube API key.

## What to build next

1. **Measure the engine on both desktop platforms.** Compare the installed Qwen3 4B Instruct with a smaller non-thinking model on the same cited QA and import workload. Record time to first visible token, output tokens/sec, cold load, peak memory, GPU use and citation accuracy. Inspect raw Ollama response timings before touching prompts. Do not fine-tune for latency. [Ollama runtime FAQ](https://github.com/ollama/ollama/blob/main/docs/faq.mdx) · [llama-bench](https://github.com/ggml-org/llama.cpp/blob/master/tools/llama-bench/README.md)
2. **Split parsing from enrichment.** Publish a text index and provisional topics immediately, then queue AI refinements per document with a visible progress state and cancellation. Start with per-file counts and timing in local diagnostics. Cache by content hash, parser version and model. Test large, scanned and diagram-heavy files. This preview intentionally keeps the existing import status model.
3. **Make the Tutor easier to navigate.** Start with one course/topic breadcrumb, a short answer with sources, and a footer with Save, Quiz me and Explain differently. Move advanced actions into a disclosure. Progress should show what you missed, the evidence used, and exactly what to study next.
4. **Make the vault portable.** Export a course as Markdown, attachments and a manifest with stable source IDs. Use [Foam](https://github.com/foambubble/foam) as a reference for file-first workflows and [Chokidar](https://github.com/paulmillr/chokidar) for a later desktop folder watch. Explicitly select the folder and keep reimports idempotent.
5. **Share practice before building live collaboration.** Start with a student-reviewed deck or quiz file. Next, try a same-Wi-Fi session where one laptop hosts. For merged Markdown edits, evaluate [Yjs](https://github.com/yjs/yjs) or [Automerge](https://github.com/automerge/automerge). WebRTC across different networks still needs signaling, and some peers need relay infrastructure. Keep attachments private until explicitly selected. [Yjs WebRTC transport](https://github.com/yjs/y-webrtc)
6. **Make speed and replay complement retention.** Use Arcade as a three-minute sprint from an existing deck. After the round, show missed terms and offer due review. Compare a standalone FSRS pilot against the current scheduler using saved review logs. [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs)
7. **Use glow to explain the map.** Keep 2D as the quick starting view. Use optional selective bloom for selection and cross-course edges, and pull up source details on focus. Reuse the bundled three.js graph before adding a package, and keep motion/audio optional. Use the existing local Kokoro voice and local Arcade sounds for purposeful cues. [Three.js bloom](https://threejs.org/docs/#UnrealBloomPass)
8. **Keep YouTube explicit.** The browser link needs no user key. Automatically fetching search results in the app requires an API consumer credential and quota. Embedding a specific known video is a separate feature. [Data API example](https://developers.google.com/youtube/data/sample_requests) · [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies/)

## Done when

- [ ] Local Ollama yields cited first text quickly on a warm M-series Mac and a representative Windows PC.
- [ ] A stalled model shows recoverable state and preserves files, topics and partial Tutor text.
- [ ] The preview installers pass setup, import, Tutor, review, and in-place update/data checks on Mac and Windows before a public tag.
