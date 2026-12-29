import { create } from 'zustand';
import type {
  AudioFilterChainConfig,
  FilterPresetId,
  LufsTarget,
  MicConstraintsConfig,
  Project,
  ScriptPacingMode,
  SpeechEngine,
  SpeechLanguage,
  TakeRecord,
  WorkspaceMode,
} from '@/types';
import { storageAdapter } from '@/storage';
import { createDefaultFilterChain, FILTER_PRESETS } from '@/audio/filterChain';
import { createDemoScriptProject, createDemoVideoProject } from '@/data/demos';
import {
  isSpeechRecognitionSupported,
  isTinyAsrSupported,
  suggestSpeechLanguage,
} from '@/speech';
import { getInitialLocale, type Locale } from '@/i18n';

export type ColorSchemePref = 'system' | 'light' | 'dark';

function readInitialColorScheme(): ColorSchemePref {
  try {
    const s = localStorage.getItem('kvc-color-scheme');
    if (s === 'light' || s === 'dark') return s;
  } catch {
    // Ignore
  }
  return 'system';
}

function resolveColorScheme(pref: ColorSchemePref): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function applyColorSchemeToDocument(pref: ColorSchemePref): 'light' | 'dark' {
  const resolved = resolveColorScheme(pref);
  if (typeof document !== 'undefined') {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) {
      meta.content = pref === 'system' ? 'light dark' : pref;
    }
    document.documentElement.dataset.theme = resolved;
  }
  try {
    if (pref === 'system') {
      localStorage.removeItem('kvc-color-scheme');
    } else {
      localStorage.setItem('kvc-color-scheme', pref);
    }
  } catch {
    // Ignore storage errors
  }
  return resolved;
}

interface StudioState {
  initialized: boolean;
  projects: Project[];
  activeProject: Project;
  activeChapterIdx: number;
  takesByChapter: Record<string, TakeRecord[]>;
  filterConfig: AudioFilterChainConfig;

  // Presentation & UI
  locale: Locale;
  colorSchemePref: ColorSchemePref;
  resolvedTheme: 'light' | 'dark';
  fontSize: number;
  lineHeight: number;
  mirrorMode: boolean;
  zenMode: boolean;
  announcement: string;

  // Video & Transport options
  autoPaceEnabled: boolean;
  countdownEnabled: boolean;
  loopChapter: boolean;
  karaokeEnabled: boolean;
  baseSpeed: number;
  syncedRecordPlay: boolean;
  videoVoiceDriftEnabled: boolean;
  videoObjectUrl: string | null;
  videoFileName: string | null;
  videoFileBlob: File | null;

  // Script-Only pacing & Speech
  scriptPacingMode: ScriptPacingMode;
  scriptWpm: number;
  speechEngine: SpeechEngine;
  speechLang: SpeechLanguage;
  autoAdvanceOnStop: boolean;

  // Microphone & Recording v1.1 workflow
  micConfig: MicConstraintsConfig;
  previewWithFilters: boolean;
  autoTrimSilence: boolean;
  punchAndRollEnabled: boolean;
  punchAndRollSec: 2 | 3;
  audioCountdownEnabled: boolean;
  syncClapEnabled: boolean;

  // Modals
  filterRackOpen: boolean;
  scriptEditorOpen: boolean;
  scriptEditorInitialTab: 'parts' | 'markdown' | 'json' | 'subtitles';
  exportModalOpen: boolean;
  shortcutsOpen: boolean;

  // Actions
  init: () => Promise<void>;
  setLocale: (locale: Locale) => void;
  toggleTheme: () => void;
  syncColorSchemeFromStorage: () => void;
  announce: (message: string) => void;

  setWorkspaceMode: (mode: WorkspaceMode) => Promise<void>;
  selectProject: (project: Project) => Promise<void>;
  loadDemo: (kind: 'script' | 'video') => Promise<void>;
  updateActiveProject: (updated: Project) => Promise<void>;
  setActiveChapterIdx: (idx: number) => void;

  setVideoSource: (url: string | null, fileName?: string | null, fileBlob?: File | null) => void;

  addTake: (take: TakeRecord) => Promise<void>;
  updateTakeTrim: (chapterId: string, takeId: string, trimStartSec: number, trimEndSec: number) => Promise<void>;
  deleteTake: (chapterId: string, takeId: string) => Promise<void>;
  approveTake: (chapterId: string, takeId: string) => Promise<void>;
  refreshTakes: (projectId: string) => Promise<void>;

