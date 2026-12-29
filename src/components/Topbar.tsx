import {
  Download,
  FilePenLine,
  Film,
  FlipHorizontal2,
  FolderOpen,
  Keyboard,
  Maximize2,
  Mic,
  Moon,
  SlidersHorizontal,
  Sun,
  Video,
  FileText,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import { countActiveFilters } from '@/audio/filterChain';

interface TopbarProps {
  onImportFiles: (files: FileList) => void;
}

export function Topbar({ onImportFiles }: TopbarProps) {
  const {
    activeProject,
    filterConfig,
    locale,
    resolvedTheme,
    mirrorMode,
    zenMode,
    setWorkspaceMode,
    loadDemo,
    setLocale,
    toggleTheme,
    toggleMirrorMode,
    toggleZenMode,
    setFilterRackOpen,
    openScriptEditor,
    setExportModalOpen,
    setShortcutsOpen,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];
  const activeFilterCount = countActiveFilters(filterConfig);

  return (
    <header
      className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5"
      style={{
        background: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      {/* Left: Brand + Mode Switch + Demo Presets */}
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg"
            style={{ background: 'var(--accent-strong)', color: '#ffffff' }}
            aria-hidden="true"
          >
            <Mic size={15} />
          </span>
          <h1 className="m-0 text-sm font-bold tracking-tight sm:text-base">
            {t.appName}
          </h1>
        </div>

        {/* Workspace Mode Segmented Switch */}
        <div
          role="group"
          aria-label="Workspace mode"
          className="inline-flex rounded-lg p-0.5"
          style={{
            background: 'var(--bg)',
            border: '1px solid var(--border)',
          }}
        >
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors"
            style={{
              background: activeProject.mode === 'script' ? 'var(--accent-strong)' : 'transparent',
              color: activeProject.mode === 'script' ? '#ffffff' : 'var(--text-muted)',
              border: 'none',
              minBlockSize: '28px',
            }}
            aria-pressed={activeProject.mode === 'script'}
            onClick={() => void setWorkspaceMode('script')}
          >
            <FileText size={13} aria-hidden="true" />
            <span>{t.modeScript}</span>
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors"
            style={{
              background: activeProject.mode === 'video' ? 'var(--accent-strong)' : 'transparent',
              color: activeProject.mode === 'video' ? '#ffffff' : 'var(--text-muted)',
              border: 'none',
              minBlockSize: '28px',
            }}
            aria-pressed={activeProject.mode === 'video'}
            onClick={() => void setWorkspaceMode('video')}
          >
            <Video size={13} aria-hidden="true" />
            <span>{t.modeVideo}</span>
          </button>
        </div>

        {/* Built-in Demo Quick Switch */}
        <div className="hidden xl:flex items-center gap-1.5" role="group" aria-label="Demo presets">
          <button
            type="button"
            className={`btn-studio text-xs ${activeProject.id === 'demo-script-only' ? 'btn-studio-active' : ''}`}
            onClick={() => void loadDemo('script')}
          >
            {t.demoScript}
          </button>
          <button
            type="button"
            className={`btn-studio text-xs ${activeProject.id === 'demo-video-synced' ? 'btn-studio-active' : ''}`}
            onClick={() => void loadDemo('video')}
          >
            {t.demoVideo}
          </button>
        </div>
      </div>

      {/* Right: Studio Actions + Presentation */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className="btn-studio"
          onClick={() => openScriptEditor('parts')}
        >
          <FilePenLine size={14} aria-hidden="true" />
          <span>{t.editScript}</span>
        </button>

        <label className="btn-studio" htmlFor="topbar-import-file">
          <FolderOpen size={14} aria-hidden="true" />
          <span>{t.importScript}</span>
          <input
            id="topbar-import-file"
            type="file"
            className="visually-hidden"
            accept=".json,.md,.markdown,.txt,.srt,.vtt,application/json,text/markdown,text/vtt"
            onChange={(e) => {
              if (e.target.files?.length) onImportFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>

        {activeProject.mode === 'video' && (
          <label className="btn-studio" htmlFor="topbar-video-file">
            <Film size={14} aria-hidden="true" />
            <span>{t.loadVideo}</span>
            <input
              id="topbar-video-file"
              type="file"
              className="visually-hidden"
              accept="video/*,.mp4,.webm,.mov,.mkv"
              onChange={(e) => {
                if (e.target.files?.length) onImportFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        )}

        <button
          type="button"
          className="btn-studio"
          onClick={() => setFilterRackOpen(true)}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>{t.filterRack}</span>
          {activeFilterCount > 0 && (
            <span
              className="rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums"
              style={{
                background: 'var(--ok-bg)',
                color: 'var(--ok-text)',
                border: '1px solid var(--ok-border)',
              }}
            >
              {activeFilterCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className="btn-studio btn-studio-primary"
          onClick={() => setExportModalOpen(true)}
        >
          <Download size={14} aria-hidden="true" />
          <span>{t.exportSuite}</span>
        </button>

        <div
          className="mx-0.5 hidden h-5 w-px sm:block"
          style={{ background: 'var(--border)' }}
          aria-hidden="true"
        />

        <button
          type="button"
          className={`btn-studio px-2 ${mirrorMode ? 'btn-studio-active' : ''}`}
          aria-pressed={mirrorMode}
          aria-label={t.mirrorMode}
          title={t.mirrorMode}
          onClick={toggleMirrorMode}
        >
          <FlipHorizontal2 size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`btn-studio px-2 ${zenMode ? 'btn-studio-active' : ''}`}
          aria-pressed={zenMode}
          aria-label={t.zenMode}
          title={`${t.zenMode} (F)`}
          onClick={toggleZenMode}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn-studio px-2"
          aria-label={t.shortcuts}
          title={t.shortcuts}
          onClick={() => setShortcutsOpen(true)}
        >
          <Keyboard size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn-studio px-2 text-xs font-bold uppercase"
          aria-label={`${t.languageSwitch}: ${locale.toUpperCase()}`}
          onClick={() => setLocale(locale === 'en' ? 'uk' : 'en')}
        >
          {locale === 'en' ? 'EN' : 'UK'}
        </button>

        <button
          type="button"
          className="btn-studio px-2"
          aria-label={t.themeToggle}
          title={t.themeToggle}
          onClick={toggleTheme}
        >
          {resolvedTheme === 'dark' ? (
            <Sun size={15} aria-hidden="true" />
          ) : (
            <Moon size={15} aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}
