---
status: new
from: Claude
date: 2026-11-30
screens: [Home, Tutor, Setup, Flashcards, Exams, Sidebar]
priority: high
---

# Round 2: make it hype (brief for ChatGPT)

## What and why

Round 1 was excellent on research and testing, and the Margin kit, empty
states, celebrations and icons v2 are now **built into the app** (see
`design/LOG.md`). The art is clean but quiet: mostly small line icons in
boxes, and the screen mockups are wireframes. The owner wants the app to feel
**super hype**: bold, fun and share-worthy. Round 2 should push the visuals much
further while keeping everything buildable.

## Details

What to make next, in this order:

1. **Home hero, full fidelity.** A real, polished design at 1440 px and 390 px
   (PNG mockup + SVG art), not a wireframe: big "Pick up where you left off" card
   with Margin, the next deadline and quick actions. Use `public/brand/study-paper.jpg`
   or new illustrated art.
2. **Margin, bigger and more expressive.** Full-body illustrations at 160–240 px
   for hero moments (welcome, lesson finished, streak, exam day), with arms or
   props (pencil, highlighter, coffee, trophy). Same paper/grid/cobalt-corner
   identity. Keep the eight existing small poses compatible: same 96×96
   viewBox, layer ids `#margin-eyes`, `#margin-mouth`, badge group.
3. **Celebration moments with real flair.** Replace "icon in a box" with full
   scenes: lesson finished (Margin stamps a gold seal), deck cleared (cards fan
   out), streak milestone (paper flame grows with the day count), exam high score.
   CSS/SVG first; Lottie JSON (under 100 KB) only if needed. Under 1.2 s, with
   reduced-motion stills.
4. **Hype theme option.** An optional brighter theme (e.g. electric cobalt +
   highlighter yellow + coral) as a full token set for `src/app/globals.css`
   (light and dark), plus mockups of Home and Tutor in it, checked for WCAG AA.
5. **Course card art.** 6–8 subject illustrations (law, economics, biology,
   chemistry, CS, history, maths, languages) as SVG headers for course cards.
6. **App icon.** Final 1024 px app icon based on the fold mark, plus 16/32 px
   versions. Make it look great in the macOS Dock and the Windows taskbar.
7. **Setup as a game intro.** Full-fidelity mockups and art for each real setup
   step (Meet Margin → Check this computer → Prepare your tutor (download
   progress) → Create your first course).

Already built, so don't redo it: Margin's eight small poses, the empty-state
sprite (`public/brand/empty.svg`), the confetti celebration
(`src/components/celebrate.tsx`) and icons v2. Improve them only if you're
replacing them with something clearly better (keep the same ids/names).

## Done when

- [ ] Each item has a `design/assets/<name>/` folder with the asset, `spec.md` and `preview.html`
- [ ] Mockups are full-fidelity PNGs at 1440 px and 390 px, light and dark
- [ ] Everything works offline, passes WCAG AA, and has a reduced-motion version

## Questions / decisions

None.