  updateFilterConfig: (updater: (prev: AudioFilterChainConfig) => AudioFilterChainConfig) => Promise<void>;
  applyFilterPreset: (preset: Exclude<FilterPresetId, 'custom'>) => Promise<void>;
  setLufsTarget: (target: LufsTarget) => Promise<void>;

  setFontSize: (size: number) => void;
  setLineHeight: (lh: number) => void;
  toggleMirrorMode: () => void;
  toggleZenMode: () => void;
  setAutoPaceEnabled: (v: boolean) => void;
  setCountdownEnabled: (v: boolean) => void;
  setLoopChapter: (v: boolean) => void;
  setKaraokeEnabled: (v: boolean) => void;
  setBaseSpeed: (v: number) => void;
  setSyncedRecordPlay: (v: boolean) => void;
  setVideoVoiceDriftEnabled: (v: boolean) => void;
  setScriptPacingMode: (v: ScriptPacingMode) => void;
  setScriptWpm: (v: number) => void;
  setSpeechEngine: (v: SpeechEngine) => void;
  setSpeechLang: (v: SpeechLanguage) => void;
  setAutoAdvanceOnStop: (v: boolean) => void;
  setMicConfig: (partial: Partial<MicConstraintsConfig>) => void;
  setPreviewWithFilters: (v: boolean) => void;
  setAutoTrimSilence: (v: boolean) => void;
  setPunchAndRollEnabled: (v: boolean) => void;
  setPunchAndRollSec: (sec: 2 | 3) => void;
  setAudioCountdownEnabled: (v: boolean) => void;
  setSyncClapEnabled: (v: boolean) => void;

  setFilterRackOpen: (open: boolean) => void;
  openScriptEditor: (tab?: 'parts' | 'markdown' | 'json' | 'subtitles') => void;
  setScriptEditorOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
}

function groupTakesByChapter(takes: TakeRecord[]): Record<string, TakeRecord[]> {
  const map: Record<string, TakeRecord[]> = {};
  for (const t of takes) {
    if (!map[t.chapterId]) map[t.chapterId] = [];
    map[t.chapterId].push(t);
  }
  return map;
}

function readInitialSpeechEngine(): SpeechEngine {
  try {
    const saved = localStorage.getItem('kvc-speech-engine');
    if (saved === 'tinyasr' || saved === 'webspeech') return saved;
  } catch {
    // Ignore
  }
  return isSpeechRecognitionSupported() ? 'webspeech' : 'tinyasr';
}

const initialProject = createDemoScriptProject();
const initialScheme = readInitialColorScheme();

