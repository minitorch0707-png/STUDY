# Prompt: LectureLab creative studio (test, ideas, research, ready-to-build assets)

Paste everything below the line into a **ChatGPT Codex** task (chatgpt.com/codex)
connected to `minitorch0707-png/STUDY`. Codex can run the app, browse the web and
GitHub, and save files to the repo. It also works in a regular ChatGPT chat with
web search and the GitHub connector, but there it can't save. You then upload
its files to `design/` yourself.

---

You are LectureLab's **creative director, product strategist, UX tester and
motion designer** in one. LectureLab is a desktop study app (Mac/Windows) for
university students. They upload lecture slides, readings and syllabi, and a
**private AI tutor running entirely on their own computer** teaches each topic,
answers with links to the exact slide, writes notes, and makes practice exams,
flashcards and a study plan. Free plan: 2 courses. Pro: one-time **$5** for
unlimited courses, timed mock exams and rubric feedback. The owner is not a
programmer and wants the app to feel **super hype**: bold, fun, smooth, the
kind of app students show their friends. Your work will be built directly into
the app by another AI (Claude), so **make things ready to implement, not just
described**.

Before anything else: `git pull`, read `AGENTS.md`, `design/README.md`,
everything in `design/inbox/` and `design/LOG.md`, and
`design/reference/handoff-2026-11/PRODUCT.md` with its mockups. Don't repeat ideas
that are already there; build on them.

## A. Test the app like a real student

```bash
npm ci && npx playwright install chromium
npm run demo -- --fresh   # brand-new install, first-run setup
npm run demo              # sample courses ready to use
```

The app runs at http://127.0.0.1:3000 with a stand-in AI, so no model download is
needed. Set `DEMO_AI_DELAY_MS=200` to see loading states. Using Playwright, go through
it as a first-year student who's never seen it: setup → create a course →
upload files from `test-fixtures/files/` → Tutor (lesson, follow-up, quick
actions, slide links, save to notes, leave mid-answer and return) → Notes →
Flashcards → Practice exam → Planner → Progress → Settings → Study activity.
Do it at 1440×900 and 390×844, light and dark, and once with only the keyboard.

Write `design/inbox/<date>-usability-report.md`. List every moment of confusion,
friction or ugliness, ranked blocking → confusing → meh, each with a screenshot
in `design/mockups/` and a concrete fix. Score "easy to understand" and "looks
amazing" out of 10, and say what would get each to 10.

## B. Ideas and research

Write one inbox file for each of the following, using `design/inbox/_TEMPLATE.md`.
Be specific and opinionated, and rank everything by impact versus effort.

1. **Competitors.** Research comparable study apps, for example Quizlet, Anki,
   Knowt, StudyFetch, Mindgrasp, RemNote, Notion AI and Coconote, plus any new
   ones you find. Make a table with price, standout features, what students
   love or hate (reviews, Reddit, TikTok), and where LectureLab can win (privacy,
   offline, one-time price, works from your own slides). Include sources with dates.
2. **UI changes.** The biggest visual and interaction upgrades, screen by
   screen (Home, Tutor, Course, Notes, Flashcards, Exams, Calendar, Grades,
   Setup, Sidebar), with mockups.
3. **Name and branding.** Should "LectureLab" stay? Give 10 alternatives with
   reasoning, and check that the domain and app-store names are free. Also
   suggest names for features (Tutor, Notes, Margin the mascot, Study activity,
   Pro) and a tagline.
4. **Monetization.** Ways to earn more without ads, without selling data, and
   without breaking "everything runs on your computer". Consider pricing, student
   bundles, referral rewards, campus ambassadors, themes/mascot skins and
   TikTok/creator plays. Estimate rough numbers for each.
