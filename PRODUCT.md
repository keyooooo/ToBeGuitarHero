# ToBeGuitarHero

## Product Truth

ToBeGuitarHero is a local-first, open-source electric guitar practice workstation built for the browser (TypeScript + React + Vite + Web Audio API).

## Primary User & Context

- **Player**: Returning electric guitarist (1.5-year hiatus, relearning fundamentals, rhythm, fretboard/theory, and songs) who is also a software engineer.
- **Physical setup**: Windows PC connected via Bluetooth to a guitar amplifier. Practice audio (metronome, drum grooves, reference tuning tones, fretboard preview tones) plays from the browser through the amp alongside the electric guitar.
- **Workflow**: Daily 15–30 minute structured practice sessions, checking local guitar method PDFs inside the same workspace, logging daily BPM progress and Markdown reflections, and consulting an AI guitar tutor (Kimi / OpenAI-compatible API) directly on highlighted text, cropped tab/chord screenshots, or weekly practice summaries.

## Surfaces & Modes

1. **Top Transport Bar (Operate)**: Always-present rhythm & audio control strip — precision Web Audio metronome, drum loops, Speed Trainer (auto BPM ramp), Gap Click (muted bars), Tap Tempo, and quick tuner access.
2. **Today's Practice & Journal (Operate / Read)**: Editable daily practice checklist linked to the transport bar BPM & session countdown, GitHub-style practice heatmap, BPM progress history, and Markdown daily practice journal with export/backup.
3. **PDF Method Bookshelf (Read / Operate)**: Local IndexedDB bookshelf for personal guitar PDFs (never committed to Git), embedded PDF.js reader with optional dark eye-care mode, text selection ask-AI popover, and canvas region crop-to-ask for scanned tabs and chord diagrams.
4. **Fretboard & Tuner (Operate)**: Interactive 24-fret electric guitar fretboard with scale/chord overlays, note-name/interval toggle, pluck audio synthesis, 6-string reference pitch player, and optional microphone chromatic tuner.
5. **AI Guitar Tutor Drawer (Operate / Read)**: Slide-out streaming chat drawer powered by Kimi / OpenAI-compatible API via local Vite proxy (or zero-key prompt copy fallback), with one-click save to today's journal.
