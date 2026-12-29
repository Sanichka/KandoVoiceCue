import type { Chapter, SilenceGapSec } from '@/types';
import { sanitizeSlug } from '@/utils/time';

export function buildTakeWavFilename(index: number, chapter: Chapter): string {
  const num = String(index + 1).padStart(2, '0');
  const cleanId = sanitizeSlug(chapter.id || chapter.title, 'part');
  const alreadyPrefixed = /^\d{2}_/.test(cleanId);
  return alreadyPrefixed ? `${cleanId}.wav` : `${num}_${cleanId}.wav`;
}

export function generateFfmpegConcatTxt(
  takeFilenames: string[],
  silenceGapSec: SilenceGapSec,
  takesDirPrefix = 'takes',
): string {
  const lines: string[] = [
    '# KandoVoiceCue FFmpeg concat demuxer list',
    '# Run: ffmpeg -f concat -safe 0 -i concat.txt -c:a pcm_s16le master.wav',
  ];

  const cleanPrefix = takesDirPrefix.replace(/\/+$/, '');
  const silencePath = cleanPrefix ? `${cleanPrefix}/silence.wav` : 'silence.wav';

  takeFilenames.forEach((file, idx) => {
    if (idx > 0 && silenceGapSec > 0) {
      lines.push(`file '${silencePath}'`);
    }
    const relPath = cleanPrefix ? `${cleanPrefix}/${file}` : file;
    lines.push(`file '${relPath}'`);
  });

  return lines.join('\n') + '\n';
}

export function generateFfmpegBashScript(): string {
  return `#!/usr/bin/env bash
set -euo pipefail

# KandoVoiceCue — Stitch approved WAV takes into master.wav
SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "\${SCRIPT_DIR}/.." && pwd)"

cd "\${ROOT_DIR}"
ffmpeg -y -f concat -safe 0 -i "ffmpeg/concat.txt" -c:a pcm_s16le "master_ffmpeg.wav"
echo "Done: \${ROOT_DIR}/master_ffmpeg.wav"
`;
}

export function generateFfmpegPowerShellScript(): string {
  return `# KandoVoiceCue — Stitch approved WAV takes into master.wav
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Resolve-Path (Join-Path $ScriptDir "..")

Push-Location $RootDir
try {
  ffmpeg -y -f concat -safe 0 -i "ffmpeg/concat.txt" -c:a pcm_s16le "master_ffmpeg.wav"
  Write-Host "Done: $(Join-Path $RootDir 'master_ffmpeg.wav')"
} finally {
  Pop-Location
}
`;
}
