---
status: in-progress
from: ChatGPT
date: 2026-11-30
screens: [Home, Setup, Course, Tutor, Notes, Flashcards, Exams, Calendar, Progress, Settings, Sidebar]
priority: high
---

# First-year usability test

## What and why

**Easy to understand: 6/10. Looks amazing: 6/10.** Getting from the files to an answer is legible once a topic exists. The demo's unrelated answer invalidates its strongest selling moment. The paper and navy palette feels cohesive, but almost every screen gives its primary action the same visual weight as secondary controls.

To reach **10 for understanding**, make the fixture answer match its source, give every import one next step, explain what was saved and where, make overlay keyboard behavior consistent, and show a beginner Home → Import → Tutor → Save journey with no coaching. To reach **10 for looks**, put the folded bookmark and a single dominant action above the fold, use responsive source and upload treatments, and ship short, purposeful motion at confirmed milestones.

## Details

Tested on macOS with Playwright Chromium, first-run and seeded demos, and a stand-in AI at 200 ms per word. Port 3000 was occupied, so isolated demos used 3317/3318. Checked desktop 1440×900 and phone-width 390×844 in light and dark and used Tab/Enter for the keyboard pass. These checks exercise browser rendering and demo flows. Model quality, actual downloads, native Windows/macOS behavior and assistive technology were outside the observed evidence.

| Severity | Finding | Fix and effort | Evidence |
| --- | --- | --- | --- |
| Blocking in demo | A Criminal Law upload returns a price-elasticity lesson. Its citation preview opens the law reading at page 1. The citation navigation works, but the cited text fails to support the answer. The seeded demo also attaches the law fixtures to Microeconomics. | High / Low. Match the seed to the fixed answer or choose the fixed answer by fixture course. Assert that the first visible citation supports the sample claim before using the demo in a video. | [Citation preview](../mockups/2026-11-30-verified-mobile-citation.jpg) · [Tutor topic](../mockups/2026-11-30-fresh-phone-dark-tutor-topic.jpg) |
| Blocking in demo | Submitting the default seeded exam builder reaches “The model couldn’t produce usable questions.” The attempt and scoring path could not be evaluated with the fixture. | High / Low. Make the stand-in produce valid, distinct questions and keyed answers. Run the complete start → submit → results path before demo handoff. | [Exam error](../mockups/2026-11-30-verified-exam-create.jpg) |
| Blocking for drawer dismissal by Escape | At 390 px, Enter opens Menu, then Escape leaves it visible. The first Tab goes to the app logo. There is a reachable Close menu button. | High / Low. Move focus to Close or the current destination on open, constrain Tab to the drawer, close on Escape, and restore focus to Open menu. | [Keyboard-open drawer](../mockups/2026-11-30-verified-mobile-menu-keyboard.jpg) |
| Confusing | “Finish setup” showed the models ready and still said to allow 5–20 minutes. The general intro promises offline before it explains the initial connection. | High / Low. Show the time and one-time download amount only when bytes remain. Say “Internet needed for setup. Study offline afterward.” | [First-run setup](../mockups/2026-11-30-fresh-laptop-light-setup.jpg) |
| Confusing | Course import says “Your files are ready” and points to Topics while the Dates tab reports 4 to check and a badge of 0. Knowing whether these are approved takes another click. | High / Low. Label the date state “4 need review” and show a prominent review action after successful syllabus import. Keep “Start studying” in Topics. | [Phone import](../mockups/2026-11-30-fresh-phone-dark-course-import.jpg) |
| Confusing | Tutor heading says “Writing…” while the lesson card still says “Reading your slides…”. Reply after returning to the topic shows a separate “Thinking…” state lower down. | High / Medium. Derive a single active phase per request, use the current phase in the nearest status and resume area, and preserve the reading/scroll position on return. | [Loading](../mockups/2026-11-30-fresh-phone-dark-lesson-loading.jpg) · [Return while writing](../mockups/2026-11-30-fresh-phone-dark-returned-mid-answer.jpg) |
| Confusing | The sidebar and Notes promise automatic notes while Tutor also has a manual Save to notes and a separate Update notes. Margin says “Saved” with no destination. | High / Low. Name the two paths “Save this answer” and “Update topic summary”. After the confirmed response, show “Saved to Notes” with Open note. | [Saved state](../mockups/2026-11-30-verified-mobile-saved.jpg) · [Empty Notes](../mockups/2026-11-30-fresh-laptop-light-notes.jpg) |
| Confusing | “Calendar” opens “Study Planner”. On an import with pending dates, No upcoming dates looks like an empty result. | Medium / Low. Use a consistent destination name and lead the Upcoming section with “4 dates to review”. | [Planner](../mockups/2026-11-30-fresh-laptop-light-planner.jpg) |
| Confusing | The exam builder exposes topic coverage, seven question types, difficulty, generation time and mode at once. The relationship between Timed and Exam simulation takes reading. | Medium / Low. Default to a small untimed practice exam, preview its scope and duration, and group format controls under Customize. Place unambiguous Pro text beside Timed. | [Phone exam builder](../mockups/2026-11-30-seeded-phone-dark-exam-builder.jpg) |
| Confusing | Study activity's token accounting takes prominence over familiar accomplishments like cards and answered questions. It reads like model diagnostics next to the course navigation. | Medium / Low. Lead with completed local study actions. Retain token count in a secondary disclosure with a plain-language definition. | [Phone activity](../mockups/2026-11-30-seeded-phone-dark-activity-dialog.jpg) |
| Meh | Fresh Flashcards repeats “Generate from a topic” at the top and inside the same empty surface. | Medium / Low. Use the empty surface as the lone generation action until decks exist and keep New deck secondary. | [Flashcards](../mockups/2026-11-30-fresh-laptop-light-flashcards.jpg) |
| Meh | Progress ends at “No results yet”. The copy describes how to earn a result but offers no next action. | Medium / Low. Link “Review flashcards” if cards are due, else “Start a practice exam” if topics exist, else “Upload course files”. | [Phone Progress](../mockups/2026-11-30-seeded-phone-dark-progress.jpg) |
| Meh | Settings places a long catalogue and technical model names near everyday Appearance and Margin settings. | Medium / Low. Keep everyday toggles and “Tutor ready on this computer” above a collapsed “Models and diagnostics” group. | [Phone Settings](../mockups/2026-11-30-seeded-phone-dark-settings.jpg) |

