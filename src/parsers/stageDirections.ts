import type { ParsedLine, ParsedParagraph, ParsedScript, TextToken } from '@/types';

const STAGE_DIRECTION_RE = /(\[[^\]\n]+\])/g;
const APOSTROPHE_VARIANTS_RE = /[\u2018\u2019\u02BC\u0060\u00B4']/g;
const WORD_CHARS_RE = /[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9']/g;

/**
 * Normalizes a spoken or scripted word for fuzzy matching.
 * Unifies Ukrainian apostrophe variants (' ’ ` ʼ) and strips punctuation.
 */
export function normalizeSpokenWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(APOSTROPHE_VARIANTS_RE, "'")
    .replace(/[^a-zа-яіїєґ0-9']/gi, '')
    .replace(/^'+|'+$/g, '');
}

/**
 * Parses voiceover text into paragraphs, lines, inline [stage directions],
 * and weighted speakable word tokens (excluding stage directions from word count).
 */
export function parseVoiceoverScript(text: string): ParsedScript {
  const paragraphs: ParsedParagraph[] = [];
  const rawWords: Array<{
    token: TextToken;
    wordIndex: number;
    raw: string;
    normalized: string;
    weight: number;
  }> = [];

  let totalWeight = 0;
  let nextWordIndex = 0;

  const rawParagraphs = String(text || '').split(/\r?\n\s*\r?\n/);

  rawParagraphs.forEach((para, pIdx) => {
    const lines: ParsedLine[] = [];
    const rawLines = para.split(/\r?\n/);

    rawLines.forEach((line) => {
      const tokens: TextToken[] = [];
      const segments = line.split(STAGE_DIRECTION_RE);

      for (const seg of segments) {
        if (!seg) continue;

        if (seg.startsWith('[') && seg.endsWith(']') && seg.length > 2) {
          tokens.push({
            type: 'direction',
            raw: seg,
          });
          continue;
        }

        const parts = seg.split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            tokens.push({ type: 'space', raw: part });
            continue;
          }

          const normalized = normalizeSpokenWord(part);
          const cleanLen = (part.match(WORD_CHARS_RE) || []).length;
          let weight = Math.max(2.5, cleanLen * 0.72 + 1.8);
          if (/[.!?…]$/.test(part)) weight += 4.5;
          else if (/[,;:—–-]$/.test(part)) weight += 2.2;

          const wordIndex = nextWordIndex++;
          const tok: TextToken = {
            type: 'word',
            raw: part,
            normalized,
            wordIndex,
            weight,
          };
          tokens.push(tok);
          rawWords.push({
            token: tok,
            wordIndex,
            raw: part,
            normalized,
            weight,
          });
          totalWeight += weight;
        }
      }

      lines.push({ tokens });
    });

    if (pIdx < rawParagraphs.length - 1 && rawWords.length > 0) {
      rawWords[rawWords.length - 1].weight += 3.5;
      totalWeight += 3.5;
    }

    paragraphs.push({ lines });
  });

  let acc = 0;
  const safeTotal = totalWeight || 1;
  const words = rawWords.map((item) => {
    const startNorm = acc / safeTotal;
    acc += item.weight;
    const endNorm = acc / safeTotal;
    item.token.startNorm = startNorm;
    item.token.endNorm = endNorm;
    return {
      wordIndex: item.wordIndex,
      raw: item.raw,
      normalized: item.normalized,
      startNorm,
      endNorm,
    };
  });

  return {
    paragraphs,
    words,
    wordCount: words.length,
  };
}

export function countSpeakableWords(text: string): number {
  return parseVoiceoverScript(text).wordCount;
}

export function estimateSpeakDurationSec(wordCount: number, wordsPerSec = 2.25): number {
  const safeWps = Math.max(0.5, wordsPerSec);
  return Number((wordCount / safeWps).toFixed(1));
}

export function stripStageDirections(text: string): string {
  return text
    .replace(STAGE_DIRECTION_RE, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}
