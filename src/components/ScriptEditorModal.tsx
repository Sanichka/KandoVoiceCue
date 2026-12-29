import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Scissors, Trash2 } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import type { Chapter } from '@/types';
import {
  countSpeakableWords,
  estimateSpeakDurationSec,
  parseJsonToProject,
  parseMarkdownToProject,
  parseSrtOrVttToProject,
  recalculateProjectMetrics,
  serializeProjectToMarkdown,
} from '@/parsers';
import { sanitizeSlug } from '@/utils/time';
import { StudioDialog } from './StudioDialog';

type EditorTab = 'parts' | 'markdown' | 'json' | 'subtitles';

export function ScriptEditorModal() {
  const {
    scriptEditorOpen,
    scriptEditorInitialTab,
    setScriptEditorOpen,
    activeProject,
    scriptWpm,
    locale,
    updateActiveProject,
    selectProject,
    announce,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];
  const [tab, setTab] = useState<EditorTab>('parts');
  const [projectName, setProjectName] = useState('');
  const [draftChapters, setDraftChapters] = useState<Chapter[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [markdownInput, setMarkdownInput] = useState('');
  const [jsonInput, setJsonInput] = useState('');
  const [srtInput, setSrtInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!scriptEditorOpen) return;
    setTab(scriptEditorInitialTab);
    setProjectName(activeProject.name);
    setDraftChapters(structuredClone(activeProject.chapters));
    setSelectedIdx(0);
    setMarkdownInput(serializeProjectToMarkdown(activeProject));
    setJsonInput(JSON.stringify(activeProject, null, 2));
    setErrorMsg(null);
  }, [scriptEditorOpen, scriptEditorInitialTab, activeProject]);

  const wps = Math.max(0.5, scriptWpm / 60);

  const mdPreview = useMemo(() => {
    if (!markdownInput.trim()) return null;
    try {
      const parsed = parseMarkdownToProject(markdownInput, { wpm: scriptWpm });
      return {
        parts: parsed.chapters.length,
        words: parsed.totalWords,
        estSec: parsed.estimatedVoiceoverSec,
      };
    } catch {
      return null;
    }
  }, [markdownInput, scriptWpm]);

  const srtPreview = useMemo(() => {
    if (!srtInput.trim()) return null;
    try {
      const parsed = parseSrtOrVttToProject(srtInput, { wpm: scriptWpm });
      return {
        cues: parsed.chapters.length,
        words: parsed.totalWords,
        durationLabel: parsed.totalDurationLabel || '00:00',
      };
    } catch {
      return null;
    }
  }, [srtInput, scriptWpm]);

  const selectedChapter = draftChapters[selectedIdx];

  const handleUpdateChapter = (idx: number, patch: Partial<Chapter>) => {
    setDraftChapters((prev) =>
      prev.map((ch, i) => {
        if (i !== idx) return ch;
        const nextText = patch.voiceoverText ?? ch.voiceoverText;
        const wordCount = countSpeakableWords(nextText);
        const estimatedSpeakSec = estimateSpeakDurationSec(wordCount, wps);
        return {
          ...ch,
          ...patch,
          wordCount,
          estimatedSpeakSec,
        };
      }),
    );
  };

  const handleAddPart = () => {
    const nextNum = draftChapters.length + 1;
    const newCh: Chapter = {
      id: `${String(nextNum).padStart(2, '0')}_part_${Date.now().toString(36)}`,
      title: `Part ${nextNum}`,
      voiceoverText: '',
      wordCount: 0,
      estimatedSpeakSec: 0,
      pacingRatio: null,
      speedAdjustment: null,
    };
    setDraftChapters((prev) => [...prev, newCh]);
    setSelectedIdx(draftChapters.length);
  };

  const handleSplitPart = (idx: number) => {
    const target = draftChapters[idx];
    if (!target) return;
    const paragraphs = target.voiceoverText.split(/\n\s*\n/).filter((p) => p.trim());
    let firstHalf = target.voiceoverText;
    let secondHalf = '';

    if (paragraphs.length >= 2) {
      const mid = Math.ceil(paragraphs.length / 2);
      firstHalf = paragraphs.slice(0, mid).join('\n\n');
      secondHalf = paragraphs.slice(mid).join('\n\n');
    } else {
      const words = target.voiceoverText.trim().split(/\s+/);
      const mid = Math.ceil(words.length / 2);
      firstHalf = words.slice(0, mid).join(' ');
      secondHalf = words.slice(mid).join(' ');
    }

    const w1 = countSpeakableWords(firstHalf);
    const w2 = countSpeakableWords(secondHalf);
    const updatedFirst: Chapter = {
      ...target,
      voiceoverText: firstHalf,
      wordCount: w1,
      estimatedSpeakSec: estimateSpeakDurationSec(w1, wps),
    };
    const createdSecond: Chapter = {
      id: `${String(idx + 2).padStart(2, '0')}_${sanitizeSlug(target.title)}_b`,
      title: `${target.title} (Part 2)`,
      voiceoverText: secondHalf,
      wordCount: w2,
      estimatedSpeakSec: estimateSpeakDurationSec(w2, wps),
      pacingRatio: null,
      speedAdjustment: null,
    };

    setDraftChapters((prev) => [
      ...prev.slice(0, idx),
      updatedFirst,
      createdSecond,
      ...prev.slice(idx + 1),
    ]);
    setSelectedIdx(idx + 1);
  };

  const handleMovePart = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= draftChapters.length) return;
    setDraftChapters((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
    setSelectedIdx(targetIdx);
  };

  const handleDeletePart = (idx: number) => {
    if (draftChapters.length <= 1) return;
    setDraftChapters((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx(Math.max(0, idx - 1));
  };

  const handleSaveParts = async () => {
    const recalculated = recalculateProjectMetrics(
      {
        ...activeProject,
        name: projectName.trim() || activeProject.name,
        chapters: draftChapters,
        isDemo: false,
      },
      scriptWpm,
    );
    await updateActiveProject(recalculated);
    announce(`Saved ${recalculated.chapters.length} script parts`);
    setScriptEditorOpen(false);
  };

  const handleApplyMarkdown = async () => {
    setErrorMsg(null);
    if (!markdownInput.trim()) {
      setErrorMsg('Please paste Markdown content first.');
      return;
    }
    try {
      const project = parseMarkdownToProject(markdownInput, { wpm: scriptWpm });
      await updateActiveProject(project);
      await selectProject(project);
      announce(`Loaded Markdown project with ${project.chapters.length} parts`);
      setScriptEditorOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse Markdown.');
    }
  };

  const handleApplyJson = async () => {
    setErrorMsg(null);
    try {
      const project = parseJsonToProject(jsonInput);
      await updateActiveProject(project);
      await selectProject(project);
      announce(`Loaded JSON project with ${project.chapters.length} chapters`);
      setScriptEditorOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid JSON.');
    }
  };

  const handleApplySrt = async () => {
    setErrorMsg(null);
    if (!srtInput.trim()) {
      setErrorMsg('Please paste .SRT or .VTT subtitle content first.');
      return;
    }
    try {
      const project = parseSrtOrVttToProject(srtInput, { wpm: scriptWpm });
      await updateActiveProject(project);
      await selectProject(project);
      announce(`Imported ${project.chapters.length} subtitle cues`);
      setScriptEditorOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse SRT/VTT.');
    }
  };

  return (
    <StudioDialog
      open={scriptEditorOpen}
      onClose={() => setScriptEditorOpen(false)}
      title={t.scriptEditorTitle}
      wide
      closeLabel={t.close}
      footer={
        <>
          <button
            type="button"
            className="btn-studio"
            onClick={() => setScriptEditorOpen(false)}
          >
            {t.cancel}
          </button>
          {tab === 'parts' && (
            <button
              type="button"
              className="btn-studio btn-studio-primary"
              onClick={() => void handleSaveParts()}
            >
              {t.saveChanges}
            </button>
          )}
          {tab === 'markdown' && (
            <button
              type="button"
              className="btn-studio btn-studio-primary"
              onClick={() => void handleApplyMarkdown()}
            >
              {t.applyMarkdown}
            </button>
          )}
          {tab === 'json' && (
            <button
              type="button"
              className="btn-studio btn-studio-primary"
              onClick={() => void handleApplyJson()}
            >
              {t.applyJson}
            </button>
          )}
          {tab === 'subtitles' && (
            <button
              type="button"
              className="btn-studio btn-studio-primary"
              onClick={() => void handleApplySrt()}
            >
              {t.applySrt}
            </button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Script editor mode"
          className="flex flex-wrap gap-1.5 pb-3"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          {(
            [
              { id: 'parts', label: t.tabPartsEditor },
              { id: 'markdown', label: t.tabMarkdownImport },
              { id: 'json', label: t.tabJsonImport },
              { id: 'subtitles', label: t.tabSrtImport },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`btn-studio text-xs ${tab === item.id ? 'btn-studio-active' : ''}`}
              onClick={() => {
                setTab(item.id);
                setErrorMsg(null);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg px-3 py-2 text-xs font-medium"
            style={{
              background: 'var(--warn-bg)',
              border: '1px solid var(--warn-border)',
              color: 'var(--warn-text)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Tab 1: Parts Editor */}
        {tab === 'parts' && (
          <div className="flex flex-col gap-3">
            <label htmlFor="edt-proj-name" className="flex flex-col gap-1 text-xs font-semibold">
              <span style={{ color: 'var(--text-muted)' }}>{t.projectNameLabel}</span>
              <input
                id="edt-proj-name"
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className="rounded-lg px-3 py-2 text-sm"
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                }}
              />
            </label>

            <div className="grid gap-3 md:grid-cols-[240px_1fr]">
              {/* Left parts list */}
              <div
                className="flex flex-col gap-2 rounded-xl p-2.5"
                style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">
                    {t.partsTitle} ({draftChapters.length})
                  </span>
                  <button
                    type="button"
                    className="btn-studio px-2 text-xs"
                    style={{ minBlockSize: '28px' }}
                    onClick={handleAddPart}
                  >
                    <Plus size={12} aria-hidden="true" />
                    <span>{t.addPart}</span>
                  </button>
                </div>

                <ol className="studio-scroll m-0 flex max-h-[300px] list-none flex-col gap-1 overflow-y-auto p-0">
                  {draftChapters.map((ch, idx) => (
                    <li key={ch.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedIdx(idx)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs"
                        style={{
                          background: idx === selectedIdx ? 'var(--surface-2)' : 'transparent',
                          border: `1px solid ${idx === selectedIdx ? 'var(--accent)' : 'transparent'}`,
                          color: 'var(--text)',
                        }}
                      >
                        <span className="min-w-0 truncate font-medium">
                          {String(idx + 1).padStart(2, '0')}. {ch.title}
                        </span>
                        <span
                          className="shrink-0 font-mono text-[11px] tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {ch.wordCount}w
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Right active part editor */}
              {selectedChapter && (
                <div
                  className="flex flex-col gap-3 rounded-xl p-3"
                  style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                      {selectedChapter.wordCount} {t.wordsUnit} · ~{selectedChapter.estimatedSpeakSec}s ({scriptWpm} WPM)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn-studio px-2 text-xs"
                        style={{ minBlockSize: '28px' }}
                        disabled={selectedIdx === 0}
                        aria-label={t.moveUp}
                        title={t.moveUp}
                        onClick={() => handleMovePart(selectedIdx, -1)}
                      >
                        <ArrowUp size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn-studio px-2 text-xs"
                        style={{ minBlockSize: '28px' }}
                        disabled={selectedIdx === draftChapters.length - 1}
                        aria-label={t.moveDown}
                        title={t.moveDown}
                        onClick={() => handleMovePart(selectedIdx, 1)}
                      >
                        <ArrowDown size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn-studio px-2 text-xs"
                        style={{ minBlockSize: '28px' }}
                        onClick={() => handleSplitPart(selectedIdx)}
                      >
                        <Scissors size={12} aria-hidden="true" />
                        <span>{t.splitPart}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-studio px-2 text-xs"
                        style={{ minBlockSize: '28px' }}
                        disabled={draftChapters.length <= 1}
                        aria-label={t.deletePart}
                        title={t.deletePart}
                        onClick={() => handleDeletePart(selectedIdx)}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <label htmlFor="edt-part-title" className="flex flex-col gap-1 text-xs font-semibold">
                    <span style={{ color: 'var(--text-muted)' }}>{t.partTitleLabel}</span>
                    <input
                      id="edt-part-title"
                      type="text"
                      value={selectedChapter.title}
                      onChange={(e) => handleUpdateChapter(selectedIdx, { title: e.target.value })}
                      className="rounded-lg px-3 py-2 text-sm"
                      style={{
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                      }}
                    />
                  </label>

                  <label htmlFor="edt-part-body" className="flex flex-col gap-1 text-xs font-semibold">
                    <span style={{ color: 'var(--text-muted)' }}>{t.partTextLabel}</span>
                    <textarea
                      id="edt-part-body"
                      rows={9}
                      value={selectedChapter.voiceoverText}
                      onChange={(e) =>
                        handleUpdateChapter(selectedIdx, { voiceoverText: e.target.value })
                      }
                      className="studio-scroll rounded-lg px-3 py-2.5 text-sm leading-relaxed"
                      style={{
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Markdown Import / Paste */}
        {tab === 'markdown' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label htmlFor="edt-md-area" className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                {t.markdownPasteLabel}
              </label>
              {mdPreview && (
                <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                  {mdPreview.parts} parts · {mdPreview.words} {t.wordsUnit} · ~{mdPreview.estSec}s
                </span>
              )}
            </div>
            <textarea
              id="edt-md-area"
              rows={13}
              value={markdownInput}
              onChange={(e) => setMarkdownInput(e.target.value)}
              placeholder={`# Episode Title\n\n## Intro\n[smile] Welcome back! [pause 2s]\n\n## Main Point\n[slow] Let's walk through the steps.`}
              className="studio-scroll rounded-xl px-3.5 py-3 font-mono text-xs leading-relaxed sm:text-sm"
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
          </div>
        )}

        {/* Tab 3: JSON Import */}
        {tab === 'json' && (
          <div className="flex flex-col gap-2.5">
            <label htmlFor="edt-json-area" className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              {t.jsonPasteLabel}
            </label>
            <textarea
              id="edt-json-area"
              rows={13}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              className="studio-scroll rounded-xl px-3.5 py-3 font-mono text-xs leading-relaxed"
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
          </div>
        )}

        {/* Tab 4: SRT / VTT Subtitle Import */}
        {tab === 'subtitles' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label htmlFor="edt-srt-area" className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                {t.srtPasteLabel}
              </label>
              {srtPreview && (
                <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                  {srtPreview.cues} cues · {srtPreview.words} {t.wordsUnit} · {srtPreview.durationLabel}
                </span>
              )}
            </div>
            <textarea
              id="edt-srt-area"
              rows={13}
              value={srtInput}
              onChange={(e) => setSrtInput(e.target.value)}
              placeholder={`1\n00:00:00,000 --> 00:00:04,500\nWelcome to our dubbing session!\n\n2\n00:00:04,800 --> 00:00:09,200\nEach subtitle block becomes a timed chapter.`}
              className="studio-scroll rounded-xl px-3.5 py-3 font-mono text-xs leading-relaxed"
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            />
          </div>
        )}
      </div>
    </StudioDialog>
  );
}
