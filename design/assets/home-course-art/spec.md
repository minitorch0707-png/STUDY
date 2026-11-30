# Home Course Art

## Integration

Place the hero to the right of Resume on `src/app/page.tsx`, behind a separate art cell. Use reading or problem-set motifs in `src/app/courses/page.tsx`. Recommend the fold app icon and render platform-appropriate sizes from that SVG for the desktop build after selection.

| State | Behavior |
| --- | --- |
| Hover | Keep art at rest. |
| Active | Keep artwork outside focus outline. |
| Loading | Reserve the art cell footprint. |
| Success | Show the regular resume heading. |
| Error | Keep error text beside the primary action. |
| Empty | Use the no-courses illustration. |
| Dark | Use the dark preview tokens. |

Play the entrance for 260 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 300 px on a 1440 px laptop and 156 px at 390 px. Keep source SVG aspect ratio. Mobile places the hero below the action when the two would collide. Course art is 56/40 px. Evaluate app icons at 16, 32, 128 and 512 px. Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Treat each illustration as decorative when its card has a heading. Use “LectureLab” as the app identity in platform metadata. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)
