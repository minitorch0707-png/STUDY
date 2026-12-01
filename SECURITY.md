# Security

LectureLab is a local-first study app. Your courses, files, notes and AI
models stay on your computer. This page explains what we protect, how, and how
to report a problem.

## Reporting a problem

Please report security issues privately through GitHub's **"Report a
vulnerability"** button on this repository (Security tab → Advisories). Don't
open a public issue for a security problem. We aim to reply within 7 days and to
ship a fix or a clear workaround for confirmed issues as soon as we can.

In scope: the desktop app (Mac and Windows), its local server, the updater,
course import/export, and the Study Showdown room. Out of scope: Ollama itself,
third-party AI providers you choose to connect, and your operating system.

## How the app is built to be safe

- **Local only by default.** The app's server listens on 127.0.0.1, so other
  devices can't reach your vault. Nothing is uploaded unless you turn on an
  optional online feature (such as a cloud AI provider or web search).
- **Study Showdown** runs a *separate* small server on your Wi-Fi only while you
  host. It serves just the quiz page, the game and scores. Every request needs
  the invite key, answers stay on the host until each reveal, and the room
  closes when you end the game. It can't reach files, notes or the tutor.
- **Desktop app:** context isolation and sandboxing are on; outside links open
  in your normal browser.
- **Untrusted input:** uploaded files, imported ZIPs and AI responses are treated
  as untrusted. Uploads are size-limited and type-checked; imports only read the
  paths listed in their manifest; source text is fenced off in AI prompts.
- **Updates:** downloads are checked against the SHA-512 published with each
  release before anything is replaced.
- **Privacy:** diagnostics and the Study activity panel never include file
  contents, prompts, answers or course names.

## Known gaps (being worked on)

- The Mac app is not yet signed with an Apple Developer ID or notarized, and the
  Windows installer is not yet code-signed. Only download LectureLab from this
  repository's Releases page.
- Update metadata is checksum-verified but not yet signature-verified.
