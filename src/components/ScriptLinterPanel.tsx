import { AlertTriangle, CheckCircle2, FilePenLine, Info } from 'lucide-react';
import type { ProjectLintReport } from '@/parsers/scriptLinter';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';

interface ScriptLinterPanelProps {
  report: ProjectLintReport;
  activeChapterId: string;
  onJumpToChapter: (index: number) => void;
}

export function ScriptLinterPanel({
  report,
  activeChapterId,
  onJumpToChapter,
}: ScriptLinterPanelProps) {
  const { locale, openScriptEditor } = useStudioStore();
  const t = TRANSLATIONS[locale];
  const activeSummary = report.byChapterId[activeChapterId];
  const activeCount = activeSummary?.issues.length ?? 0;

  return (
    <details
      className="linter-details rounded-lg text-xs"
      data-script-linter="true"
      style={{
        background: 'var(--surface-2)',
        border: `1px solid ${report.totalIssues > 0 ? 'var(--warn-border)' : 'var(--border)'}`,
      }}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 font-semibold select-none">
        <span className="flex items-center gap-1.5 min-w-0">
          {report.totalIssues > 0 ? (
            <AlertTriangle
              size={13}
              style={{ color: 'var(--warn-text)' }}
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              size={13}
              style={{ color: 'var(--ok-text)' }}
              aria-hidden="true"
            />
          )}
          <span>{t.linterTitle}</span>
          {report.totalIssues > 0 ? (
            <span
              className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
              style={{
                background: 'var(--warn-bg)',
                border: '1px solid var(--warn-border)',
                color: 'var(--warn-text)',
              }}
            >
              {report.totalIssues}
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>· {t.linterClean}</span>
          )}
        </span>

        {activeSummary && activeCount > 0 && (
          <span className="flex shrink-0 flex-wrap items-center gap-1">
            {activeSummary.dense && (
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: 'var(--warn-bg)',
                  color: 'var(--warn-text)',
                }}
              >
                {t.linterDense}
              </span>
            )}
            {activeSummary.longBreathCount > 0 && (
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: 'var(--warn-bg)',
                  color: 'var(--warn-text)',
                }}
              >
                {t.linterLongBreath} ({activeSummary.longBreathCount})
              </span>
            )}
            {activeSummary.hazards.length > 0 && (
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: 'var(--speed-bg)',
                  color: 'var(--speed-text)',
                }}
              >
                {activeSummary.hazards.slice(0, 3).join(' · ')}
                {activeSummary.hazards.length > 3 ? ` +${activeSummary.hazards.length - 3}` : ''}
              </span>
            )}
          </span>
        )}
      </summary>

      <div
        className="studio-scroll flex max-h-44 flex-col gap-1.5 overflow-y-auto px-3 py-2"
        style={{ borderTop: '1px solid var(--border)' }}
      >
        {report.allIssues.length === 0 ? (
          <p className="m-0 text-xs" style={{ color: 'var(--text-muted)' }}>
            {t.linterClean}
          </p>
        ) : (
          report.allIssues.map((issue, idx) => {
            const isWarn = issue.severity === 'warning';
            const badgeText =
              issue.kind === 'dense_chapter'
                ? t.linterDense
                : issue.kind === 'long_breath'
                  ? t.linterLongBreath
                  : t.linterHazards;
            return (
              <div
                key={`${issue.chapterId}-${issue.kind}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2.5 py-1.5"
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  {isWarn ? (
                    <AlertTriangle
                      size={13}
                      className="mt-0.5 shrink-0"
                      style={{ color: 'var(--warn-text)' }}
                      aria-hidden="true"
                    />
                  ) : (
                    <Info
                      size={13}
                      className="mt-0.5 shrink-0"
                      style={{ color: 'var(--speed-text)' }}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 text-xs">
                    <button
                      type="button"
                      className="mr-1.5 cursor-pointer border-0 bg-transparent p-0 font-bold underline"
                      style={{ color: 'var(--accent)' }}
                      onClick={() => onJumpToChapter(issue.chapterIndex)}
                    >
                      {String(issue.chapterIndex + 1).padStart(2, '0')}. {issue.chapterTitle}
                    </button>
                    <span
                      className="mr-1.5 rounded px-1 py-0.5 text-[10px] font-bold"
                      style={
                        isWarn
                          ? { background: 'var(--warn-bg)', color: 'var(--warn-text)' }
                          : { background: 'var(--speed-bg)', color: 'var(--speed-text)' }
                      }
                    >
                      {badgeText}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>{issue.message}</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-studio px-2 text-[11px]"
                  style={{ minBlockSize: '26px' }}
                  onClick={() => {
                    onJumpToChapter(issue.chapterIndex);
                    openScriptEditor('parts');
                  }}
                >
                  <FilePenLine size={11} aria-hidden="true" />
                  <span>{t.linterEditAction}</span>
                </button>
              </div>
            );
          })
        )}
      </div>
    </details>
  );
}
