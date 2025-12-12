import fs from 'fs/promises';
import path from 'path';
import { AttemptRecord, StateStore, UserState } from './types';

const defaultState: UserState = {
  schedule: { itemDueAt: {}, itemStreak: {} },
  mastery: { topicMastery: {} },
  contrastQueue: [],
};

async function ensureDir(filePath: string) {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
}

export function createJsonStateStore(paths: { statePath: string; attemptsPath: string }): StateStore {
  const { statePath, attemptsPath } = paths;

  async function load(): Promise<UserState> {
    try {
      const raw = await fs.readFile(statePath, 'utf8');
      const parsed = JSON.parse(raw) as UserState;
      if (!parsed.schedule) parsed.schedule = { itemDueAt: {}, itemStreak: {} };
      if (!parsed.mastery) parsed.mastery = { topicMastery: {} };
      if (!parsed.contrastQueue) parsed.contrastQueue = [];
      return parsed;
    } catch (err: any) {
      if (err.code === 'ENOENT') return defaultState;
      throw err;
    }
  }

  async function save(userState: UserState): Promise<void> {
    await ensureDir(statePath);
    await fs.writeFile(statePath, JSON.stringify(userState, null, 2), 'utf8');
  }

  async function appendAttempt(attempt: AttemptRecord): Promise<void> {
    await ensureDir(attemptsPath);
    const line = JSON.stringify(attempt);
    await fs.appendFile(attemptsPath, `${line}\n`, 'utf8');
  }

  return { load, save, appendAttempt };
}

export function getDefaultUserState(): UserState {
  return JSON.parse(JSON.stringify(defaultState));
}
