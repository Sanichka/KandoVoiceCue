# KandoVoiceCue

**KandoVoiceCue** is an open-source, 100% client-side, privacy-first teleprompter and voiceover recording studio built with React 19, TypeScript, Vite, Tailwind CSS v4, and native Web Audio & Speech APIs.

No backend, no accounts, and no server uploads — every script, filter preset, and raw audio take stays locally in your browser's **IndexedDB**.

---

## Key Features

### Two First-Class Workspace Modes
- **Video-Synced Mode (100% Backward-Compatible):** Drag-and-drop a `.json` chapter script and a local video (`.mp4`, `.webm`, `.mov`, `.mkv`). Preserves full compatibility with `chapters[]` and `speedAdjustments[]` (`slow_down`, `speed_up_or_trim`, `slow_down_or_freeze`), dynamically adjusts `video.playbackRate`, runs virtual freeze-frame holds with live countdown badges, and supports ±3s seeking, chapter looping (`L`), `0.75x–1.25x` base speed, 3-2-1 countdown, and synced Record + Play.
- **Script-Only Mode (Voiceover Without Video):** Clean layout with no empty video placeholder. Load scripts via **Markdown** (`## Headings` or `---` with inline `[stage directions]` badges excluded from word counts & tracking), **JSON** (with optional timestamps), or the built-in **Script Editor** (add, rename, reorder, split, delete parts with live word count & WPM speaking estimates). Supports **Voice-Activated Tracking**, **WPM Auto-Scroll** (`90–200 WPM`), and **Self-Paced** recording with optional Auto-Advance on Stop.

### Voice-Activated Word Tracking
- Uses `SpeechRecognition` / `webkitSpeechRecognition` (`continuous: true`, `interimResults: true`).
- Language selector: `uk-UA`, `en-US`, `en-GB`, `pl-PL`, `de-DE` (auto-suggested from project `language`).
- **Fuzzy Lookahead Matcher:** Normalizes case, punctuation, and Ukrainian apostrophe variants (`'`, `’`, `` ` ``, `ʼ`), skips `[stage directions]`, and matches within a bounded 1–8 word lookahead window to recover from ASR hiccups without false jumps.
- Automatically falls back to weighted WPM karaoke when SpeechRecognition is unsupported.

### Per-Chapter Take Manager & Recording Studio
- Microphone input device selector with toggleable studio raw constraints (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`).
- Live peak VU meter with green / amber / red clip indicator.
- Multi-take IndexedDB storage per chapter (`Take 1`, `Take 2`, …) with `<canvas>` waveform preview, filtered or raw preview playback, active/approved take selection, and chapter readiness progress (`X / N ready`).

### Non-Destructive OBS-Style Audio Filter Rack
All takes are stored **raw and unprocessed** in IndexedDB. The active filter chain applies consistently in both live take preview (`AudioContext`) and offline WAV export (`OfflineAudioContext`), with **Raw**, **Podcast Voice**, and **Broadcast Clean** presets.

- **Phase 1 (Implemented — Native Web Audio API):**
  1. **High-Pass Filter** (`BiquadFilterNode`, `40–200 Hz`, default `80 Hz`)
  2. **Compressor** (`DynamicsCompressorNode`, threshold, ratio, attack, release)
  3. **Gain** (`GainNode`, `-12 dB` to `+18 dB`)
  4. **Limiter & Peak Normalization** (brickwall ceiling `-1.0 dB` + optional peak normalization)
- **Phase 2 (Extensibility Roadmap — Plugin Slots Ready in `src/audio/filterChain.ts`):**
  - **Noise Gate** (`AudioWorklet`)
  - **RNNoise AI Noise Suppression** (WASM)
  - **3-Band Parametric EQ**

