# Setup Intro

## Integration

Use in `src/app/setup/page.tsx`. Map “Meet Margin” → “Check this computer” → “Prepare your tutor” → “Create your first course” to actual setup milestones. Keep download size, progress and retry actionable. Use steps as honest checkpoints and keep the existing advanced model choice reachable.

| State | Behavior |
| --- | --- |
| Hover | Highlight the current primary action with the existing button token. |
| Active | Show which step changed, then focus its heading. |
| Loading | Use actual download bytes when available and an indeterminate label otherwise. |
| Success | Show “Tutor ready” after setup completion. |
| Error | “Setup paused” with stage-specific retry. |
| Empty | Start at Meet Margin. |
| Dark | Use the dark preview tokens. |

Play the entrance for 300 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 96 px on a 1440 px laptop and 64 px at 390 px. Keep source SVG aspect ratio.  Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Use an ordered list with aria-current="step", a labeled progress element when determinate, and visible keyboard focus. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)

## Built in (Claude, 2026-11-30)

Partly built: Margin introduces setup ("Meet Margin, your study buddy") and switches to the thinking pose while setup runs. Step-by-step milestones are still to do.