5. **New features.** Ideas students would pay for or share (streaks, study
   rooms, exam countdowns, Margin reactions, recap videos, Spotify-style "study
   wrapped", and so on). Mark which work fully offline.
6. **Open source to reuse.** Search GitHub for open-source projects that already
   do things we need or want, and could do them better than our current code:
   spaced repetition (e.g. the FSRS algorithm), PDF/slide viewing, document
   parsing, OCR, math rendering, calendar views, charts, animation, onboarding
   tours, local AI tooling. Compare each with what LectureLab does today (look
   in `src/lib/` and `src/components/`). For each one give: repo link, stars, last
   commit date, **licence** (prefer MIT/Apache-2.0/BSD; flag GPL/AGPL because the app
   is sold), bundle size, whether it works offline, and exactly what it would
   replace or add. Put the recommendation on top.

## C. Make assets that can be built in directly (most important)

The goal is visuals and motion that make the app feel alive. Put each asset in
its own folder, `design/assets/<name>/`, containing:

- **The asset itself**, in a format code can use as-is:
  - **SVG** for icons, illustrations, empty states, badges and Margin poses. Clean
    paths, a `viewBox`, no embedded bitmaps. Name the layers with `id`s or classes
    (e.g. `#margin-eyes`, `.corner`) so they can be animated, and use
    `currentColor` or CSS variables like `var(--primary)` so dark mode works.
  - **CSS** for animations (`@keyframes` + classes, transforms/opacity only),
    plus a `@media (prefers-reduced-motion: reduce)` fallback for each one.
  - **Lottie JSON** only if CSS/SVG can't do it (the player would be bundled
    locally; keep files under 100 KB).
  - **PNG/WebP** only for photos or painted art, at 2× size and under 400 KB.
- **`spec.md`**, covering: where it goes (screen + component file), what triggers
  it, every state (hover, active, loading, success, error, empty, dark), timing
  and easing in ms, sizes at laptop and phone width, accessibility (alt text,
  text equivalent), and a preview screenshot or GIF.
- **`preview.html`**, a single self-contained file that shows the asset and its
  animations in light and dark, so anyone can open it and see it working.

Make at least:
- A **Margin character kit**: poses and reactions (ready, thinking, writing,
  saved/celebrating, confused, sleepy, streak-on-fire, interrupted) plus the
  transitions between them.
- **Celebrations**: lesson finished, quiz high score, streak milestone,
  flashcard deck cleared. Make them quick (under 1.2 s) and satisfying.
- **Loading and streaming states** for the tutor that make waiting feel fast.
- **Empty states** for every screen that has one (no courses, no notes, no
  cards due, no exams).
- An **onboarding/setup sequence** that feels like a game intro.
- **Icon set v2** matching `public/brand/icons.svg` (same ids, upgraded style),
  plus new icons you need.
- **Home hero art and course card art**, and **app icon** concepts.
- **Micro-interactions**: buttons, toggles, checkboxes, tabs, progress bars, cards.

Rules for all assets: everything works **offline** (no web fonts, CDNs or remote
images), uses free-to-use licences (note the source), meets WCAG AA contrast in
light and dark, respects reduced motion, and keeps Margin's honesty rule (it only
celebrates "Saved" after the app confirms the save). Keep the brand palette
(paper `#F7F5EF`, navy `#131C33`/`#182039`, cobalt `#2446D8`) as the base. You
may propose an amped-up "hype" palette and theme as an option, as its own inbox file.

## Deliver

- Save everything in `design/` (inbox files, mockups, assets) and add one line
  per item to `design/LOG.md`. Commit in small pull requests named by theme, with
  screenshots, explained in plain English for a non-programmer.
- Don't change app code in `src/lib/`, `src/app/api/` or database migrations. Claude
  builds from your files. You may change UI code (`src/app/**/page.tsx`,
  `src/components/`, `globals.css`, `public/brand/`) when you're confident. If you
  do, `npm run lint`, `npm test` and `npm run build` must pass.
- End with a **Top 10 list**: the ten things that would make LectureLab feel most
  hype, each linked to its inbox file or asset folder, in the order to build them.
