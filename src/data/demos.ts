import type { Project } from '@/types';
import { parseMarkdownToProject } from '@/parsers/markdownParser';
import { parseJsonToProject } from '@/parsers/jsonParser';

export const DEMO_SCRIPT_MARKDOWN = `# Studio Voiceover Quickstart

## 01 · Opening Hook
[smile] Welcome to KandoVoiceCue — a local-first teleprompter and voiceover recording studio that runs completely inside your browser. [pause 1.5s]

No accounts, no cloud uploads, and zero latency between your script and your microphone.

## 02 · Voice-Activated Tracking & Pacing
[slow] As you read aloud, the speech tracker follows your voice in real time and smoothly anchors your active line near the reading guide. [pause 1s]

If you pause, rephrase a word, or skip a filler, [emphasis] the fuzzy lookahead matcher recovers instantly without losing your place.

## 03 · Non-Destructive OBS Filter Rack
Every take you record is stored raw in IndexedDB so your original microphone audio is never altered. [pause 1s]

Open the Filter Rack to dial in a High-Pass rumble cut, vocal Compressor, makeup Gain, and a brickwall Limiter — then audition or export clean 16-bit WAV masters.

## 04 · Ready for DaVinci Resolve & FFmpeg
[emphasis] When all parts are approved, export a stitched master WAV, UTF-8 SRT subtitles, DaVinci Resolve EDL and CSV markers, and an FFmpeg concat pack in one ZIP archive. [pause 2s]

Happy recording!
`;

export function createDemoScriptProject(): Project {
  const project = parseMarkdownToProject(DEMO_SCRIPT_MARKDOWN, {
    projectName: 'Demo · Script-Only Voiceover',
    language: 'en',
    wpm: 135,
  });
  return {
    ...project,
    id: 'demo-script-only',
    isDemo: true,
  };
}

