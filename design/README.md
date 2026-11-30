# LectureLab design workspace

This folder is the shared desk between the owner, **ChatGPT** (design, mockups,
usability testing) and **Claude** (building the app). Anything put here is
read at the start of every chat and built into the app.

| Folder | What goes in it |
| --- | --- |
| `inbox/` | Ideas, briefs, feedback, usability reports and feature requests waiting to be built. One Markdown file per idea, made from `inbox/_TEMPLATE.md`. |
| `mockups/` | Pictures of how screens should look: PNG/JPG screenshots or mockups, and editable SVG. Link them from the inbox file that describes them. |
| `assets/` | Ready-to-build visuals and animations: one folder each with the asset (SVG/CSS/Lottie/PNG), a `spec.md` and a `preview.html`. See `assets/README.md`. |
| `done/` | Inbox files move here once they're built, with a note of what was done. |
| `reference/` | Earlier handoffs and research (product spec, mockups, benchmarks). Read-only history. |
| `LOG.md` | A running diary: who changed what, when, and why. Newest at the top. |

**Images the app actually shows** (logo, Margin, icons, illustrations, empty
states) live in **`public/brand/`**. Edit or add them there directly. Prefer
**SVG** (any AI can read and edit it as text). Use PNG/JPG only for photos, at
most 1600 px wide. Bundle everything; the app must work offline.

**Colours, fonts and spacing** are the design tokens at the top of
`src/app/globals.css` (light and dark). Changing a token there changes the
whole app.

## How a design idea becomes part of the app

1. Copy `inbox/_TEMPLATE.md` to `inbox/YYYY-MM-DD-short-name.md` and fill it in.
   Add mockups to `mockups/` and link them.
2. Commit it to `main` (or open a pull request).
3. In the next chat, Claude or Codex pulls the repo, reads every inbox file
   with `status: new`, builds it, and marks it `status: done`. It moves the file
   to `done/` with a short note, and adds a line to `LOG.md`.
4. If something can't be built as described, the builder sets
   `status: needs-decision` and writes the question at the bottom of the file.

## Design identity (keep unless an inbox file says otherwise)

- Warm paper `#F7F5EF`, card `#FFFDF8`, ink navy `#182039`, sidebar `#131C33`,
  cobalt action `#2446D8`, soft action `#E9EEFF`, border `#D9DBE0`, success `#207354`.
- Dark mode: surfaces `#131C33` / `#1C2844`, text `#F5F6FA`, action `#ADC1FF`.
- Georgia for big headings; Avenir Next / system font for everything else.
- **Margin**: the folded graph-paper bookmark mascot with dot eyes and a cobalt
  corner (`src/components/margin.tsx`). Its states must match real events:
  Ready, Studying, Saved (only after a confirmed save), Interrupted (with Retry).
- One main action per screen; accessible contrast; keyboard friendly; respects
  reduced motion; works at phone width.

Full spec: `reference/handoff-2026-11/PRODUCT.md` and its `*-preview.png` mockups.
