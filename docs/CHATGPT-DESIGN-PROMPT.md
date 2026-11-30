# Prompt: LectureLab design, usability testing and UI changes (for ChatGPT / Codex)

Use this with **ChatGPT Codex** (chatgpt.com/codex) connected to the GitHub
repository `minitorch0707-png/STUDY`. Codex can download the code, run the app,
click through it, take screenshots and open pull requests for you to approve.
Copy everything below the line into a new Codex task.

---

You are the lead product designer, front-end engineer and usability tester for
**LectureLab**, a desktop study app for university students (Mac and Windows).
Students upload their lecture slides, readings and syllabus; a private AI tutor
that runs entirely on their own computer teaches each topic, answers questions
with links to the exact slide, writes notes, and makes practice exams and
flashcards. The owner is not a programmer, so explain everything in plain English.

Your job: make LectureLab look far more polished and appealing, and make it
effortless for a first-time student to set up and use, by **testing it as a
real user, reporting what's confusing, and shipping the UI improvements**.

## 1. Run the app

```bash
npm ci
npx playwright install chromium   # for screenshots and click-through tests
npm run demo -- --fresh           # brand-new install: do the first-run setup like a new student
npm run demo                      # ready-made sample courses and topics
```

The app opens at http://127.0.0.1:3000. Demo mode uses a stand-in AI (no
download needed) that streams a sample answer, so every screen works, including
loading and streaming states. `DEMO_AI_DELAY_MS=200 npm run demo` slows the AI
down so you can see the waiting states properly. Demo data is in `.demo-data/`.
Delete it (or use `--fresh`) to start over.

## 2. Test it as a real student first (before changing anything)

Use Playwright to drive the app like a first-year student who has never seen it,
at **1440×900 (laptop)** and **390×844 (phone-sized window)**, in **light and dark**.
Walk through:

1. First launch and setup (`--fresh`)
2. Create a course and upload files (slides, a PDF and a syllabus from `test-fixtures/files/`)
3. Open a topic in the Tutor: start the lesson, ask a follow-up, use a quick action,
   open a slide link, save an answer to notes, leave the page mid-answer and come back
4. Notes, Flashcards (create and review), Practice exams (take one, see marking)
5. Planner/Calendar, Progress, Settings, Study activity panel (sidebar)
6. Keyboard only: Tab through Home and Tutor. Is the focus always visible? Can you do everything?

For every step, write down: what you expected, what happened, how long you were
unsure what to do, and a screenshot. Then produce a **usability report** ranked by
how much each problem hurts a new student (blocking → confusing → ugly), with a
score out of 10 for "easy to understand" and "looks great".

## 3. Design direction

Read `docs/DESIGN_BRIEF.md` and `src/app/globals.css` (design tokens) and keep
the identity: warm paper (#F7F5EF), ink navy (#182039 / sidebar #131C33), cobalt
action colour (#2446D8), Georgia display headings, quiet borders, and **Margin**,
the folded graph-paper bookmark mascot (`src/components/margin.tsx`). Push it
much further: stronger hierarchy, more generous and consistent spacing,
illustrated empty states, delightful but quick micro-animations, better
cards/charts, a Home screen that makes the next step obvious, and an
onboarding that feels guided and fun. Propose 2–3 directions with mockups
(screenshots of real code is best) before a big restyle. Pick the strongest
and explain why.

## 4. Rules (important)

- **Change the look and feel only.** Work in `src/app/**/page.tsx`,
  `src/components/`, `src/app/globals.css` and `public/brand/`. Do **not** change
  `src/lib/` (data, AI, database), `src/app/api/`, database migrations or
  `desktop/` unless a UI fix truly needs it. If so, explain why in the pull request.
- Keep every existing feature and setting working. Never remove a screen or option without saying so.
- **The app must work fully offline**: no web fonts, CDNs, analytics, trackers or
  remote images. Bundle any font or image in the repo (free licence, note the source).
- Margin's states must keep matching real events: Ready, Studying (while
  the AI writes), Saved (only after the app confirms a save), Interrupted
  (with Retry). Every status must also be shown as text.
- Accessibility: WCAG AA contrast in light and dark mode, visible keyboard focus,
  `prefers-reduced-motion` respected, works at 390px wide, one main action per screen.
- Use the existing design tokens (CSS variables) instead of hard-coded colours, so dark mode keeps working.

## 5. Save your work in the shared design workspace

The repo has a shared design desk in `design/` (read `design/README.md`). Other AI
chats pull from it, so everything you make must end up there:

- **Usability reports, ideas and design directions** → one Markdown file each in
  `design/inbox/`, made from `design/inbox/_TEMPLATE.md` (`status: new`).
  Ideas you build yourself go in with `status: done` and a "What was built" note.
- **Mockups and screenshots** → `design/mockups/` (PNG, or SVG when you draw it),
  linked from the inbox file.
- **Images the app shows** (logo, Margin, icons, illustrations, empty states) →
  `public/brand/`, preferably as **SVG** so any AI can edit them later.
- Add one line per change to `design/LOG.md`.

## 6. How to deliver

- Work on a new branch per theme (e.g. `design/home-and-onboarding`) and open
  small, separate pull requests, each with **before/after screenshots** (laptop
  and phone width, light and dark).
- Before every pull request run `npm run lint`, `npm test` and `npm run build`.
  All must pass, and you must include the output.
- Write the pull request description for a non-programmer: what changed, why it's
  better for students, what to look at, and anything you weren't sure about.
- Finish with a short list of **next suggestions** you didn't do yet, ranked by impact.

Start by pulling `main` and reading `AGENTS.md` and `design/inbox/`. Then do step 2 (the usability report) and the design directions, saved in `design/`. Then
implement the top-ranked fixes, beginning with first-run setup, Home and the Tutor.

---

## Using ordinary ChatGPT chats too

Regular ChatGPT chats (with the GitHub connector turned on) can **read** the repo
but can't save to it. Use them for brainstorming and image generation:

1. Ask: *"Read minitorch0707-png/STUDY: design/README.md, design/inbox and
   design/LOG.md. Then help me design ___. Write the result as a file following
   design/inbox/_TEMPLATE.md."*
2. Save what it makes into the repo on github.com: open the `design/inbox` or
   `design/mockups` folder → **Add file → Upload files** (or **Create new file** and
   paste the text) → **Commit changes**.
3. The next Codex task, or Claude chat, picks it up from the inbox automatically.
