<div align="center">

# 🎓 LectureLab

**Turn your lecture slides into a private AI tutor, practice exams and flashcards.**

A free desktop app for Mac and Windows. The AI runs on *your* computer: no subscription, no account, and your course files never leave your laptop.

### [⬇ Download for Mac](https://github.com/minitorch0707-png/study/releases/latest/download/LectureLab-Mac.dmg) &nbsp;·&nbsp; [⬇ Download for Windows](https://github.com/minitorch0707-png/study/releases/latest/download/LectureLab-Windows-Setup.exe) &nbsp;·&nbsp; [⬇ Chromebook](#chromebook)

<sub>Mac: Apple Silicon (M1 or newer) · Windows 10/11 (64-bit) · 8 GB memory minimum, 16 GB recommended · ~6 GB free space</sub>

![LectureLab AI tutor teaching from lecture slides](docs/screenshots/ai-tutor-lesson.png)

</div>

## Get started in 3 steps

1. **Download** the app for your computer using the links above.
2. **Install it.**
   - **Mac:** open the downloaded file and drag LectureLab into Applications. The first time you open it, macOS may say it can't verify the app. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. You only do this once.
   - **Windows:** run the installer. If you see "Windows protected your PC", click **More info → Run anyway**. You only do this once.
3. **Click "Set everything up".** LectureLab downloads its free AI (about 4 GB, one time) and picks the right size for your computer. Then follow the **Getting started** checklist on the Home screen.

That's it. No Terminal, no accounts. Updates arrive inside the app.

## Chromebook

LectureLab runs on Chromebooks through ChromeOS's built-in Linux.

1. **Turn on Linux** (one time): Settings → About ChromeOS → Developers → Linux development environment → **Set up**. Give it at least 15 GB of disk.
2. **Download the app**: most Chromebooks use [LectureLab-Chromebook-amd64.deb](https://github.com/minitorch0707-png/study/releases/latest/download/LectureLab-Chromebook-amd64.deb). ARM Chromebooks (MediaTek or Snapdragon processors) use [LectureLab-Chromebook-arm64.deb](https://github.com/minitorch0707-png/study/releases/latest/download/LectureLab-Chromebook-arm64.deb). Not sure? Settings → About ChromeOS → Additional details shows the processor.
3. **Install**: open the file in the Files app and choose **Install with Linux**. LectureLab appears in the launcher under **Linux apps**.
4. **Share your course files with Linux** so you can upload them: in Files, right-click a folder → **Share with Linux**.

Chromebooks with 4–6 GB of memory automatically get the smaller AI model. Updates: the app tells you when a new version is out; open the new file the same way and your courses are kept.

## What it does

| | |
|---|---|
| 🧑‍🏫 **AI Tutor**: lessons built from *your* slides. Every claim links back to the exact slide or page. Ask follow-ups, or hit *Explain simpler*, *Give me an example* or *Quiz me*. | ![Tutor](docs/screenshots/source-slide.png) |
| 🗒️ **Automatic notes**: every conversation with the tutor becomes tidy study notes (key ideas, definitions, examples, your questions) that you can edit, search, print or download. | ![Notes](docs/screenshots/notes.png) |
| 📝 **Practice exams**: multiple choice, true/false, short answer, essays and more, with clear rubric feedback that shows what you missed. | ![Exam feedback](docs/screenshots/exam-written-feedback.png) |
| 🃏 **Flashcards**: made from your material, with spaced repetition so cards come back just before you'd forget them. | ![Flashcard](docs/screenshots/flashcard.png) |
| 📅 **Study planner**: finds exam dates in your syllabus and builds a day-by-day plan around your weakest topics. | ![Planner](docs/screenshots/study-plan.png) |
| 📈 **Progress**: strengths and weaknesses per topic, based on your real answers. | ![Progress](docs/screenshots/progress.png) |

Reads **PowerPoint (.pptx and old .ppt), PDF, Word (.docx and old .doc)**, OpenDocument, RTF, text and markdown, web pages, e-books (EPUB), CSV, and photos of notes or whiteboards (with the optional image reader). Got a Keynote file or a Google Slides link? The app tells you exactly how to export it.

## Free and Pro

| Free | Pro: $5 |
|---|---|
| 2 courses with the AI tutor, quizzes, flashcards and progress | **Unlimited courses** |
| Mark your own written answers with the rubric | **AI marks your written answers** |
| | **Timed exam simulations** |
| | **Study planner and Exam Cram** |

Both run 100% on your computer. Unlock Pro from inside the app (**Settings → LectureLab Pro**).

## Privacy

Your files, quizzes, recordings and progress are stored only on your computer, and the AI runs there too. Lecture recordings are transcribed on your computer, and the raw audio is deleted as soon as each piece is transcribed. The only internet use: the one-time AI downloads (the tutor model, plus, from Hugging Face, the speech-to-text model the first time you record and the voice model the first time you use Listen), update checks, checking a Pro key, and (if you ask) finding YouTube or Wikipedia links for a topic.

## Status

LectureLab is **early (alpha)**: useful today and improving quickly. Scanned PDFs (photos of pages) can't be read yet. Answers come from a small local AI, so check the slide citations.

Found a problem? In the app, open **Settings → Help & diagnostics → Copy diagnostics**, then [open an issue](https://github.com/minitorch0707-png/study/issues/new/choose) and paste it in.

---

## For developers

<details>
<summary><b>Run from source</b></summary>

Requires [Node.js 22](https://nodejs.org). The app installs its own AI engine on first run, or uses [Ollama](https://ollama.com) if you already have it.

```bash
npm install
```

```bash
npm run dev
```

Open http://127.0.0.1:3000. To run the desktop app from source: `npm install --prefix desktop`, then `npm run desktop:start`.

```bash
npm run typecheck && npm run lint && npm test
```

</details>

| Folder | What's inside |
|---|---|
| [`src/app`](src/app) | Pages (dashboard, tutor, exams…) and the local API (`src/app/api`) |
| [`src/components`](src/components) | UI building blocks |
| [`src/lib/ingest`](src/lib/ingest) | Reads PDF, PowerPoint and Word files |
| [`src/lib/rag`](src/lib/rag) | Search over your materials |
| [`src/lib/ai`](src/lib/ai) | Talks to the AI. **All prompts are in [`prompts.ts`](src/lib/ai/prompts.ts)** |
| [`src/lib/engine.ts`](src/lib/engine.ts) | Downloads and runs the private AI engine |
| [`src/lib/learning`](src/lib/learning) | Flashcard scheduling, mastery scores, grading, planner |
| [`src/lib/product.ts`](src/lib/product.ts) | **Price, store and Free vs Pro settings** |
| [`desktop`](desktop) | The Mac/Windows app shell (Electron) |
| [`docs`](docs) | [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Selling Pro](docs/SELLING.md) · [Releasing](docs/RELEASING.md) · [Business plan](docs/BUSINESS.md) · [Design brief](docs/DESIGN_BRIEF.md) |

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
