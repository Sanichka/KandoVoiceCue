# KandoVoiceCue

**Live Online App:** [https://kando-voice-cue.vercel.app/](https://kando-voice-cue.vercel.app/) — use KandoVoiceCue directly in your browser with zero setup (100% client-side, nothing is uploaded).

**KandoVoiceCue** is an open-source, 100% client-side, privacy-first teleprompter and voiceover recording studio built with React 19, TypeScript, Vite, Tailwind CSS v4, and native Web Audio & Speech APIs.

No backend, no accounts, and no server uploads — every script, filter preset, trim range, and raw audio take stays locally in your browser's **IndexedDB**.

---

## Key Features

### Two First-Class Workspace Modes
- **Video-Synced Mode (100% Backward-Compatible):** Drag-and-drop a `.json` chapter script (or `.srt`/`.vtt` subtitles) and a local video (`.mp4`, `.webm`, `.mov`, `.mkv`). Preserves full compatibility with `chapters[]` and `speedAdjustments[]` (`slow_down`, `speed_up_or_trim`, `slow_down_or_freeze`), dynamically adjusts `video.playbackRate`, runs virtual freeze-frame holds with live countdown badges, and shows a **Real-Time Timing Drift Indicator** (`+1.2s behind`, `On pace`, `-0.8s ahead`) when voice tracking is active alongside video playback.
- **Script-Only Mode (Voiceover Without Video):** Clean layout with no empty video placeholder. Load scripts via **Markdown** (`## Headings` or `---` with inline `[stage directions]` badges excluded from word counts & tracking), **`.SRT` / `.VTT` Subtitles** (dubbing / localization workflow), **JSON** (with optional timestamps), or the built-in **Script Editor** (add, rename, reorder, split, delete parts with live word count & WPM estimates). Supports **Voice-Activated Tracking**, **WPM Auto-Scroll** (`90–200 WPM`), and **Self-Paced** recording with optional Auto-Advance on Stop.

### Pre-Recording Script Linter
- Analyzes chapters before recording with per-chapter sidebar warnings and an expandable linter panel:
  - **Dense chapters:** flags `pacingRatio > 1.0` (script text exceeds available chapter duration).
  - **Long breath runs:** flags segments `> 25 words` without `.`, `!`, `?`, `;`, `—`, or `[pause]`.
  - **Readability hazards:** highlights numbers, dimensions (`1920x1080`), decimals (`4.2`), currencies (`₴`, `$`, `€`), percentages, and acronyms (`STL`, `3MF`, `OBS`) for quick pronunciation review or editing.

### Recording Studio, Trimmer & Punch-and-Roll
- Microphone input device selector with toggleable studio raw constraints (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`).
- Live peak VU meter with green / amber / red clip indicator.
- **Non-Destructive Auto-Trim + Interactive Waveform Trimmer:** RMS silence-threshold detector with `150ms` safety padding auto-suggests head/tail trim bounds (`trimStartSec` / `trimEndSec`), with draggable `<canvas>` handles, keyboard-accessible slider controls, and per-take **Auto-trim** / **Reset trim** actions. Raw blobs in IndexedDB are never mutated.
- **Punch-and-Roll (Pre-Roll):** Optional `2s` / `3s` pre-roll plays the tail of chapter `N-1`'s approved take into headphones (respecting its trim end) and seamlessly rolls into recording chapter `N`.
- **1-Key "Botched — Retake":** Press `Backspace` while recording to immediately discard the take without saving, rewind the chapter to its start, and restart the countdown + recording flow.
- **Audio Countdown & Sync Clap:** Optional Web Audio synthesized `3-2-1` headphone tones (`660 Hz` / `880 Hz`, stopping cleanly before capture starts) and a sharp `00:00` Sync Clap impulse for external recorder / OBS alignment.

### Voice-Activated Word Tracking (Dual Engine: Web Speech API + Offline TinyASR WASM)
- **Browser Web Speech API (Default — Instant):** Zero-download default engine using `SpeechRecognition` / `webkitSpeechRecognition` (`continuous: true`, `interimResults: true`) with instant startup (`~20 ms`).
- **TinyASR (Optional 100% Local Offline WASM):** Powered by [`dkaraush/tinyasr`](https://github.com/dkaraush/tinyasr) (Apache-2.0) running quantized INT4 Zipformer models + Silero VAD inside a dedicated Web Worker (`public/wasm/tinyasr.wasm` & `tinyasr-relaxed.wasm`, single-threaded SIMD128 — no COOP/COEP headers needed). Automatically selected on browsers without Web Speech API (e.g. Firefox), or selectable anytime for 100% offline/private tracking (`~0.48 s` warm startup, `~0.46 s` median tracking lag). Language models (~32–33 MB, e.g. `en-ru-uk.tzf` covering both English & Ukrainian) download once on demand and persist locally in the browser's Cache API.
- Language selector: `uk-UA`, `en-US`, `en-GB`, `pl-PL`, `de-DE` (auto-suggested from project `language`).
- **Fuzzy Lookahead Matcher:** Normalizes case, punctuation, and Ukrainian apostrophe variants (`'`, `’`, `` ` ``, `ʼ`), skips `[stage directions]`, and matches within a bounded 1–8 word lookahead window.

### Non-Destructive OBS-Style Audio Filter Rack & LUFS Loudness
All takes are stored **raw and unprocessed** in IndexedDB. Filters apply consistently in both live preview (`AudioContext`) and offline WAV export (`OfflineAudioContext`), with **Raw**, **Podcast Voice**, and **Broadcast Clean** presets:

- **Phase 1 (Implemented — Native Web Audio API):**
  1. **High-Pass Filter** (`BiquadFilterNode`, `40–200 Hz`, default `80 Hz`)
  2. **Compressor** (`DynamicsCompressorNode`, threshold, ratio, attack, release)
  3. **Gain** (`GainNode`, `-12 dB` to `+18 dB`)
  4. **Limiter & Peak Normalization** (brickwall ceiling `-1.0 dB` + optional peak normalization)
  5. **ITU-R BS.1770-4 LUFS Loudness Normalization:** Client-side K-weighted measurement & gain normalization under a `-1 dBFS` sample-peak ceiling (`Off`, `-14 LUFS` YouTube/TikTok, `-16 LUFS` Podcast/VO).
- **Phase 2 (Extensibility Roadmap — Plugin Slots Ready in `src/audio/filterChain.ts`):**
  - **Noise Gate** (`AudioWorklet`)
  - **RNNoise AI Noise Suppression** (WASM)
  - **3-Band Parametric EQ**

### Complete Client-Side Export Suite
- **Single Take:** Trimmed 16-bit PCM `.WAV` (with Filter Chain & LUFS or Raw Unprocessed) or original `.WEBM`.
- **Master Stitched `.WAV`:** Sequential concatenation with configurable silence gap (`0s`, `0.3s`, `0.5s`, `1.0s`), or timeline-aligned to chapter `startSec` in Video-Synced Mode.
- **Browser Video + Voiceover Remux (Lazy FFmpeg.wasm):** Strictly lazy-loaded `@ffmpeg/ffmpeg` muxes `master.wav` directly onto your local video (`-c:v copy`, Mute original or Duck `-18 dB`) using single-threaded `@ffmpeg/core` so it works on Cloudflare Workers without COOP/COEP headers.
- **Automation Manifest (`timeline.json`):** Ordered chapter timings, `trimStartSec`/`trimEndSec`, master offsets, spoken text, and `speedAdjustment` metadata for automated pipelines (`local-video-editor`, FFmpeg, HyperFrames).
- **Subtitles `.SRT` (UTF-8 with BOM):** Generated from trimmed recorded take durations + silence gaps (Script-Only) or chapter timestamps (Video Mode).
- **DaVinci Resolve Markers:** `davinci_markers.edl` (CMX 3600) and `davinci_markers.csv` (Edit Index).
- **FFmpeg Concat Pack:** `concat.txt` (with `silence.wav` when gap > 0), `stitch_ffmpeg.sh`, and `stitch_ffmpeg.ps1`.
- **Full Project `.ZIP` Bundle** (via `fflate`) with configurable file checkboxes.

---

## Keyboard Shortcuts

All shortcuts bind via `KeyboardEvent.code` and work identically across **English** and **Ukrainian** keyboard layouts:

| Key | Action |
| :--- | :--- |
| `Space` | Play / Pause (or Record in Self-Paced mode / Toggle Voice Cue) |
| `M` (`KeyM`) | Start / Stop microphone recording |
| `Backspace` | **Botched — Retake** (while recording: discard without saving, rewind chapter, restart countdown + record) |
| `R` (`KeyR`) | Restart current chapter / reset cue |
| `↑` / `↓` or `[` / `]` | Previous / Next chapter |
| `←` / `→` | Seek ±3 seconds (Video-Synced mode) |
| `L` (`KeyL`) | Toggle chapter loop |
| `F` (`KeyF`) | Toggle Zen / wide-text mode |
| `+` / `-` | Adjust teleprompter font size (±2px) |

---

## Script Schemas

### Markdown (Script-Only Mode)
Split sections with `## Heading` or `---`. Wrap stage directions in square brackets (`[pause 2s]`, `[slow]`, `[emphasis]`):

```markdown
# My Episode Title

## Intro
[smile] Welcome back to the studio! [pause 1.5s]

## Deep Dive
[slow] Here is how the filter chain keeps every take consistent.
```

### `.SRT` / `.VTT` Subtitles (Dubbing / Localization)
Drop any `.srt` or `.vtt` file onto the window or paste it in **Script Editor → SRT / VTT Subtitles**. Each cue block becomes a timed chapter with `startSec`, `endSec`, `durationSec`, `wordCount`, `estimatedSpeakSec`, and `pacingRatio`.

### JSON (Video-Synced & Script-Only)
100% compatible with legacy `chapters[]` + `speedAdjustments[]` JSON (`startSec`/`endSec` are optional for Script-Only projects).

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

### Tests
```bash
npm test
```
Runs on Node's built-in test runner (Node 23.6 or newer, which executes TypeScript directly).

### Portable Single-File Offline Build
```bash
npm run build:standalone
```

### Cloudflare Workers Static Assets
Configured in `wrangler.jsonc` (`assets.directory = "./dist"`, SPA fallback):
```bash
npm run deploy:dry-run
npm run deploy
```

> **Optional Multi-Threaded FFmpeg.wasm Headers:** Browser Video + Voiceover Remux defaults to single-threaded `@ffmpeg/core` so it runs everywhere without special headers. If you later enable `@ffmpeg/core-mt`, serve `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` via Cloudflare `_headers`.

---

## License

**KandoVoiceCue** is licensed under the **PolyForm Noncommercial License 1.0.0**. See [LICENSE](./LICENSE) and [CONTRIBUTING.md](./CONTRIBUTING.md) for details.
