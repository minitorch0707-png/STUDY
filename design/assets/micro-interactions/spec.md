# Micro Interactions

## Integration

Attach to the existing components in `src/components/ui.tsx`, navigation in `src/components/shell.tsx`, and resume/course cards. Use `.ll-toggle`, `.ll-checkbox`, and `.ll-progress` on the native elements. Set `data-confirmed="true"` on a committed progress update. Map toggle and checkbox via their checked property. For real tabs use tablist/tabpanel semantics and arrow-key navigation; the single preview control demonstrates pressed styling.

| State | Behavior |
| --- | --- |
| Hover | Raise interactive cards by 2 px for fine pointers. |
| Active | Compress the pressed control to 98%. Keep selected tab visibly marked. |
| Loading | Disable submission while busy and keep the label width. |
| Success | Update only after the saved setting or progress change is confirmed. |
| Error | Rollback optimistic state and show the existing error message. |
| Empty | Disabled controls remain still; provide the reason near the control. |
| Dark | Use the dark preview tokens. |

Play the entrance for 140 ms with `cubic-bezier(.2,.75,.25,1)`. The default asset width is 44 px on a 1440 px laptop and 44 px at 390 px. Keep source SVG aspect ratio.  Apply the root class to the visual wrapper and key persistent event animations by the event ID. Use inline SVG for theme overrides.

## Accessibility

Preserve native input semantics. Keep a visible focus outline. Target 44 px on touch. Label progress and expose its current value. Keep visible copy outside the art. Light uses #182039 text on #FFFDF8 with #2446D8 accents. Dark uses #F5F6FA on #1C2844 with #ADC1FF accents. The reduced-motion rule keeps the final visual state and text available immediately.

Original LectureLab project artwork. No external fonts, scripts, or assets. Use and modify with LectureLab.

[Interactive preview](preview.html)

![Preview in light and dark](preview.png)
