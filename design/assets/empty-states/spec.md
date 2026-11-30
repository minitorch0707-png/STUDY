# Empty States

## Integration

Mount in Home/Courses, Notes, Flashcards/Review, Exams, Course, Planner, Progress, Tutor, and `src/components/activity.tsx`. For grades use Course → Grades. Distinguish empty collection from completed review. Headline/action pairs: “No courses yet” / “Create course”; “No notes yet” / “Open Tutor”; “You’re caught up” / “Browse decks”; “No practice exams yet” / “Create exam”; “No course files yet” / “Upload files”; “No deadlines yet” / “Add event”; “No study history yet” / “Open Tutor”; “No study activity yet” / “Close”; “No topics yet” / “Upload files”; “No decks yet” / “Create deck”; “No grades yet” / “Add assessment”; “No study plan yet” / “Create plan”.

| State | Behavior |
| --- | --- |
| Hover | Illustration stays still. |
| Active | Use existing action button behavior. |
| Loading | Show existing loading status while fetching. |
| Success | Remove empty art once an item renders. |
| Error | Render a specific error with retry instead of the empty placeholder. |
| Empty | Show one illustration, one headline and one action. |
| Dark | Use the dark preview tokens. |

Play the entrance for 260 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 72 px on a 1440 px laptop and 48 px at 390 px. Keep source SVG aspect ratio.  Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Decorative illustrations have empty alt. Give the button and heading real text. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)

## Built in (Claude, 2026-11-30)

Built in: `public/brand/empty.svg` (sprite of all 12) and `EmptyState art="…"` in `src/components/ui.tsx`, with a small Margin beside each. Used on Courses, Tutor, Notes, Flashcards, Exams, Planner and Progress.