export const DEMO_VIDEO_JSON = {
  id: 'demo-video-synced',
  name: 'Demo · Video-Synced Walkthrough',
  flow: 'product-walkthrough',
  mode: 'video' as const,
  language: 'en',
  resolution: '1920x1080',
  fps: 30,
  readingSpeedWordsPerSec: 2.25,
  totalDurationSec: 112.0,
  totalDurationLabel: '01:52',
  speedAdjustments: [
    {
      chapterId: '02_workspace_tour',
      chapterTitle: 'Workspace & Timeline Controls',
      action: 'speed_up_or_trim',
      priority: 'recommended',
      rangeStartSec: 20,
      rangeEndSec: 34,
      rangeLabel: '00:20–00:34',
      recommendedSpeed: 2.0,
      chapterSpeedFallback: 1.5,
      deltaSec: -7,
      reason: 'The screen recording scrolls through settings menus for 14 seconds while the voiceover stays brief. Speed up 00:20–00:34 at 2.0x.',
    },
    {
      chapterId: '03_audio_filters',
      chapterTitle: 'OBS-Style Filter Rack',
      action: 'slow_down',
      priority: 'required',
      rangeStartSec: 52,
      rangeEndSec: 64,
      rangeLabel: '00:52–01:04',
      recommendedSpeed: 0.7,
      chapterSpeedFallback: 0.85,
      deltaSec: 5.1,
      reason: 'The compressor threshold and limiter sliders appear briefly on screen. Slow down 00:52–01:04 to 0.70x so each vocal control lands cleanly.',
    },
    {
      chapterId: '04_export_bundle',
      chapterTitle: 'One-Click Export & Resolve Markers',
      action: 'slow_down_or_freeze',
      priority: 'required',
      rangeStartSec: 94,
      rangeEndSec: 98,
      rangeLabel: '01:34–01:38',
      recommendedSpeed: 0.4,
      freezeHoldAtSec: 95.5,
      freezeHoldSec: 5.0,
      chapterSpeedFallback: 0.75,
      deltaSec: 5.0,
      reason: 'Hold a +5.0s freeze-frame at 01:35.5 over the Export Modal summary while delivering the closing call-to-action.',
    },
  ],
  chapters: [
    {
      id: '01_intro_overview',
      title: 'Intro & Local-First Privacy',
      startSec: 0,
      startLabel: '00:00',
      endSec: 16,
      endLabel: '00:16',
      durationSec: 16,
      voiceoverText:
        'Hi! In this quick walkthrough we will record a crisp, video-synced voiceover using KandoVoiceCue. Everything stays 100% local in your browser with IndexedDB storage.',
      wordCount: 25,
      estimatedSpeakSec: 11.1,
      pacingRatio: 0.69,
      speedAdjustment: null,
    },
    {
      id: '02_workspace_tour',
      title: 'Workspace & Timeline Controls',
      startSec: 16,
      startLabel: '00:16',
      endSec: 44,
      endLabel: '00:44',
      durationSec: 28,
      voiceoverText:
        'Drop your screen recording and JSON chapter cues right onto the window. Notice how Auto-Pace accelerates long UI transitions automatically so your narration never drags.',
      wordCount: 26,
      estimatedSpeakSec: 11.6,
      pacingRatio: 0.41,
      speedAdjustment: {
        action: 'speed_up_or_trim',
        priority: 'recommended',
        rangeStartSec: 20,
        rangeEndSec: 34,
        rangeLabel: '00:20–00:34',
        recommendedSpeed: 2.0,
        chapterSpeedFallback: 1.5,
        deltaSec: -7,
        reason: 'The screen recording scrolls through settings menus for 14 seconds while the voiceover stays brief. Speed up 00:20–00:34 at 2.0x.',
      },
    },
    {
      id: '03_audio_filters',
      title: 'OBS-Style Filter Rack',
      startSec: 44,
      startLabel: '00:44',
      endSec: 76,
      endLabel: '01:16',
      durationSec: 32,
      voiceoverText:
        'Before exporting, open the non-destructive OBS Filter Rack. Enable the 80 Hz High-Pass filter to clear desk rumble, tighten vocal dynamics with the Compressor, add gentle makeup Gain, and protect your peaks with the minus 1 dB brickwall Limiter. You can switch between Raw, Podcast Voice, and Broadcast Clean presets anytime.',
      wordCount: 53,
      estimatedSpeakSec: 23.6,
      pacingRatio: 0.74,
      speedAdjustment: {
        action: 'slow_down',
        priority: 'required',
        rangeStartSec: 52,
        rangeEndSec: 64,
        rangeLabel: '00:52–01:04',
        recommendedSpeed: 0.7,
        chapterSpeedFallback: 0.85,
        deltaSec: 5.1,
        reason: 'The compressor threshold and limiter sliders appear briefly on screen. Slow down 00:52–01:04 to 0.70x so each vocal control lands cleanly.',
      },
    },
    {
      id: '04_export_bundle',
      title: 'One-Click Export & Resolve Markers',
      startSec: 76,
      startLabel: '01:16',
      endSec: 112,
      endLabel: '01:52',
      durationSec: 36,
      voiceoverText:
        'Finally, open Export to bundle every approved take, a timeline-aligned master WAV, UTF-8 SRT captions, DaVinci Resolve EDL and CSV markers with all your speed ramp notes, plus ready-to-run FFmpeg stitch scripts. Drop the ZIP straight into your editor and publish!',
      wordCount: 41,
      estimatedSpeakSec: 18.2,
      pacingRatio: 0.51,
      speedAdjustment: {
        action: 'slow_down_or_freeze',
        priority: 'required',
        rangeStartSec: 94,
        rangeEndSec: 98,
        rangeLabel: '01:34–01:38',
        recommendedSpeed: 0.4,
        freezeHoldAtSec: 95.5,
        freezeHoldSec: 5.0,
        chapterSpeedFallback: 0.75,
        deltaSec: 5.0,
        reason: 'Hold a +5.0s freeze-frame at 01:35.5 over the Export Modal summary while delivering the closing call-to-action.',
      },
    },
  ],
};

export function createDemoVideoProject(): Project {
  const project = parseJsonToProject(DEMO_VIDEO_JSON);
  return {
    ...project,
    id: 'demo-video-synced',
    isDemo: true,
  };
}
