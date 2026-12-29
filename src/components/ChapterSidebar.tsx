import { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Circle, Mic, Zap, Turtle, PauseCircle } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import type { ProjectLintReport } from '@/parsers/scriptLinter';

interface ChapterSidebarProps {
  onSelectChapter: (index: number) => void;
  lintReport?: ProjectLintReport;
}

export function ChapterSidebar({ onSelectChapter, lintReport }: ChapterSidebarProps) {
  const { activeProject, activeChapterIdx, takesByChapter, locale } = useStudioStore();
  const t = TRANSLATIONS[locale];
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeBtnRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeChapterIdx]);

  const totalChapters = activeProject.chapters.length;
  const approvedCount = activeProject.chapters.reduce((acc, ch) => {
    const takes = takesByChapter[ch.id] || [];
    return acc + (takes.some((tk) => tk.approved) ? 1 : 0);
  }, 0);

  const progressPct = totalChapters > 0 ? Math.round((approvedCount / totalChapters) * 100) : 0;

  return (
    <aside
      aria-label={activeProject.mode === 'video' ? t.chaptersTitle : t.partsTitle}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
      }}
    >
      <div
        className="flex flex-col gap-2 px-3.5 py-2.5"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <h2 className="m-0 text-sm font-bold">
            {activeProject.mode === 'video' ? t.chaptersTitle : t.partsTitle} ({totalChapters})
          </h2>
          <span
            className="font-semibold tabular-nums"
            style={{ color: approvedCount === totalChapters && totalChapters > 0 ? 'var(--ok-text)' : 'var(--text-muted)' }}
          >
            {approvedCount} / {totalChapters} {t.readyProgress}
          </span>
        </div>

        <progress
          className="studio-progress"
          max={100}
          value={progressPct}
          aria-label={`${approvedCount} of ${totalChapters} ${t.readyProgress}`}
          style={
            {
              '--progress-fill': approvedCount === totalChapters && totalChapters > 0 ? 'var(--ok-border)' : 'var(--accent)',
              blockSize: '5px',
            } as React.CSSProperties
          }
        />
      </div>

      <nav aria-label={t.chaptersTitle} className="flex min-h-0 flex-1 flex-col">
        <ol className="studio-scroll m-0 flex flex-1 list-none flex-col gap-1 overflow-y-auto p-2">
          {activeProject.chapters.map((ch, idx) => {
            const isActive = idx === activeChapterIdx;
            const takes = takesByChapter[ch.id] || [];
            const hasApproved = takes.some((tk) => tk.approved);
            const hasTakes = takes.length > 0;
            const adj = ch.speedAdjustment;
            const lintSummary = lintReport?.byChapterId[ch.id];
            const lintWarnCount = lintSummary
              ? lintSummary.issues.filter((i) => i.severity === 'warning').length
              : 0;

            return (
              <li key={ch.id}>
                <button
                  ref={isActive ? activeBtnRef : undefined}
                  type="button"
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => onSelectChapter(idx)}
                  className="grid w-full cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors"
                  style={{
                    background: isActive ? 'var(--surface-2)' : 'transparent',
                    border: `1px solid ${isActive ? 'var(--accent)' : 'transparent'}`,
                    boxShadow: isActive ? 'inset 3px 0 0 var(--accent)' : 'none',
                    color: 'var(--text)',
                  }}
                >
                  <span
                    className="text-xs font-bold tabular-nums whitespace-nowrap"
                    style={{ color: 'var(--accent)' }}
                  >
                    {String(idx + 1).padStart(2, '0')}
                    {activeProject.mode === 'video' && ch.startLabel ? ` · ${ch.startLabel}` : ''}
                  </span>

                  <span className="min-w-0 truncate text-[13px] font-medium leading-snug">
                    {ch.title}
                  </span>

                  <span className="flex shrink-0 items-center gap-1">
                    {lintWarnCount > 0 && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded-full px-1 py-0.5 text-[10px] font-bold"
                        style={{
                          background: 'var(--warn-bg)',
                          color: 'var(--warn-text)',
                        }}
                        title={`${t.linterTitle}: ${lintWarnCount}`}
                      >
                        <AlertTriangle size={9} aria-hidden="true" />
                      </span>
                    )}
                    {activeProject.mode === 'video' && adj && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums"
                        style={
                          adj.action === 'speed_up_or_trim'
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
                        {adj.action === 'speed_up_or_trim' ? (
                          <>
                            <Zap size={10} aria-hidden="true" />
                            {adj.recommendedSpeed}x
                          </>
                        ) : adj.freezeHoldSec ? (
                          <>
                            <PauseCircle size={10} aria-hidden="true" />+{adj.freezeHoldSec}s
                          </>
                        ) : (
                          <>
                            <Turtle size={10} aria-hidden="true" />
                            {adj.recommendedSpeed}x
                          </>
                        )}
                      </span>
                    )}

                    {/* Recording Status Badge */}
                    {hasApproved ? (
                      <span
                        className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          background: 'var(--ok-bg)',
                          border: '1px solid var(--ok-border)',
                          color: 'var(--ok-text)',
                        }}
                        title={`${t.statusApproved} (${takes.length})`}
                      >
                        <CheckCircle2 size={10} aria-hidden="true" />
                        <span>{takes.length}</span>
                      </span>
                    ) : hasTakes ? (
                      <span
                        className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          background: 'var(--warn-bg)',
                          border: '1px solid var(--warn-border)',
                          color: 'var(--warn-text)',
                        }}
                        title={`${t.statusRecorded} (${takes.length})`}
                      >
                        <Mic size={10} aria-hidden="true" />
                        <span>{takes.length}</span>
                      </span>
                    ) : (
                      <Circle
                        size={11}
                        style={{ color: 'var(--border)' }}
                        aria-label={t.statusEmpty}
                      />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </aside>
  );
}
