import fg from 'fast-glob';
import fs from 'fs/promises';
import path from 'path';
import { loadContentPack, loadTaxonomy, validate as validateIndex, defaultSessionConfig } from '../../../packages/content';
import { generateSessionPlan } from '../../../packages/core/session';
import { createJsonStateStore, getDefaultUserState } from '../../../packages/core/state';
import { timestampForPlan } from '../../../packages/core/logging';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

async function main() {
  const nowIso = new Date().toISOString();
  const taxonomyPath = path.resolve('content/cpa/taxonomy.yaml');
  const itemPaths = await fg(['content/cpa/items/**/*.yaml', 'content/cpa/tasks/**/*.yaml'], { dot: false });

  const taxonomy = await loadTaxonomy(taxonomyPath);
  const { index, issues: loadIssues } = await loadContentPack(itemPaths, taxonomy);
  const validation = validateIndex(index, taxonomy);
  const errors = [...loadIssues, ...validation.issues].filter((i) => i.severity === 'error');
  assert(errors.length === 0, 'Content validation failed');

  const store = createJsonStateStore({ statePath: 'data/state.json', attemptsPath: 'data/attempts.ndjson' });
  const userState = (await store.load()) || getDefaultUserState();
  const plan = generateSessionPlan({ nowIso, config: defaultSessionConfig(), index, userState });

  const itemTypes = plan.steps.map((s) => index.byId[s.itemId]?.type || 'unknown');
  assert(itemTypes.includes('do_task'), 'Plan missing do_task');
  assert(itemTypes.includes('teach_back'), 'Plan missing teach_back');

  for (let i = 2; i < plan.steps.length; i++) {
    const t0 = index.byId[plan.steps[i].itemId]?.topic;
    const t1 = index.byId[plan.steps[i - 1].itemId]?.topic;
    const t2 = index.byId[plan.steps[i - 2].itemId]?.topic;
    assert(!(t0 && t1 && t2 && t0 === t1 && t1 === t2), 'Plan violates max consecutive topic rule');
  }

  const logDir = path.resolve('logs');
  await fs.mkdir(logDir, { recursive: true });
  const ts = timestampForPlan(new Date(plan.createdAt));
  const planPath = path.join(logDir, `plan_smoke_${ts}.json`);
  await fs.writeFile(planPath, JSON.stringify(plan, null, 2), 'utf8');

  console.log('Smoke test passed. Plan written to', path.relative(process.cwd(), planPath));
}

main().catch((err) => {
  console.error('Smoke test failed:', err.message || err);
  process.exitCode = 1;
});
