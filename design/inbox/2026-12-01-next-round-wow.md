---
status: new
from: owner + Claude
date: 2026-12-01
screens: [Knowledge map, Home, Arcade, Sidebar, Settings, Courses]
priority: high
---

# Next round: make it look futuristic, give rewards a purpose, more games

## What and why

Owner feedback on v0.6.0: still feels flat and bland. Wants glowing, futuristic
visuals; a knowledge map that feels like flying through a 3D space; a clear
answer to "why do XP, levels and streaks matter?"; more arcade games; and an
"instant folder" link to the computer instead of uploading by hand. Use free
open-source projects wherever possible (check every licence: MIT/Apache/BSD/ISC/OFL/CC0 only).

## Details (build in this order)

1. **Knowledge map v2: a 3D space you fly through**
   - 3D as the default. Bloom glow on nodes (three.js UnrealBloomPass via the
     react-force-graph-3d `postProcessingComposer`), floating text labels
     (three-spritetext, MIT), star-field background, slow auto-orbit when idle.
   - Click a topic: the camera flies to it and a glass side panel lists its
     files, pages/slides, notes, decks and recordings, each one click to open.
   - Files appear as their own nodes around their topic (already in the data).
   - **Demo vault**: `npm run demo` seeds 3–4 courses and 40+ topics with
     files, notes and decks, so the map looks full in screenshots and testing.
2. **Design system "glow"**
   - Glass panels, neon cobalt/violet gradients, animated borders and
     backgrounds. Candidates to evaluate (verify licences first): Magic UI
     (MIT, border beams, sparkles, meteors, particles), tsParticles (MIT,
     backgrounds), Motion (MIT) for page transitions. An optional "Neon"
     theme next to light/dark.
3. **Rewards with a purpose** (answer to "why level up?")
   - XP and coins unlock **cosmetics**: app themes (Neon, Aurora, Midnight),
     Margin outfits, map effects, confetti styles.
   - Levels unlock **arcade games and modes**.
   - **Streak freezes** earned by studying, so a missed day doesn't reset the streak.
   - **Daily quests** ("review 20 cards, finish a lesson") for bonus XP.
   - **Exam readiness meter** per course: the real reward ("you're 72% ready").
   - **Study Wrapped**: a weekly shareable image card.
4. **More arcade games** from the student's own cards: Gravity (terms fall,
   type the answer before they land, like Quizlet's Gravity), Boss battle (an
   exam as a boss with HP; right answers deal damage), Memory flip, a
   Wordle-style key-term game, Asteroid shooter (shoot the right definition).
5. **Watched folder ("instant directory")**: in the desktop app, link a
   folder on the computer to a course; new or changed slides and PDFs are
   imported automatically (Electron folder picker + chokidar, MIT).
6. Also good: exam countdown mode, "explain it back" (Feynman check, AI marks
   what you missed), phone companion (needs a server: owner decision).

## Done when

- [ ] Screenshots of a full demo vault in 3D look like a sci-fi star map
- [ ] Every reward has a visible thing it unlocks
- [ ] At least two new arcade games
- [ ] Linking a folder auto-imports new files

## Questions / decisions

Phone companion needs hosting (owner decision, later).

## Progress (Claude, 2026-12-01)

Built so far (items 1, 3 and 4 in part):
- Knowledge map v2: 3D by default with bloom glow, star field, floating labels, idle orbit, fly-to on click, and a side panel listing each topic's files, notes, decks and recordings.
- Demo vault: `npm run demo` now fills 5 courses, 51 topics, files, notes, decks, recordings and some XP history.
- Rewards page (sidebar level card opens it): Neon look (level 2), Gravity game (level 3), Aurora look (level 4), Margin's shades (level 5), Boss battle teaser (level 7). Daily quests with bonus XP, shown on Home and Rewards.
- Gravity arcade game: questions fall, pick the answer (keys 1–4) before they land; it speeds up.

Still to do: watched folder (item 5), streak freezes, exam readiness meter, Study Wrapped, Boss battle and more games, and the glow library evaluation (Magic UI, tsParticles).
