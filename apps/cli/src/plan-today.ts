import fg from 'fast-glob';
import fs from 'fs/promises';
import path from 'path';
import { loadContentPack, loadTaxonomy, validate as validateIndex, defaultSessionConfig } from '../../../packages/content';
import { generateSessionPlan } from '../../../packages/core/session';
import { createJsonStateStore } from '../../../packages/core/state';

function formatLocalDateSeed(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseArgs(argv: string[]) {
  const args = { seed: undefined as string | undefined, fresh: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--fresh') args.fresh = true;
    if (arg === '--seed') {
      args.seed = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function sanitizeSeed(seed: string): string {
  return seed.replace(/[^a-zA-Z0-9_-]/g, '');
}

async function writePlanLog(plan: any, seed: string) {
  const logDir = path.resolve('logs');
  await fs.mkdir(logDir, { recursive: true });
  const filePath = path.join(logDir, `plan_${seed}.json`);
  await fs.writeFile(filePath, JSON.stringify(plan, null, 2), 'utf8');
  return filePath;
}

async function tryLoadExistingPlan(seed: string): Promise<any | null> {
  const filePath = path.resolve('logs', `plan_${seed}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err: any) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const { seed: seedArg, fresh } = parseArgs(argv);
  const now = new Date();
  const dailySeed = sanitizeSeed(seedArg || formatLocalDateSeed(now));
  const nowIso = now.toISOString();
  const taxonomyPath = path.resolve('content/cpa/taxonomy.yaml');
  const itemPaths = await fg(['content/cpa/items/**/*.yaml', 'content/cpa/tasks/**/*.yaml'], { dot: false });

  const taxonomy = await loadTaxonomy(taxonomyPath);
  const { index, issues: loadIssues } = await loadContentPack(itemPaths, taxonomy);
  const validation = validateIndex(index, taxonomy);
  const allIssues = [...loadIssues, ...validation.issues];
  const errors = allIssues.filter((i) => i.severity === 'error');
  if (errors.length > 0) {
    console.error('Cannot generate plan: content validation failed.');
    for (const issue of allIssues) {
      const location = issue.path ? `${issue.path}` : issue.itemId || '';
      console.error(`- [${issue.severity}] ${issue.message}${location ? ` (${location})` : ''}`);
    }
    process.exitCode = 1;
    return;
  }

  const store = createJsonStateStore({ statePath: 'data/state.json', attemptsPath: 'data/attempts.ndjson' });
  const userState = await store.load();
  const config = { ...defaultSessionConfig(), seed: dailySeed };

  let plan = null;
  if (!fresh) {
    plan = await tryLoadExistingPlan(dailySeed);
  }
  if (!plan) {
    plan = generateSessionPlan({ nowIso, config, index, userState });
  }

  const planPath = await writePlanLog(plan, dailySeed);

  const sectionCounts: Record<string, number> = {};
  for (const step of plan.steps) {
    const item = index.byId[step.itemId];
    if (!item) continue;
    sectionCounts[item.section] = (sectionCounts[item.section] || 0) + 1;
  }

  console.log('Generated session plan');
  console.log(`Plan ID: ${plan.planId}`);
  console.log(`Steps: ${plan.steps.length}`);
  console.log('By section:', sectionCounts);
  console.log(`Wrote plan: ${path.relative(process.cwd(), planPath)}`);
}

main().catch((err) => {
  console.error('plan:today failed:', err);
  process.exitCode = 1;
});
