---
status: new
from: ChatGPT
date: 2026-11-30
screens: [Home, Tutor, Course, Notes, Flashcards, Exams, Calendar, Grades, Setup, Sidebar]
priority: high
---

# Give each screen a clear next action

## What and why

Start with Tutor, Course and Setup. Keep the established brand and change the part of each screen where students decide what to do.

## Details

1. **Tutor · High / Medium**. Keep proof beside the answer. Keep source and Save to Notes adjacent. At phone width stack the sheet under the citation heading. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-tutor.svg)
2. **Course · High / Low**. Give imported files a next step. Separate file import status from syllabus confirmation. “3 files imported” and “Review 3 deadlines”. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-course.svg)
3. **Setup · High / Medium**. Show the download before starting. Use real engine and model milestones with size, required internet and offline-after-install copy. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-setup.svg)
4. **Home · Medium / Low**. One clear resumption point. Move the next deadline under Resume on phones. Render the next action from saved progress. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-home.svg)
5. **Flashcards · High / Low**. Start directly with due cards. Pin due reviews above deck setup and show “You’re caught up” after the final rating persists. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-flashcards.svg)
6. **Notes · Medium / Low**. Show what was saved and where. Show the note’s course, saved timestamp and source link in the header. Put export actions in a menu. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-notes.svg)
7. **Exams · Medium / Medium**. Make time and scope scannable. Summarize question count, topics and timer before launch. Put timed Pro disclosure inline. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-exams.svg)
8. **Calendar · Medium / Low**. Separate dates from tasks. Make Agenda default on phones. Deadline date, time and weight belong in each row. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-calendar.svg)
9. **Grades · High / Medium**. Explain both grade numbers. Separate “Course points earned” and “Average on marked work”. Show the denominator beside each metric. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-grades.svg)
10. **Sidebar · Medium / Low**. Make navigation easy to scan. Preserve the groups and active marker. Mobile drawer restores focus to Menu after Escape. [Laptop light and phone dark sketch](../mockups/2026-11-30-concept-sidebar.svg)

Use the existing paper and navy tokens, accent #2446D8 in light and #ADC1FF in dark. Use 44 px touch targets, 16 px mobile gutters and a 20–24 px gap between primary card groups. Keep layout footprints during loading. Put retry by the failed action. Use copy and icon together for empty/error states. Test the open drawer, source sheet, setup restart and keyboards at 390 px.

## Done when

- [ ] All ten screens have a named primary next action and actionable empty state.
- [ ] The source view returns focus to the selected citation.
- [ ] Reduced motion and keyboard users can complete the same path.

## Questions / decisions

None for this proposal.
