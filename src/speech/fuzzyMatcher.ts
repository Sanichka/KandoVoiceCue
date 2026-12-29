import { normalizeSpokenWord } from '@/parsers/stageDirections';

export interface ScriptWordItem {
  wordIndex: number;
  normalized: string;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function wordsFuzzyMatch(spoken: string, target: string): boolean {
  if (!spoken || !target) return false;
  if (spoken === target) return true;

  const minLen = Math.min(spoken.length, target.length);
  const maxLen = Math.max(spoken.length, target.length);

  // Prefix tolerance for Ukrainian / Slavic inflections or interim ASR tokens
  if (minLen >= 4 && (target.startsWith(spoken) || spoken.startsWith(target))) {
    return maxLen - minLen <= 3;
  }

  if (minLen >= 4 && Math.abs(spoken.length - target.length) <= 1) {
    return levenshteinDistance(spoken, target) <= 1;
  }

  if (minLen >= 7 && Math.abs(spoken.length - target.length) <= 2) {
    return levenshteinDistance(spoken, target) <= 2;
  }

  return false;
}

/**
 * Advances the active script word index using a bounded lookahead window (1..8 words).
 * Prevents false jumps to repeated words far ahead while recovering gracefully
 * from ASR hiccups or skipped filler words.
 */
export function advanceWordIndexFromTranscript(
  transcriptChunk: string,
  scriptWords: ScriptWordItem[],
  currentIndex: number,
  lookaheadWindow = 8,
): number {
  if (scriptWords.length === 0) return 0;

  const spokenTokens = transcriptChunk
    .split(/\s+/)
    .map(normalizeSpokenWord)
    .filter((w) => w.length > 0);

  if (spokenTokens.length === 0) return currentIndex;

  let cursor = Math.max(0, Math.min(currentIndex, scriptWords.length - 1));
  const recentSpoken = spokenTokens.slice(-10);

  for (const spoken of recentSpoken) {
    const searchStart = cursor;
    const searchEnd = Math.min(scriptWords.length - 1, cursor + lookaheadWindow);

    for (let idx = searchStart; idx <= searchEnd; idx++) {
      const target = scriptWords[idx].normalized;
      if (!target) continue;

      // Avoid advancing far ahead on tiny 1-2 char stop words
      if (spoken.length <= 2 && idx > cursor + 2) continue;

      if (wordsFuzzyMatch(spoken, target)) {
        cursor = Math.min(scriptWords.length - 1, idx + 1);
        break;
      }
    }
  }

  return cursor;
}
