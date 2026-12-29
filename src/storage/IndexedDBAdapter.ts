import Dexie, { type EntityTable } from 'dexie';
import type { AudioFilterChainConfig, Project, TakeRecord } from '@/types';
import type { StorageAdapter } from './StorageAdapter';

interface SettingEntry {
  key: string;
  value: unknown;
}

class KandoVoiceCueDB extends Dexie {
  projects!: EntityTable<Project, 'id'>;
  takes!: EntityTable<TakeRecord, 'id'>;
  settings!: EntityTable<SettingEntry, 'key'>;

  constructor() {
    super('KandoVoiceCueDB');
    this.version(1).stores({
      projects: 'id, updatedAt, mode',
      takes: 'id, projectId, [projectId+chapterId], createdAt',
      settings: 'key',
    });
  }
}

export class IndexedDBAdapter implements StorageAdapter {
  private db: KandoVoiceCueDB;

  constructor() {
    this.db = new KandoVoiceCueDB();
  }

  async listProjects(): Promise<Project[]> {
    return this.db.projects.orderBy('updatedAt').reverse().toArray();
  }

  async getProject(id: string): Promise<Project | undefined> {
    return this.db.projects.get(id);
  }

  async saveProject(project: Project): Promise<void> {
    await this.db.projects.put(project);
  }

  async deleteProject(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.projects, this.db.takes, async () => {
      await this.db.projects.delete(id);
      await this.db.takes.where('projectId').equals(id).delete();
    });
  }

  async listTakesForProject(projectId: string): Promise<TakeRecord[]> {
    return this.db.takes.where('projectId').equals(projectId).sortBy('createdAt');
  }

  async listTakesForChapter(projectId: string, chapterId: string): Promise<TakeRecord[]> {
    return this.db.takes
      .where('[projectId+chapterId]')
      .equals([projectId, chapterId])
      .sortBy('createdAt');
  }

  async saveTake(take: TakeRecord): Promise<void> {
    await this.db.transaction('rw', this.db.takes, async () => {
      if (take.approved) {
        const existing = await this.db.takes
          .where('[projectId+chapterId]')
          .equals([take.projectId, take.chapterId])
          .toArray();
        for (const item of existing) {
          if (item.id !== take.id && item.approved) {
            await this.db.takes.update(item.id, { approved: false });
          }
        }
      }
      await this.db.takes.put(take);
    });
  }

  async updateTakeTrim(takeId: string, trimStartSec: number, trimEndSec: number): Promise<void> {
    await this.db.takes.update(takeId, { trimStartSec, trimEndSec });
  }

  async deleteTake(takeId: string): Promise<void> {
    const target = await this.db.takes.get(takeId);
    if (!target) return;
    await this.db.transaction('rw', this.db.takes, async () => {
      await this.db.takes.delete(takeId);
      if (target.approved) {
        const remaining = await this.db.takes
          .where('[projectId+chapterId]')
          .equals([target.projectId, target.chapterId])
          .sortBy('createdAt');
        const newest = remaining[remaining.length - 1];
        if (newest) {
          await this.db.takes.update(newest.id, { approved: true });
        }
      }
    });
  }

  async setApprovedTake(projectId: string, chapterId: string, takeId: string): Promise<void> {
    await this.db.transaction('rw', this.db.takes, async () => {
      const existing = await this.db.takes
        .where('[projectId+chapterId]')
        .equals([projectId, chapterId])
        .toArray();
      for (const item of existing) {
        const shouldApprove = item.id === takeId;
        if (item.approved !== shouldApprove) {
          await this.db.takes.update(item.id, { approved: shouldApprove });
        }
      }
    });
  }

  async deleteTakesForProject(projectId: string): Promise<void> {
    await this.db.takes.where('projectId').equals(projectId).delete();
  }

  async getFilterChainConfig(): Promise<AudioFilterChainConfig | undefined> {
    const row = await this.db.settings.get('audioFilterChain');
    return row?.value as AudioFilterChainConfig | undefined;
  }

  async saveFilterChainConfig(config: AudioFilterChainConfig): Promise<void> {
    await this.db.settings.put({ key: 'audioFilterChain', value: config });
  }
}

export const storageAdapter: StorageAdapter = new IndexedDBAdapter();
