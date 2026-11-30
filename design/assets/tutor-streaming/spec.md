# Tutor Streaming

## Integration

Pair with `src/app/tutor/[topicId]/page.tsx` while requesting or rendering a streamed response. Record status at state transitions. Preserve partial text on interruption and reconnect on return if the generation is still active.

| State | Behavior |
| --- | --- |
| Hover | Show action tooltips on focus as well. |
| Active | Keep composer position fixed. |
| Loading | Use “Looking through your course files…” then “Writing from your sources…” on first token. |
| Success | Replace loading text with result controls. Enable Save when a complete response exists. |
| Error | “Reply interrupted” and “Retry”. Preserve partial text. |
| Empty | “Ask about your course files.” |
| Dark | Use the dark preview tokens. |

Play the entrance for 180 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 72 px on a 1440 px laptop and 48 px at 390 px. Keep source SVG aspect ratio. Reserve 24 px for the phase label to prevent layout shifts. Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Use one polite live region for phase changes. Avoid announcing every token. Show Stop only if it actually stops server generation. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)
