# Celebrations

## Integration

Mount by the completion heading in Tutor, `src/app/exams/attempts/[id]/page.tsx`, Progress, and `src/app/flashcards/review/page.tsx`. Trigger on explicit lesson completion, first submitted practice score ≥ 85%, a local 3/7/14-day milestone, and the final persisted review in a deck. Replay once per completion ID.

| State | Behavior |
| --- | --- |
| Hover | Keep the result legible. |
| Active | Keep the primary next action in place. |
| Loading | Wait for persistence. |
| Success | Play once and show the result label. |
| Error | Keep failure message and retry visible. |
| Empty | Omit the decoration until an eligible event. |
| Dark | Use the dark preview tokens. |

Play the entrance for 760 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 72 px on a 1440 px laptop and 48 px at 390 px. Keep source SVG aspect ratio. No overlay or sound. The result stays visible after the 760 ms burst. Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Announce the result once and keep the decorative burst hidden from assistive tech. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)

## Built in (Claude, 2026-11-30)

Built in: `src/components/celebrate.tsx` + `.celebrate*` in `globals.css` (confetti burst with Margin in the streak pose). Used when a flashcard session completes and on exam results of 80%+. Lesson-finished and streak milestones are still to do.
