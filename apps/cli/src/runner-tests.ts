import assert from 'assert';
import fs from 'fs/promises';
import path from 'path';
import { loadContentPack, loadTaxonomy, validate as validateIndex, defaultSessionConfig } from '../../../packages/content';
import { generateSessionPlan } from '../../../packages/core/session';
import { createScriptPrompt, runPlan } from './run-today';
import { SessionPlan } from '../../../packages/core/types';
import { getDefaultUserState } from '../../../packages/core/state';

async function loadIndex() {
  const taxonomy = await loadTaxonomy(path.resolve('content/cpa/taxonomy.yaml'));
  const itemPaths = await (await import('fast-glob')).default(['content/cpa/items/**/*.yaml', 'content/cpa/tasks/**/*.yaml'], { dot: false });
  const { index, issues: loadIssues } = await loadContentPack(itemPaths, taxonomy);
  const validation = validateIndex(index, taxonomy);
  const errors = [...loadIssues, ...validation.issues].filter((i) => i.severity === 'error');
  assert.strictEqual(errors.length, 0, 'Content validation failed for tests');
  return index;
}

async function cleanTestState() {
  await fs.rm('data/test_state.json', { force: true });
  await fs.rm('data/test_attempts.ndjson', { force: true });
}

async function testRetrievalOrder(index: any) {
  const nowIso = new Date().toISOString();
  const plan: SessionPlan = {
    planId: 'plan_test_retrieval',
    createdAt: nowIso,
    seed: 'retrieval-test',
    steps: [{ stepId: 's1', itemId: 'FAR.REV.0001' }],
  };
  const prompt = createScriptPrompt(['my attempt', 'y', '5']);
  const result = await runPlan(plan, index, getDefaultUserState(), nowIso, prompt, {
    statePath: 'data/test_state.json',
    attemptsPath: 'data/test_attempts.ndjson',
  });
  assert.ok(!result.error, 'Run had error');
  const transcript = prompt.transcript.join('\n');
  assert.ok(transcript.indexOf('Answer:') > transcript.indexOf('Your answer:'), 'Answer revealed before attempt');
  assert.strictEqual(result.attempts.length, 1, 'Expected one attempt');
  assert.strictEqual(result.attempts[0].correct, true, 'Expected correct attempt');
}

async function testErrorTagsRequired(index: any) {
  const nowIso = new Date().toISOString();
  const plan: SessionPlan = {
    planId: 'plan_test_mcq',
    createdAt: nowIso,
    seed: 'mcq-test',
    steps: [{ stepId: 's1', itemId: 'AUD.EVID.0001' }],
  };
  const prompt = createScriptPrompt(['1', 'n', 'concept_gap', '3']);
  const result = await runPlan(plan, index, getDefaultUserState(), nowIso, prompt, {
    statePath: 'data/test_state.json',
    attemptsPath: 'data/test_attempts.ndjson',
  });
  assert.ok(!result.error, 'Run had error');
  const attempt = result.attempts[0];
  assert.ok(attempt.errorTags && attempt.errorTags.length > 0, 'Error tags required on incorrect');
}

async function testUnsureDefaults(index: any) {
  const nowIso = new Date().toISOString();
  const plan: SessionPlan = {
    planId: 'plan_test_unsure',
    createdAt: nowIso,
    seed: 'unsure-test',
    steps: [{ stepId: 's1', itemId: 'FAR.REV.0001' }],
  };
  const prompt = createScriptPrompt(['guess', 'u', '', '4']);
  const result = await runPlan(plan, index, getDefaultUserState(), nowIso, prompt, {
    statePath: 'data/test_state.json',
    attemptsPath: 'data/test_attempts.ndjson',
  });
  assert.ok(!result.error, 'Run had error');
  const attempt = result.attempts[0];
  assert.ok(attempt.errorTags?.includes('concept_gap'), 'Unsure should default concept_gap');
  assert.strictEqual(attempt.correct, false, 'Unsure should be incorrect');
}

async function testIdkDefaults(index: any) {
  const nowIso = new Date().toISOString();
  const plan: SessionPlan = {
    planId: 'plan_test_idk',
    createdAt: nowIso,
    seed: 'idk-test',
    steps: [{ stepId: 's1', itemId: 'FAR.REV.0001' }],
  };
  const prompt = createScriptPrompt(['idk', '', '']);
  const result = await runPlan(plan, index, getDefaultUserState(), nowIso, prompt, {
    statePath: 'data/test_state.json',
    attemptsPath: 'data/test_attempts.ndjson',
  });
  assert.ok(!result.error, 'Run had error');
  const attempt = result.attempts[0];
  assert.ok(attempt.errorTags?.includes('concept_gap'), 'idk should default concept_gap');
  assert.strictEqual(attempt.confidence, 1, 'idk should default confidence 1');
  assert.strictEqual(attempt.correct, false, 'idk should be incorrect');
}

async function testContrastInjection(index: any) {
  const nowIso = new Date().toISOString();
  const plan: SessionPlan = {
    planId: 'plan_test_contrast',
    createdAt: nowIso,
    seed: 'contrast-test',
    steps: [{ stepId: 's1', itemId: 'FAR.REV.0001' }],
  };
  const userState = getDefaultUserState();
  const prompt = createScriptPrompt(['my attempt', 'n', 'confusion_pair', '3']);
  const result = await runPlan(plan, index, userState, nowIso, prompt, {
    statePath: 'data/test_state.json',
    attemptsPath: 'data/test_attempts.ndjson',
  });
  assert.ok(!result.error, 'Run had error');
  assert.ok(userState.contrastQueue && userState.contrastQueue.length > 0, 'Contrast queue should receive an item');
  const nextPlan = generateSessionPlan({ nowIso, config: defaultSessionConfig(), index, userState });
  const hasContrast = nextPlan.steps.some((s) => s.itemId === userState.contrastQueue![0]);
  assert.ok(hasContrast, 'Next session should include a queued contrast item');
}

async function main() {
  await cleanTestState();
  const index = await loadIndex();
  await testRetrievalOrder(index);
  await testErrorTagsRequired(index);
  await testUnsureDefaults(index);
  await testIdkDefaults(index);
  await testContrastInjection(index);
  console.log('Runner scripted tests passed');
}

main().catch((err) => {
  console.error('Runner scripted tests failed:', err.message || err);
  process.exitCode = 1;
});
