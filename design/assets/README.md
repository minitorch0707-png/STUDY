# Ready-to-build assets

One folder per asset: `design/assets/<name>/` with the asset (SVG / CSS /
Lottie JSON / PNG), a `spec.md` (where it goes, triggers, states, timing,
sizes, accessibility) and a `preview.html` that shows it working.

When an asset is built into the app, the shipped copy moves to `public/brand/`
(images) or `src/app/globals.css` / a component (animations), and its `spec.md`
gets a "Built in" note with the file paths.