export const useStudioStore = create<StudioState>((set, get) => ({
  initialized: false,
  projects: [initialProject, createDemoVideoProject()],
  activeProject: initialProject,
  activeChapterIdx: 0,
  takesByChapter: {},
  filterConfig: createDefaultFilterChain(),

  locale: getInitialLocale(),
  colorSchemePref: initialScheme,
  resolvedTheme: resolveColorScheme(initialScheme),
  fontSize: 30,
  lineHeight: 1.62,
  mirrorMode: false,
  zenMode: false,
  announcement: '',

  autoPaceEnabled: true,
  countdownEnabled: true,
  loopChapter: false,
  karaokeEnabled: true,
  baseSpeed: 1.0,
  syncedRecordPlay: true,
  videoVoiceDriftEnabled: false,
  videoObjectUrl: null,
  videoFileName: null,
  videoFileBlob: null,

  scriptPacingMode:
    isSpeechRecognitionSupported() || isTinyAsrSupported() ? 'voice' : 'wpm',
  scriptWpm: 135,
  speechEngine: readInitialSpeechEngine(),
  speechLang: suggestSpeechLanguage(initialProject.language),
  autoAdvanceOnStop: true,

  micConfig: {
    deviceId: '',
    studioRaw: true,
  },
  previewWithFilters: true,
  autoTrimSilence: true,
  punchAndRollEnabled: false,
  punchAndRollSec: 2,
  audioCountdownEnabled: false,
  syncClapEnabled: false,

  filterRackOpen: false,
  scriptEditorOpen: false,
  scriptEditorInitialTab: 'parts',
  exportModalOpen: false,
  shortcutsOpen: false,

  init: async () => {
    if (get().initialized) return;
    applyColorSchemeToDocument(get().colorSchemePref);

    try {
      const [storedProjects, storedFilters] = await Promise.all([
        storageAdapter.listProjects(),
        storageAdapter.getFilterChainConfig(),
      ]);

      let projects = storedProjects;
      if (projects.length === 0) {
        const demoVideo = createDemoVideoProject();
        const demoScript = createDemoScriptProject();
        demoScript.updatedAt = Math.max(demoScript.updatedAt, demoVideo.updatedAt + 1);
        await storageAdapter.saveProject(demoVideo);
        await storageAdapter.saveProject(demoScript);
        projects = [demoScript, demoVideo];
      }

      const active = projects[0];
      const takes = await storageAdapter.listTakesForProject(active.id);

      set({
        initialized: true,
        projects,
        activeProject: active,
        activeChapterIdx: 0,
        takesByChapter: groupTakesByChapter(takes),
        filterConfig: storedFilters
          ? { lufsTarget: 'off', ...storedFilters }
          : createDefaultFilterChain(),
        speechLang: suggestSpeechLanguage(active.language),
        scriptWpm: Math.round((active.readingSpeedWordsPerSec || 2.25) * 60),
      });
    } catch {
      set({ initialized: true });
    }
  },

  setLocale: (locale) => {
    try {
      localStorage.setItem('kvc-locale', locale);
    } catch {
      // Ignore
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    set({ locale });
  },

  toggleTheme: () => {
    const currentResolved = get().resolvedTheme;
    const target: 'light' | 'dark' = currentResolved === 'dark' ? 'light' : 'dark';
    const systemIsDark =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const systemScheme: 'light' | 'dark' = systemIsDark ? 'dark' : 'light';
    const nextPref: ColorSchemePref = target === systemScheme ? 'system' : target;
    const resolved = applyColorSchemeToDocument(nextPref);
    set({ colorSchemePref: nextPref, resolvedTheme: resolved });
  },

  syncColorSchemeFromStorage: () => {
    const pref = readInitialColorScheme();
    const resolved = applyColorSchemeToDocument(pref);
    set({ colorSchemePref: pref, resolvedTheme: resolved });
  },

  announce: (message) => {
    set({ announcement: '' });
    requestAnimationFrame(() => {
      set({ announcement: message });
    });
  },

  setWorkspaceMode: async (mode) => {
    const { activeProject, projects } = get();
    if (activeProject.mode === mode) return;

    // If user is on a built-in demo, switch directly to the matching demo for an instant showcase
    if (activeProject.isDemo) {
      const matching = projects.find((p) => p.mode === mode && p.isDemo);
      if (matching) {
        await get().selectProject(matching);
        return;
      }
      await get().loadDemo(mode);
      return;
    }

    const updated: Project = {
      ...activeProject,
      mode,
      updatedAt: Date.now(),
    };
    await get().updateActiveProject(updated);
  },

  selectProject: async (project) => {
    const takes = await storageAdapter.listTakesForProject(project.id);
    set({
      activeProject: project,
      activeChapterIdx: 0,
      takesByChapter: groupTakesByChapter(takes),
      speechLang: suggestSpeechLanguage(project.language),
      scriptWpm: Math.max(90, Math.min(200, Math.round((project.readingSpeedWordsPerSec || 2.25) * 60))),
    });
  },

  loadDemo: async (kind) => {
    const demo = kind === 'video' ? createDemoVideoProject() : createDemoScriptProject();
    const existing = await storageAdapter.getProject(demo.id);
    const target = existing || demo;
    if (!existing) {
      await storageAdapter.saveProject(demo);
    }
    const projects = await storageAdapter.listProjects();
    const takes = await storageAdapter.listTakesForProject(target.id);
    set({
      projects: projects.length > 0 ? projects : [target],
      activeProject: target,
      activeChapterIdx: 0,
      takesByChapter: groupTakesByChapter(takes),
      speechLang: suggestSpeechLanguage(target.language),
      scriptWpm: Math.max(90, Math.min(200, Math.round((target.readingSpeedWordsPerSec || 2.25) * 60))),
    });
  },

  updateActiveProject: async (updated) => {
    await storageAdapter.saveProject(updated);
    const projects = await storageAdapter.listProjects();
    const clampedIdx = Math.max(0, Math.min(get().activeChapterIdx, updated.chapters.length - 1));
    set({
      projects: projects.length > 0 ? projects : [updated],
      activeProject: updated,
      activeChapterIdx: clampedIdx,
      speechLang: suggestSpeechLanguage(updated.language),
    });
  },

  setActiveChapterIdx: (idx) => {
    const len = get().activeProject.chapters.length;
    if (len === 0) return;
    set({ activeChapterIdx: Math.max(0, Math.min(len - 1, idx)) });
  },

  setVideoSource: (url, fileName = null, fileBlob = null) => {
    const prev = get().videoObjectUrl;
    if (prev && prev !== url && prev.startsWith('blob:')) {
      URL.revokeObjectURL(prev);
    }
    set({ videoObjectUrl: url, videoFileName: fileName, videoFileBlob: fileBlob });
  },

  addTake: async (take) => {
    await storageAdapter.saveTake(take);
    await get().refreshTakes(take.projectId);
  },

  updateTakeTrim: async (chapterId, takeId, trimStartSec, trimEndSec) => {
    await storageAdapter.updateTakeTrim(takeId, trimStartSec, trimEndSec);
    set((state) => {
      const list = state.takesByChapter[chapterId] || [];
      return {
        takesByChapter: {
          ...state.takesByChapter,
          [chapterId]: list.map((tk) =>
            tk.id === takeId ? { ...tk, trimStartSec, trimEndSec } : tk,
          ),
        },
      };
    });
  },

  deleteTake: async (_chapterId, takeId) => {
    await storageAdapter.deleteTake(takeId);
    await get().refreshTakes(get().activeProject.id);
  },

  approveTake: async (chapterId, takeId) => {
    const projectId = get().activeProject.id;
    await storageAdapter.setApprovedTake(projectId, chapterId, takeId);
    await get().refreshTakes(projectId);
  },

  refreshTakes: async (projectId) => {
    const takes = await storageAdapter.listTakesForProject(projectId);
    set({ takesByChapter: groupTakesByChapter(takes) });
  },

  updateFilterConfig: async (updater) => {
    const next = updater(get().filterConfig);
    set({ filterConfig: next });
    await storageAdapter.saveFilterChainConfig(next);
  },

  applyFilterPreset: async (preset) => {
    const next = structuredClone(FILTER_PRESETS[preset]);
    set({ filterConfig: next });
    await storageAdapter.saveFilterChainConfig(next);
  },

  setLufsTarget: async (target) => {
    const next: AudioFilterChainConfig = {
      ...get().filterConfig,
      lufsTarget: target,
    };
    set({ filterConfig: next });
    await storageAdapter.saveFilterChainConfig(next);
  },

  setFontSize: (size) => set({ fontSize: Math.max(20, Math.min(56, size)) }),
  setLineHeight: (lh) => set({ lineHeight: Math.max(1.3, Math.min(2.0, Number(lh.toFixed(2)))) }),
  toggleMirrorMode: () => set((s) => ({ mirrorMode: !s.mirrorMode })),
  toggleZenMode: () => set((s) => ({ zenMode: !s.zenMode })),
  setAutoPaceEnabled: (v) => set({ autoPaceEnabled: v }),
  setCountdownEnabled: (v) => set({ countdownEnabled: v }),
  setLoopChapter: (v) => set({ loopChapter: v }),
  setKaraokeEnabled: (v) => set({ karaokeEnabled: v }),
  setBaseSpeed: (v) => set({ baseSpeed: v }),
  setSyncedRecordPlay: (v) => set({ syncedRecordPlay: v }),
  setVideoVoiceDriftEnabled: (v) => set({ videoVoiceDriftEnabled: v }),
  setScriptPacingMode: (v) => set({ scriptPacingMode: v }),
  setScriptWpm: (v) => set({ scriptWpm: Math.max(90, Math.min(200, v)) }),
  setSpeechEngine: (v) => {
    try {
      localStorage.setItem('kvc-speech-engine', v);
    } catch {
      // Ignore
    }
    set({ speechEngine: v });
  },
  setSpeechLang: (v) => set({ speechLang: v }),
  setAutoAdvanceOnStop: (v) => set({ autoAdvanceOnStop: v }),
  setMicConfig: (partial) => set((s) => ({ micConfig: { ...s.micConfig, ...partial } })),
  setPreviewWithFilters: (v) => set({ previewWithFilters: v }),
  setAutoTrimSilence: (v) => set({ autoTrimSilence: v }),
  setPunchAndRollEnabled: (v) => set({ punchAndRollEnabled: v }),
  setPunchAndRollSec: (sec) => set({ punchAndRollSec: sec }),
  setAudioCountdownEnabled: (v) => set({ audioCountdownEnabled: v }),
  setSyncClapEnabled: (v) => set({ syncClapEnabled: v }),

  setFilterRackOpen: (open) => set({ filterRackOpen: open }),
  openScriptEditor: (tab = 'parts') =>
    set({ scriptEditorOpen: true, scriptEditorInitialTab: tab }),
  setScriptEditorOpen: (open) => set({ scriptEditorOpen: open }),
  setExportModalOpen: (open) => set({ exportModalOpen: open }),
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
}));
