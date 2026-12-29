import type { AudioFilterChainConfig, Project, TakeRecord } from '@/types';

export interface StorageAdapter {
  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<Project | undefined>;
  saveProject(project: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;

  listTakesForProject(projectId: string): Promise<TakeRecord[]>;
  listTakesForChapter(projectId: string, chapterId: string): Promise<TakeRecord[]>;
  saveTake(take: TakeRecord): Promise<void>;
  updateTakeTrim(takeId: string, trimStartSec: number, trimEndSec: number): Promise<void>;
  deleteTake(takeId: string): Promise<void>;
  setApprovedTake(projectId: string, chapterId: string, takeId: string): Promise<void>;
  deleteTakesForProject(projectId: string): Promise<void>;

  getFilterChainConfig(): Promise<AudioFilterChainConfig | undefined>;
  saveFilterChainConfig(config: AudioFilterChainConfig): Promise<void>;
}