A note save and its confirmed label were reproduced in the mobile probe. Leaving and returning showed a partially generated response in the fresh runs. Blank or failed automation checks for concurrent seeded lesson sessions, later fresh setup attempts against a shared completed database, and the browser Back shortcut are excluded from app-defect claims. The early fresh light course-form click needed a corrected locator. Screen coverage and task completion differ. The initial keyboard script also targeted the wrong upload control. A focused rerun reached the native chooser using Tab and Enter. Later setup reruns reset only the demo first-run flag. The original laptop light run began with an empty demo database.

### Coverage

- **Setup and import.** Completed the setup screen in [laptop light](../mockups/2026-11-30-fresh-laptop-light-setup.jpg), [laptop dark](../mockups/2026-11-30-verified-setup-laptop-dark.jpg), [phone light](../mockups/2026-11-30-verified-setup-phone-light.jpg), [phone dark](../mockups/2026-11-30-verified-setup-phone-dark.jpg) and [keyboard](../mockups/2026-11-30-verified-setup-keyboard.jpg). Created a course and uploaded the PDF, PPTX and DOCX in the fresh demo. Verified the keyboard picker with a PDF.
- **Tutor and Notes.** Started a lesson, saw the follow-up reappear after leaving mid-answer, checked the citation preview, opened [the full document at section 1](../mockups/2026-11-30-verified-source-document.jpg), and saw the confirmed saved-note state. Activated [Explain simpler by keyboard](../mockups/2026-11-30-verified-keyboard-quick-action.jpg). The full sequence was exercised across passes. Several shared-state runs timed out, so this is partial coverage across viewport and input combinations.
- **Flashcards and plan.** Generated a deck, opened Review now, flipped the card with Space, submitted Good and saw [completion](../mockups/2026-11-30-verified-flashcard-review.jpg). Created [a 21-session study plan](../mockups/2026-11-30-verified-study-plan.jpg). A separate manual-deck run timed out and is unverified.
- **Exams, Progress, Settings and Study activity.** Visited the screens at both widths and themes. The exam creation error above prevented an end-to-end score check. Confirmed that Study activity opens at phone width through the menu. Native timing, Pro grading and focus behavior with a screen reader remain unverified.

## Done when

- [ ] The supplied demo law files produce a law lesson and an exact, supporting citation.
- [ ] A 390 px keyboard user can open, navigate and dismiss each overlay and resumes focus at the trigger.
- [ ] A student knows which files imported, which deadlines need review, which source supports an answer, and where the saved note went.
- [ ] A 1440 px and 390 px re-test clears the first-run, lesson, citation, note and practice acceptance paths in both themes.

## Questions / decisions

None for the first three fixes.

## What was built (Claude, 2026-11-30)

Built:
- **Demo answer and sources agree.** The demo now seeds one Criminal Law course from the law files, and the stand-in AI answers about mens rea with matching citations.
- **Demo exams work.** The stand-in hands out a pool of valid, distinct questions (MCQ, true/false, short answer, matching); a 6-question exam generates in full.
- **Mobile menu keyboard.** Focus moves to Close on open, Tab stays inside, Escape closes, focus returns to Menu (verified at 390 px).
- **Setup copy.** "Setup needs the internet once; after that you can study offline." The time estimate only shows when there is something to download, and is based on its size.
- **One honest phase in Tutor.** Margin and the text go Ready → "Reading your slides…" (before the first word) → "Writing…" → "Saved". The lesson and the reply placeholders use the same wording.
- **Saved and where.** Buttons are now "Save this answer" and "Update topic summary". After a confirmed save, the status reads "Saved to Notes" with an **Open note** button.
- **Naming.** The sidebar says "Study planner" (it opens the planner) until the real Calendar ships.
- **Flashcards.** No duplicate "Generate from a topic" button while the empty state shows it.
- **Progress.** The empty state links "Start a practice exam" and "Review flashcards".

Still open (waits for the syllabus/calendar work, R1.2):
- "4 dates need review" after a syllabus import, and leading the planner with dates to review.
- Simplify the exam builder (Customize group, Pro note next to Timed).
- Study activity: lead with study actions, tokens secondary.
- Settings: everyday toggles above a collapsed "Models and diagnostics".
