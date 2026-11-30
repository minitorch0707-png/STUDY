# Icons V2

## Integration

Replace `public/brand/icons.svg` when integrating. Keep legacy symbol IDs. Add citation, activity, offline and resume for explicit controls in `src/components/shell.tsx` and Tutor.

| State | Behavior |
| --- | --- |
| Hover | Inherit control foreground. |
| Active | Use active navigation foreground. |
| Loading | Keep the icon; add status text as needed. |
| Success | Use the current control foreground. |
| Error | Keep the error label visible. |
| Empty | Use the screen’s empty-state illustration. |
| Dark | Use the dark preview tokens. |

Play the entrance for 160 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 24 px on a 1440 px laptop and 24 px at 390 px. Keep source SVG aspect ratio.  Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Hide icons on adjacent labeled controls. Name icon-only controls with aria-label. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)

## Built in (Claude, 2026-11-30)

Built in: replaced `public/brand/icons.svg` (same ids, plus citation, activity, offline, resume).
