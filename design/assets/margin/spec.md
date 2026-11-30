# Margin

## Integration

Replace the visual inside `src/components/margin.tsx`. In `src/app/tutor/[topicId]/page.tsx`, map ready → thinking on request, thinking → writing on first token, writing → ready on answer completion, and ready → saved only after confirmed persistence. Swap state on the next frame. Return Saved to Ready after 850 ms. Use confused for insufficient sources, sleepy for idle, and streak-on-fire only at a confirmed milestone.

| State | Behavior |
| --- | --- |
| Hover | Keep pose still. |
| Active | Leave the wrapper non-interactive. |
| Loading | Thinking, then writing. |
| Success | Use saved with “Saved to Notes” after the save response. |
| Error | Interrupted with Retry for resumable failure. Confused with “Add a source” for missing material. |
| Empty | Ready on first visit, sleepy after idle. |
| Dark | Use the dark preview tokens. |

Play the entrance for 260 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 72 px on a 1440 px laptop and 48 px at 390 px. Keep source SVG aspect ratio. Keep the same bounding box across every pose. Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Mark the SVG aria-hidden because nearby status copy carries the meaning. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)

## Built in (Claude, 2026-11-30)

Built in: `src/components/margin.tsx` (all eight poses as inline SVG) and the `.margin*` rules in `src/app/globals.css`. Tutor uses ready/thinking/writing/saved/interrupted; setup uses ready/thinking; celebrations use streak.