### Complete Client-Side Export Suite
- **Single Take:** 16-bit PCM `.WAV` (with OBS Filter Chain or Raw Unprocessed) or original `.WEBM`.
- **Master Stitched `.WAV`:** Sequential concatenation with configurable silence gap (`0s`, `0.3s`, `0.5s`, `1.0s`), or timeline-aligned to chapter `startSec` in Video-Synced Mode.
- **Subtitles `.SRT` (UTF-8 with BOM):** Generated from actual recorded take durations + silence gaps (Script-Only) or chapter timestamps (Video Mode).
- **DaVinci Resolve Markers:**
  - `davinci_markers.edl` (CMX 3600 EDL with Resolve color-coded marker comments)
  - `davinci_markers.csv` (Resolve Edit Index CSV with `Record In`, `Record Out`, `Color`, `Name`, `Notes`)
- **FFmpeg Concat Pack:** `concat.txt` (with `silence.wav` when gap > 0), `stitch_ffmpeg.sh`, and `stitch_ffmpeg.ps1`.
- **Full Project `.ZIP` Bundle** (via `fflate`) with configurable file checkboxes.

---

## Keyboard Shortcuts

All shortcuts bind via `KeyboardEvent.code` and work identically across **English** and **Ukrainian** keyboard layouts:

| Key | Action |
| :--- | :--- |
| `Space` | Play / Pause (or Record in Self-Paced mode / Toggle Voice Cue) |
| `M` (`KeyM`) | Start / Stop microphone recording |
| `R` (`KeyR`) | Restart current chapter / reset cue |
| `↑` / `↓` or `[` / `]` | Previous / Next chapter |
| `←` / `→` | Seek ±3 seconds (Video-Synced mode) |
| `L` (`KeyL`) | Toggle chapter loop |
| `F` (`KeyF`) | Toggle Zen / wide-text mode |
| `+` / `-` | Adjust teleprompter font size (±2px) |

---

## Script Schemas

### Markdown (Script-Only Mode)
Split sections with `## Heading` or `---`. Wrap stage directions in square brackets (`[pause 2s]`, `[slow]`, `[emphasis]`) to render muted inline badges excluded from word counts and speech tracking:

```markdown
# My Episode Title

## Intro
[smile] Welcome back to the studio! [pause 1.5s]

## Deep Dive
[slow] Here is how the filter chain keeps every take consistent.
```

### JSON (Video-Synced & Script-Only)
100% compatible with legacy `teleprompter.html` JSON (`startSec`/`endSec` are optional for Script-Only projects):

```json
{
  "name": "Product Walkthrough",
  "language": "en",
  "fps": 30,
  "readingSpeedWordsPerSec": 2.25,
  "speedAdjustments": [
    {
      "chapterId": "02_demo",
      "action": "slow_down_or_freeze",
      "priority": "required",
      "rangeStartSec": 42,
      "rangeEndSec": 46,
      "rangeLabel": "00:42–00:46",
      "recommendedSpeed": 0.4,
      "freezeHoldAtSec": 43.5,
      "freezeHoldSec": 5.0,
      "reason": "Hold freeze-frame while explaining the export modal."
    }
  ],
  "chapters": [
    {
      "id": "01_intro",
      "title": "Introduction",
      "startSec": 0,
      "endSec": 15,
      "durationSec": 15,
      "voiceoverText": "Welcome to KandoVoiceCue.",
      "wordCount": 3,
      "estimatedSpeakSec": 1.3,
      "pacingRatio": 0.09,
      "speedAdjustment": null
    }
  ]
}
```

---

## Development & Deployment

### Local Development
```bash
npm install
npm run dev
```

### Typecheck & Production Build
```bash
npm run typecheck
npm run build
npm run preview
```

### Portable Single-File Offline Build
Generates a standalone single `.html` bundle in `dist-standalone/` via `vite-plugin-singlefile`:
```bash
npm run build:standalone
```

### Cloudflare Workers Static Assets
Configured in `wrangler.jsonc` (`assets.directory = "./dist"`, SPA fallback):
```bash
npm run deploy:dry-run
npm run deploy
```

---

## License

**KandoVoiceCue** is dual-licensed under **AGPL-3.0** and a **Commercial License**. See [LICENSE](./LICENSE) for details.
