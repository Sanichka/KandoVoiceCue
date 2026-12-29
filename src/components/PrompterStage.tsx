import { useEffect, useMemo, useRef } from 'react';
import { AlertTriangle, Gauge, Zap } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import { parseVoiceoverScript } from '@/parsers/stageDirections';
import type { ProjectLintReport } from '@/parsers/scriptLinter';
import { formatTimeShort } from '@/utils/time';
import { ScriptLinterPanel } from './ScriptLinterPanel';

interface PrompterStageProps {
  /** Normalized progress 0..1 (used in Video mode or WPM karaoke) */
  chapterProgressNorm: number;
  /** Elapsed seconds in active chapter */
  elapsedSec: number;
  /** Total effective duration of active chapter */
  totalEffectiveSec: number;
  /** Remaining seconds in active chapter */
  remainingSec: number;
  /** Active word index (when voice tracking or explicit word jump is active) */
  activeWordIndex: number | null;
  /** Whether actively playing or voice tracking (triggers smooth auto-scroll) */
  isTrackingActive: boolean;
  /** Real-time drift in seconds in Video-Synced Mode (+behind, -ahead, null when inactive) */
  timingDriftSec?: number | null;
  /** Pre-recording script linter report */
  lintReport?: ProjectLintReport;
  /** Jump callback from linter panel */
  onJumpToChapter?: (idx: number) => void;
  /** Callback when user clicks a word to reposition cursor in Script-Only mode */
  onWordClick?: (wordIndex: number) => void;
}

