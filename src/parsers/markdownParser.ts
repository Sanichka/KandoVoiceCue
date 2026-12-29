import type { Chapter, Project } from '@/types';
import { countSpeakableWords, estimateSpeakDurationSec } from './stageDirections';
import { formatTimeShort, sanitizeSlug } from '@/utils/time';

export interface MarkdownParseOptions {
  projectName?: string;
  language?: string;
  wpm?: number;
}

/**
 * Splits Markdown into structured chapters by `## Heading` or `---` horizontal rules.
 * Preserves inline `[stage directions]` while excluding them from word count and timing.
 */
export function parseMarkdownToProject(
  markdown: string,
  options: MarkdownParseOptions = {},
): Project {
  const wpm = options.wpm ?? 135;
  const wps = Number((wpm / 60).toFixed(3));
  const normalized = markdown.replace(/\r\n/g, '\n').trim();
  const lines = normalized.split('\n');

  let inferredTitle = options.projectName || '';
  const sections: Array<{ title: string; bodyLines: string[] }> = [];
  let current: { title: string; bodyLines: string[] } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    const h1Match = /^#\s+(.+)$/.exec(line);
    if (h1Match && sections.length === 0 && !current) {
      if (!inferredTitle) inferredTitle = h1Match[1].trim();
      continue;
    }

    const h2Match = /^##\s+(.+)$/.exec(line);
    if (h2Match) {
      if (current && current.bodyLines.join('\n').trim()) {
        sections.push(current);
      }
      current = { title: h2Match[1].trim(), bodyLines: [] };
      continue;
    }

    if (/^---+\s*$/.test(line)) {
      if (current && current.bodyLines.join('\n').trim()) {
        sections.push(current);
        current = null;
      }
      continue;
    }

    if (!current) {
      if (!line.trim()) continue;
      current = {
        title: `Part ${sections.length + 1}`,
        bodyLines: [line],
      };
    } else {
      current.bodyLines.push(line);
    }
  }

  if (current && (current.bodyLines.join('\n').trim() || current.title)) {
    sections.push(current);
  }

  if (sections.length === 0) {
    sections.push({
      title: 'Part 1',
      bodyLines: [normalized || 'Start writing your voiceover script here.'],
    });
  }

  let runningSec = 0;
  let totalWords = 0;

  const chapters: Chapter[] = sections.map((sec, idx) => {
    const voiceoverText = sec.bodyLines.join('\n').trim();
    const wordCount = countSpeakableWords(voiceoverText);
    const estimatedSpeakSec = estimateSpeakDurationSec(wordCount, wps);
    const startSec = Number(runningSec.toFixed(1));
    const endSec = Number((runningSec + estimatedSpeakSec).toFixed(1));
    runningSec = endSec;
    totalWords += wordCount;

    const prefix = String(idx + 1).padStart(2, '0');
    return {
      id: `${prefix}_${sanitizeSlug(sec.title, 'part')}`,
      title: sec.title || `Part ${idx + 1}`,
      startSec,
      startLabel: formatTimeShort(startSec),
      endSec,
      endLabel: formatTimeShort(endSec),
      durationSec: estimatedSpeakSec,
      voiceoverText,
      wordCount,
      estimatedSpeakSec,
      pacingRatio: null,
      speedAdjustment: null,
    };
  });

  const now = Date.now();
  const estimatedVoiceoverSec = Number(runningSec.toFixed(1));

  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: inferredTitle || 'Untitled Script',
    mode: 'script',
    language: options.language || detectLanguageHint(normalized),
    readingSpeedWordsPerSec: wps,
    totalDurationSec: estimatedVoiceoverSec,
    totalDurationLabel: formatTimeShort(estimatedVoiceoverSec),
    totalWords,
    estimatedVoiceoverSec,
    speedAdjustments: [],
    chapters,
    createdAt: now,
    updatedAt: now,
  };
}

export function serializeProjectToMarkdown(project: Project): string {
  const header = `# ${project.name}\n\n`;
  const body = project.chapters
    .map((ch) => `## ${ch.title}\n\n${ch.voiceoverText.trim()}`)
    .join('\n\n');
  return `${header}${body}\n`;
}

export function detectLanguageHint(text: string): string {
  const cyrillicMatches = text.match(/[а-яіїєґ]/gi);
  if (cyrillicMatches && cyrillicMatches.length > 8) {
    return 'uk';
  }
  return 'en';
}
