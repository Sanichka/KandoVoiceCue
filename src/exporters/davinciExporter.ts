import type { Chapter, Project } from '@/types';
import type { ChapterTimingSpan } from './srtExporter';
import { formatSmpteTimecode } from '@/utils/time';

function resolveMarkerColor(chapter: Chapter): { edl: string; csv: string } {
  const adj = chapter.speedAdjustment;
  if (!adj) {
    return { edl: 'ResolveColorBlue', csv: 'Blue' };
  }
  if (adj.priority === 'required' || adj.action === 'slow_down_or_freeze') {
    return { edl: 'ResolveColorRed', csv: 'Red' };
  }
  if (adj.action === 'speed_up_or_trim') {
    return { edl: 'ResolveColorCyan', csv: 'Cyan' };
  }
  return { edl: 'ResolveColorYellow', csv: 'Yellow' };
}

function buildMarkerNotes(chapter: Chapter): string {
  const parts: string[] = [];
  if (chapter.wordCount > 0) {
    parts.push(`${chapter.wordCount}w (~${chapter.estimatedSpeakSec}s)`);
  }
  const adj = chapter.speedAdjustment;
  if (adj) {
    const detail = adj.freezeHoldSec
      ? `FREEZE +${adj.freezeHoldSec}s @ ${adj.freezeHoldAtSec ?? adj.rangeStartSec ?? 0}s (or ${adj.recommendedSpeed ?? 0.5}x)`
      : `${adj.action.toUpperCase()} ${adj.recommendedSpeed ?? 1}x (${adj.rangeLabel || ''})`;
    parts.push(`[${adj.priority.toUpperCase()}] ${detail}: ${adj.reason}`);
  }
  return parts.join(' | ');
}

function sanitizeEdlText(str: string): string {
  return str.replace(/[\r\n|]+/g, ' ').trim();
}

function escapeCsvField(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(clean)) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

/**
 * Generates CMX 3600 EDL with DaVinci Resolve timeline marker metadata.
 */
export function generateDaVinciEdl(
  project: Project,
  spans: ChapterTimingSpan[],
  fps = 30,
): string {
  const safeFps = fps || project.fps || 30;
  const title = sanitizeEdlText(project.name || 'KandoVoiceCue').toUpperCase();
  const lines: string[] = [
    `TITLE: ${title}`,
    'FCM: NON-DROP FRAME',
    '',
  ];

  spans.forEach((span, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    const tcIn = formatSmpteTimecode(span.startSec, safeFps, 1);
    const tcOut = formatSmpteTimecode(Math.max(span.startSec + 1 / safeFps, span.endSec), safeFps, 1);
    const color = resolveMarkerColor(span.chapter).edl;
    const markerName = sanitizeEdlText(`${String(idx + 1).padStart(2, '0')} ${span.chapter.title}`);
    const notes = sanitizeEdlText(buildMarkerNotes(span.chapter));

    lines.push(`${num}  001      V     C        ${tcIn} ${tcOut} ${tcIn} ${tcOut}`);
    lines.push(`${notes ? `${notes} ` : ''}|C:${color} |M:${markerName} |D:1`);
    lines.push('');
  });

  return lines.join('\r\n');
}

/**
 * Generates DaVinci Resolve Edit Index / Markers CSV.
 */
export function generateDaVinciCsv(
  project: Project,
  spans: ChapterTimingSpan[],
  fps = 30,
): string {
  const safeFps = fps || project.fps || 30;
  const header = 'Record In,Record Out,Color,Name,Notes';
  const rows = spans.map((span, idx) => {
    const tcIn = formatSmpteTimecode(span.startSec, safeFps, 1);
    const tcOut = formatSmpteTimecode(Math.max(span.startSec + 1 / safeFps, span.endSec), safeFps, 1);
    const color = resolveMarkerColor(span.chapter).csv;
    const name = `${String(idx + 1).padStart(2, '0')}. ${span.chapter.title}`;
    const notes = buildMarkerNotes(span.chapter);
    return [tcIn, tcOut, color, name, notes].map(escapeCsvField).join(',');
  });

  return '\uFEFF' + [header, ...rows].join('\r\n') + '\r\n';
}