export function PrompterStage({
  chapterProgressNorm,
  elapsedSec,
  totalEffectiveSec,
  remainingSec,
  activeWordIndex,
  isTrackingActive,
  timingDriftSec = null,
  lintReport,
  onJumpToChapter,
  onWordClick,
}: PrompterStageProps) {
  const {
    activeProject,
    activeChapterIdx,
    locale,
    fontSize,
    lineHeight,
    mirrorMode,
    karaokeEnabled,
    setFontSize,
    setLineHeight,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];
  const chapter = activeProject.chapters[activeChapterIdx];
  const nextChapter = activeProject.chapters[activeChapterIdx + 1];

  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Map<number, HTMLSpanElement>>(new Map());

  const parsed = useMemo(
    () => parseVoiceoverScript(chapter?.voiceoverText || ''),
    [chapter?.voiceoverText],
  );

  // Determine current highlighted word index either from voice tracking or normalized timeline
  const resolvedCurrentWordIdx = useMemo(() => {
    if (activeWordIndex !== null) {
      return activeWordIndex;
    }
    if (parsed.words.length === 0) return -1;
    const clamped = Math.max(0, Math.min(1, chapterProgressNorm));
    if (clamped <= 0) return -1;
    for (let i = 0; i < parsed.words.length; i++) {
      const w = parsed.words[i];
      if (clamped >= w.startNorm && clamped < w.endNorm) {
        return w.wordIndex;
      }
    }
    return clamped >= 1 ? parsed.words.length : -1;
  }, [activeWordIndex, chapterProgressNorm, parsed.words]);

  // Reset scroll to top on chapter switch
  useEffect(() => {
    if (scrollBoxRef.current) {
      scrollBoxRef.current.scrollTop = 0;
    }
  }, [chapter?.id]);

  // Smooth auto-scroll keeping active word anchored near reading guide (~34% from top)
  useEffect(() => {
    if (!isTrackingActive || !karaokeEnabled || resolvedCurrentWordIdx < 0) return;
    const box = scrollBoxRef.current;
    const el = wordRefs.current.get(resolvedCurrentWordIdx);
    if (!box || !el) return;

    const boxRect = box.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const targetGuideY = boxRect.top + boxRect.height * 0.34;
    const delta = elRect.top - targetGuideY;

    if (Math.abs(delta) > fontSize * 1.4) {
      box.scrollTo({
        top: Math.max(0, box.scrollTop + delta),
        behavior: 'smooth',
      });
    }
  }, [resolvedCurrentWordIdx, isTrackingActive, karaokeEnabled, fontSize]);

  if (!chapter) return null;

  const adj = activeProject.mode === 'video' ? chapter.speedAdjustment : null;
  const isFastAdj = adj?.action === 'speed_up_or_trim';
  const endingSoon = remainingSec > 0 && remainingSec <= 3.0;
  const progressPct = Number((Math.max(0, Math.min(1, chapterProgressNorm)) * 100).toFixed(2));

  const priorityLabel =
    adj?.priority === 'required'
      ? t.speedAlertRequired
      : adj?.priority === 'recommended'
        ? t.speedAlertRecommended
        : t.speedAlertOptional;

  return (
    <section
      id="teleprompter-stage"
      tabIndex={-1}
      aria-label={chapter.title}
      className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr_auto] gap-3 overflow-hidden rounded-xl p-4 sm:p-5"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
      }}
    >
      {/* Stage Header */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="m-0 text-lg font-bold leading-snug sm:text-xl">
            <span className="tabular-nums" style={{ color: 'var(--accent)' }}>
              {String(activeChapterIdx + 1).padStart(2, '0')}.
            </span>{' '}
            {chapter.title}
          </h2>

          <div
            className="flex flex-wrap items-center gap-3 text-xs font-medium tabular-nums sm:text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            {activeProject.mode === 'video' && chapter.startLabel && chapter.endLabel && (
              <span>
                {chapter.startLabel} – {chapter.endLabel}
              </span>
            )}
            <span>
              {parsed.wordCount} {t.wordsUnit} (~{chapter.estimatedSpeakSec}s)
            </span>
            {timingDriftSec !== null && activeProject.mode === 'video' && (
              <span
                data-timing-drift="true"
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums"
                style={
                  timingDriftSec > 0.45
                    ? {
                        background: 'var(--warn-bg)',
                        border: '1px solid var(--warn-border)',
                        color: 'var(--warn-text)',
                      }
                    : timingDriftSec < -0.45
                      ? {
                          background: 'var(--speed-bg)',
                          border: '1px solid var(--speed-border)',
                          color: 'var(--speed-text)',
                        }
                      : {
                          background: 'var(--ok-bg)',
                          border: '1px solid var(--ok-border)',
                          color: 'var(--ok-text)',
                        }
                }
              >
                <Gauge size={12} aria-hidden="true" />
                {timingDriftSec > 0.45
                  ? `+${timingDriftSec.toFixed(1)}s ${t.driftBehind}`
                  : timingDriftSec < -0.45
                    ? `${timingDriftSec.toFixed(1)}s ${t.driftAhead}`
                    : t.driftOnPace}
              </span>
            )}
            <span
              className="text-lg font-extrabold tabular-nums sm:text-xl"
              style={{ color: endingSoon ? 'var(--warn-text)' : 'var(--accent)' }}
            >
              -{remainingSec.toFixed(1)}s
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <progress
            className="studio-progress"
            max={100}
            value={progressPct}
            aria-label={`${chapter.title} progress`}
          />
          <div
            className="flex justify-between text-xs tabular-nums"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>{elapsedSec.toFixed(1)}s</span>
            <span>
              {chapter.pacingRatio != null && activeProject.mode === 'video'
                ? `${t.pacingDensity}: ${Math.round(chapter.pacingRatio * 100)}%`
                : `${Math.round((activeProject.readingSpeedWordsPerSec || 2.25) * 60)} WPM`}
            </span>
            <span>{totalEffectiveSec.toFixed(1)}s</span>
          </div>
        </div>
      </div>

      {/* Speed Adjustment Alert + Pre-Recording Script Linter */}
      <div className="flex min-w-0 flex-col gap-2">
        {adj && (
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm"
            style={
              isFastAdj
                ? {
                    background: 'var(--speed-bg)',
                    border: '1px solid var(--speed-border)',
                    color: 'var(--speed-text)',
                  }
                : {
                    background: 'var(--warn-bg)',
                    border: '1px solid var(--warn-border)',
                    color: 'var(--warn-text)',
                  }
            }
          >
            {isFastAdj ? (
              <Zap size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <div>
              <strong className="font-bold">
                [{priorityLabel}] ·{' '}
                {adj.freezeHoldSec
                  ? `${t.freezeHoldBadge} +${adj.freezeHoldSec}s @ ${formatTimeShort(adj.freezeHoldAtSec ?? adj.rangeStartSec ?? 0)}`
                  : `${adj.recommendedSpeed}x (${adj.rangeLabel || ''})`}
                :
              </strong>{' '}
              {adj.reason}
            </div>
          </div>
        )}

        {lintReport && onJumpToChapter && (
          <ScriptLinterPanel
            report={lintReport}
            activeChapterId={chapter.id}
            onJumpToChapter={onJumpToChapter}
          />
        )}
      </div>

      {/* Main Teleprompter Reading Canvas */}
      <div
        className="relative min-h-[240px] overflow-hidden rounded-lg"
        style={{
          background: 'var(--bg)',
          border: '1px solid var(--border)',
        }}
      >
        {/* Subtle reading guide line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
          style={{ top: '34%' }}
        >
          <span
            className="h-2.5 w-1.5 rounded-r"
            style={{ background: 'var(--accent)', opacity: 0.7 }}
          />
          <span
            className="h-px flex-1"
            style={{
              background: 'var(--accent)',
              opacity: 0.16,
            }}
          />
          <span
            className="h-2.5 w-1.5 rounded-l"
            style={{ background: 'var(--accent)', opacity: 0.7 }}
          />
        </div>

        <div
          ref={scrollBoxRef}
          className={`studio-scroll h-full overflow-y-auto px-5 py-6 sm:px-7 ${
            !karaokeEnabled ? 'no-karaoke' : ''
          } ${mirrorMode ? 'prompter-mirrored' : ''}`}
          style={{
            fontSize: `${fontSize}px`,
            lineHeight,
            fontWeight: 500,
          }}
        >
          {parsed.paragraphs.map((para, pIdx) => (
            <p key={pIdx} className="mt-0 mb-[0.75em] last:mb-0">
              {para.lines.map((line, lIdx) => (
                <span key={lIdx}>
                  {lIdx > 0 && <br />}
                  {line.tokens.map((tok, tIdx) => {
                    if (tok.type === 'space') {
                      return <span key={tIdx}>{tok.raw}</span>;
                    }
                    if (tok.type === 'direction') {
                      return (
                        <span
                          key={tIdx}
                          className="stage-direction-badge"
                          data-stage-direction="true"
                        >
                          {tok.raw}
                        </span>
                      );
                    }
                    const wIdx = tok.wordIndex ?? -1;
                    const isSpoken = resolvedCurrentWordIdx >= 0 && wIdx < resolvedCurrentWordIdx;
                    const isCurrent = wIdx === resolvedCurrentWordIdx;
                    const cls = `vo-word${isSpoken ? ' spoken' : ''}${isCurrent ? ' current' : ''}`;

                    return (
                      <span
                        key={tIdx}
                        ref={(node) => {
                          if (node) wordRefs.current.set(wIdx, node);
                          else wordRefs.current.delete(wIdx);
                        }}
                        className={cls}
                        style={onWordClick ? { cursor: 'pointer' } : undefined}
                        onClick={onWordClick ? () => onWordClick(wIdx) : undefined}
                      >
                        {tok.raw}
                      </span>
                    );
                  })}
                </span>
              ))}
            </p>
          ))}
          <div className="h-[38%]" aria-hidden="true" />
        </div>
      </div>

      {/* Stage Footer */}
      <div
        className="flex min-w-0 flex-col gap-2.5 pt-2.5"
        style={{ borderTop: '1px solid var(--border)' }}
      >
        <div
          className="flex items-baseline gap-2 overflow-hidden rounded-lg px-3 py-2 text-xs sm:text-sm"
          style={{ background: 'var(--surface-2)', color: 'var(--text-muted)' }}
        >
          <strong className="shrink-0 font-bold" style={{ color: 'var(--text)' }}>
            {t.nextUp}
          </strong>
          <span className="min-w-0 flex-1 truncate">
            {nextChapter
              ? `${String(activeChapterIdx + 2).padStart(2, '0')}. ${nextChapter.title} — "${nextChapter.voiceoverText.replace(/\s+/g, ' ').slice(0, 100)}"`
              : t.finalChapter}
          </span>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <div className="flex flex-wrap items-center gap-4">
            <label htmlFor="prompter-font-slider" className="inline-flex items-center gap-2">
              <span style={{ color: 'var(--text)' }}>{t.fontSize}:</span>
              <input
                id="prompter-font-slider"
                type="range"
                min={20}
                max={56}
                step={2}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="w-24 cursor-pointer"
              />
              <span className="w-9 font-mono tabular-nums">{fontSize}px</span>
            </label>

            <label htmlFor="prompter-lh-slider" className="inline-flex items-center gap-2">
              <span style={{ color: 'var(--text)' }}>{t.lineHeight}:</span>
              <input
                id="prompter-lh-slider"
                type="range"
                min={1.3}
                max={2.0}
                step={0.05}
                value={lineHeight}
                onChange={(e) => setLineHeight(Number(e.target.value))}
                className="w-20 cursor-pointer"
              />
              <span className="w-8 font-mono tabular-nums">{lineHeight.toFixed(2)}</span>
            </label>
          </div>

          <div className="hidden items-center gap-1.5 md:flex">
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}>
              Space
            </kbd>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}>
              M
            </kbd>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}>
              R
            </kbd>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}>
              ↑↓
            </kbd>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}>
              F
            </kbd>
            <kbd className="rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}>
              +/-
            </kbd>
          </div>
        </div>
      </div>
    </section>
  );
}
