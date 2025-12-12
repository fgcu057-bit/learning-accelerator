import { readTextFile, readDir } from '@tauri-apps/api/fs';
import { join, currentDir } from '@tauri-apps/api/path';
import yaml from 'js-yaml';
import { ContentIndex, ContentItem, Taxonomy, UserState, AttemptRecord } from '../../../packages/core/types';
import { validateIndexPure } from '../../../packages/content/validator';

async function repoPath(...parts: string[]) {
  const base = await currentDir();
  return join(base, '..', '..', ...parts);
}

async function readYaml<T>(relPath: string): Promise<T> {
  const full = await repoPath(relPath);
  const raw = await readTextFile(full);
  return yaml.load(raw) as T;
}

async function collectYamlFiles(dir: string): Promise<string[]> {
  const fullDir = await repoPath(dir);
  const entries = await readDir(fullDir, { recursive: true });
  const files: string[] = [];
  const walk = (items: typeof entries) => {
    for (const item of items) {
      if (item.children) walk(item.children as any);
      else if (item.path && item.path.endsWith('.yaml')) files.push(item.path);
    }
  };
  walk(entries as any);
  return files;
}

export async function loadTaxonomyData(): Promise<Taxonomy> {
  return readYaml<Taxonomy>('content/cpa/taxonomy.yaml');
}

export async function loadContentIndex(taxonomy: Taxonomy): Promise<ContentIndex> {
  const files = await collectYamlFiles('content/cpa/items');
  const taskFiles = await collectYamlFiles('content/cpa/tasks');
  const all = [...files, ...taskFiles];
  const byId: Record<string, ContentItem> = {};
  const byTopic: Record<string, string[]> = {};
  const bySection: Record<string, string[]> = {};
  for (const file of all) {
    const raw = await readTextFile(file);
    const item = yaml.load(raw) as ContentItem;
    byId[item.id] = item;
    byTopic[item.topic] = byTopic[item.topic] || [];
    byTopic[item.topic].push(item.id);
    bySection[item.section] = bySection[item.section] || [];
    bySection[item.section].push(item.id);
  }
  const index: ContentIndex = { byId, byTopic, bySection };
  const validation = validateIndexPure(index, taxonomy);
  if (!validation.ok) {
    console.warn('Content validation issues', validation.issues);
  }
  return index;
}

export async function loadUserState(): Promise<UserState> {
  try {
    const data = await readTextFile(await repoPath('data/state.json'));
    return JSON.parse(data) as UserState;
  } catch (err) {
    return { schedule: { itemDueAt: {}, itemStreak: {} }, mastery: { topicMastery: {} }, contrastQueue: [] };
  }
}

export async function loadAttempts(): Promise<AttemptRecord[]> {
  try {
    const data = await readTextFile(await repoPath('data/attempts.ndjson'));
    return data
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AttemptRecord);
  } catch (err) {
    return [];
  }
}
