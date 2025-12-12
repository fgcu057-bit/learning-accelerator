import fs from 'fs/promises';
import path from 'path';
import { AttemptRecord, SessionPlan, SessionSummary } from './types';

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

function timestampString(date: Date): string {
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

export async function writeSessionArtifact(args: {
  logDir: string;
  plan: SessionPlan;
  attempts: AttemptRecord[];
  summary: SessionSummary;
}): Promise<string> {
  const { logDir, plan, attempts, summary } = args;
  await ensureDir(logDir);
  const ts = timestampString(new Date(summary.finishedAt));
  const filePath = path.join(logDir, `session_${ts}.json`);
  const payload = { plan, attempts, summary };
  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return filePath;
}

export async function writeRunLog(args: { logDir: string; content: string }): Promise<string> {
  const { logDir, content } = args;
  await ensureDir(logDir);
  const ts = timestampString(new Date());
  const filePath = path.join(logDir, `run_${ts}.log`);
  await fs.writeFile(filePath, content, 'utf8');
  return filePath;
}

export function timestampForPlan(now: Date = new Date()): string {
  return timestampString(now);
}
