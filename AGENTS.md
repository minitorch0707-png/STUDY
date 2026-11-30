<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Start of every session (Claude, Codex, ChatGPT)

1. `git pull origin main` so you have the latest ideas and images.
2. Read `design/README.md`, then every file in `design/inbox/` (except
   `_TEMPLATE.md`). Files with `status: new` are work to do. Look at the
   mockups they link in `design/mockups/`.
3. Tell the owner, in plain English, what's waiting in the inbox before starting
   other work, unless they asked for something specific.
4. When you build an inbox item: follow it, then set `status: done`, add a short
   "What was built" note at the bottom, move it to `design/done/`, and add a line
   to `design/LOG.md`. If it can't be built as written, set
   `status: needs-decision` and write the question in the file.
5. App images live in `public/brand/` (prefer SVG). Colours and fonts are the
   tokens at the top of `src/app/globals.css`. The app must work offline: never add
   web fonts, CDNs, trackers or remote images.
6. To try the app without the local AI: `npm run demo` (sample courses) or
   `npm run demo -- --fresh` (first-run setup), then open http://127.0.0.1:3000.
7. Before you hand anything over, `npm run lint`, `npm test` and `npm run build` must pass.
   The owner is not a programmer: explain changes in plain English.
