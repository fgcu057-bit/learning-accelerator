import fg from 'fast-glob';
import fs from 'fs/promises';
import path from 'path';
import readline from 'readline';
import { loadContentPack, loadTaxonomy, validate as validateIndex, defaultSessionConfig } from '../../../packages/content';
import { generateSessionPlan } from '../../../packages/core/session';
import { createJsonStateStore, getDefaultUserState } from '../../../packages/core/state';
import { scheduleNext } from '../../../packages/core/scheduler';
import { writeRunLog, writeSessionArtifact } from '../../../packages/core/logging';
import {
  AttemptRecord,
  ContentIndex,
  ErrorTag,
  ItemId,
  SessionPlan,
  SessionSummary,
  UserState,
} from '../../../packages/core/types';

interface Prompt {
  ask(question: string): Promise<string>;
  close(): Promise<void>;
  transcript: string[];
}

type RunResult = {
  attempts: AttemptRecord[];
  summary?: SessionSummary;
  lastItemId?: string;
  error?: Error;
};

function recordLine(prompt: Prompt, line: string) {
  prompt.transcript.push(line);
  console.log(line);
}

function pickContrastItemId(index: ContentIndex, currentItemId: ItemId): ItemId | undefined {
  const current = index.byId[currentItemId];
  if (!current) return undefined;
  const candidatesSameSection = Object.values(index.byId)
    .filter((it) => it.type === 'recall' && it.id !== currentItemId && it.topic !== current.topic && it.section === current.section)
    .map((it) => it.id)
    .sort();
  if (candidatesSameSection.length > 0) return candidatesSameSection[0];
  const candidatesOther = Object.values(index.byId)
    .filter((it) => it.type === 'recall' && it.id !== currentItemId && it.topic !== current.topic)
    .map((it) => it.id)
    .sort();
  return candidatesOther[0];
}

function formatLocalDateSeed(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseArgs(argv: string[]) {
  const args = { seed: undefined as string | undefined, fresh: false, limit: undefined as number | undefined, scriptPath: undefined as string | undefined, scriptJson: undefined as string | undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--fresh') args.fresh = true;
    if (arg === '--seed') {
      args.seed = argv[i + 1];
      i += 1;
    }
    if (arg === '--limit') {
      const v = argv[i + 1];
      args.limit = v ? Number(v) : undefined;
      i += 1;
    }
    if (arg === '--script') {
      args.scriptPath = argv[i + 1];
      i += 1;
    }
    if (arg === '--script-json') {
      args.scriptJson = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function sanitizeSeed(seed: string): string {
  return seed.replace(/[^a-zA-Z0-9_-]/g, '');
}

async function tryLoadExistingPlan(seed: string): Promise<SessionPlan | null> {
  const filePath = path.resolve('logs', `plan_${seed}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as SessionPlan;
  } catch (err: any) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writePlanLog(plan: SessionPlan, seed: string) {
  const logDir = path.resolve('logs');
  await fs.mkdir(logDir, { recursive: true });
  const filePath = path.join(logDir, `plan_${seed}.json`);
  await fs.writeFile(filePath, JSON.stringify(plan, null, 2), 'utf8');
  return filePath;
}

function createInteractivePrompt(): Prompt {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const transcript: string[] = [];
  return {
    ask(question: string): Promise<string> {
      transcript.push(question.trim());
      return new Promise((resolve) => rl.question(question, (answer) => {
        transcript.push(`> ${answer}`);
        resolve(answer);
      }));
    },
    async close() {
      rl.close();
    },
    transcript,
  };
}

export function createScriptPrompt(responses: string[]): Prompt {
  const transcript: string[] = [];
  let idx = 0;
  return {
    async ask(question: string): Promise<string> {
      transcript.push(question.trim());
      if (idx >= responses.length) {
        throw new Error('Scripted input exhausted');
      }
      const answer = responses[idx];
      idx += 1;
      transcript.push(`> ${answer}`);
      return answer;
    },
    async close() {},
    transcript,
  };
}

function listErrorTags(): ErrorTag[] {
  return ['concept_gap', 'misapplied_rule', 'confusion_pair', 'calculation', 'reading', 'careless', 'time_pressure'];
}

async function promptErrorTags(prompt: Prompt, defaultTags?: ErrorTag[]): Promise<ErrorTag[]> {
  const allowed = new Set(listErrorTags());
  while (true) {
    const defaultMsg = defaultTags && defaultTags.length > 0 ? ` (default: ${defaultTags.join(', ')})` : '';
    const answer = (await prompt.ask(`Select error tags (comma-separated) from: ${Array.from(allowed).join(', ')}${defaultMsg}: `)).trim();
    const parts = answer.split(',').map((p) => p.trim()).filter(Boolean);
    const invalid = parts.filter((p) => !allowed.has(p as ErrorTag));
    if (parts.length === 0) {
      if (defaultTags && defaultTags.length > 0) return defaultTags;
      recordLine(prompt, 'Error tags required for incorrect answer.');
      continue;
    }
    if (invalid.length > 0) {
      recordLine(prompt, `Invalid tags: ${invalid.join(', ')}. Try again.`);
      continue;
    }
    return parts as ErrorTag[];
  }
}

async function promptConfidence(prompt: Prompt, defaultValue?: 1 | 2 | 3 | 4 | 5): Promise<1 | 2 | 3 | 4 | 5> {
  while (true) {
    const suffix = defaultValue ? ` [default ${defaultValue}]` : '';
    const answer = (await prompt.ask(`Confidence (1-5)${suffix}: `)).trim();
    if (!answer && defaultValue) return defaultValue;
    const num = Number(answer);
    if ([1, 2, 3, 4, 5].includes(num)) return num as 1 | 2 | 3 | 4 | 5;
    recordLine(prompt, 'Invalid confidence. Try again.');
  }
}

async function handleRecall(
  prompt: Prompt,
  item: any,
  index: ContentIndex,
  nowIso: string
): Promise<AttemptRecord> {
  const start = Date.now();
  let correct = false;
  let response: string | undefined;
  let selectedChoiceIndex: number | undefined;
  let idkAttempt = false;

  if (item.format === 'mcq') {
    const choices = item.choices || [];
    const choiceLines = choices.map((c: string, i: number) => `${i + 1}) ${c}`).join('\n');
    recordLine(prompt, `Q: ${item.prompt}`);
    recordLine(prompt, choiceLines);
    recordLine(prompt, 'Submit your attempt before reveal.');
    while (true) {
      const ans = (await prompt.ask('Your choice (1-n): ')).trim();
      if (ans.toLowerCase() === 'idk') {
        idkAttempt = true;
        response = 'idk';
        selectedChoiceIndex = undefined;
        break;
      }
      const idx = Number(ans) - 1;
      if (!Number.isNaN(idx) && idx >= 0 && idx < choices.length) {
        selectedChoiceIndex = idx;
        response = choices[idx];
        break;
      }
      recordLine(prompt, 'Invalid choice. Try again.');
    }
  } else {
    recordLine(prompt, `Q: ${item.prompt}`);
    recordLine(prompt, 'Submit your attempt before reveal.');
    response = await prompt.ask('Your answer: ');
    if (response.trim().toLowerCase() === 'idk') {
      idkAttempt = true;
    }
  }

  recordLine(prompt, `Answer: ${item.answer_key}`);
  recordLine(prompt, `Explanation: ${item.explanation}`);

  let userChoice: string | undefined;
  if (!idkAttempt) {
    userChoice = (await prompt.ask('Were you correct? (y/n/u): ')).trim().toLowerCase();
  } else {
    userChoice = 'u';
  }

  if (userChoice === 'y') correct = true;
  else correct = false;

  const defaultErrorTags: ErrorTag[] | undefined = userChoice === 'u' || idkAttempt ? (['concept_gap'] as ErrorTag[]) : undefined;

  let errorTags: ErrorTag[] | undefined;
  if (!correct) {
    errorTags = await promptErrorTags(prompt, defaultErrorTags);
  }

  const defaultConfidence = idkAttempt ? (1 as 1 | 2 | 3 | 4 | 5) : undefined;
  const confidence = await promptConfidence(prompt, defaultConfidence);

  const secondsToAnswer = Math.max(1, Math.round((Date.now() - start) / 1000));
  return {
    itemId: item.id,
    occurredAt: nowIso,
    correct,
    confidence,
    response,
    selectedChoiceIndex,
    errorTags,
    secondsToAnswer,
  };
}

async function handleDoTask(prompt: Prompt, item: any, nowIso: string): Promise<AttemptRecord> {
  const start = Date.now();
  recordLine(prompt, `Do Task: ${item.prompt}`);
  recordLine(prompt, 'Submit your attempt before reveal.');
  const response = await prompt.ask('Your response: ');
  const idkAttempt = response.trim().toLowerCase() === 'idk';
  recordLine(prompt, 'Answer: Reflect on rubric elements provided in content.');
  let correct = false;
  let choice = 'u';
  if (!idkAttempt) {
    choice = (await prompt.ask('Did you meet expectations? (y/n/u): ')).trim().toLowerCase();
  }
  correct = choice === 'y';
  let errorTags: ErrorTag[] | undefined;
  if (!correct) {
    const defaultTags: ErrorTag[] | undefined = choice === 'u' || idkAttempt ? ['concept_gap'] : undefined;
    errorTags = await promptErrorTags(prompt, defaultTags);
  }
  const confidence = await promptConfidence(prompt, idkAttempt ? 1 : undefined);
  const secondsToAnswer = Math.max(1, Math.round((Date.now() - start) / 1000));
  return {
    itemId: item.id,
    occurredAt: nowIso,
    correct,
    confidence,
    response,
    errorTags,
    secondsToAnswer,
  };
}

async function handleTeachBack(prompt: Prompt, item: any, nowIso: string): Promise<AttemptRecord> {
  const start = Date.now();
  recordLine(prompt, `Teach-back: ${item.prompt}`);
  recordLine(prompt, 'Submit your attempt before reveal.');
  const response = await prompt.ask('Your teach-back: ');
  const idkAttempt = response.trim().toLowerCase() === 'idk';
  recordLine(prompt, 'Answer: Compare against your notes/reference.');
  let correct = false;
  let choice = 'u';
  if (!idkAttempt) {
    choice = (await prompt.ask('Was your teach-back solid? (y/n/u): ')).trim().toLowerCase();
  }
  correct = choice === 'y';
  let errorTags: ErrorTag[] | undefined;
  if (!correct) {
    const defaultTags: ErrorTag[] | undefined = choice === 'u' || idkAttempt ? ['concept_gap'] : undefined;
    errorTags = await promptErrorTags(prompt, defaultTags);
  }
  const confidence = await promptConfidence(prompt, idkAttempt ? 1 : undefined);
  const secondsToAnswer = Math.max(1, Math.round((Date.now() - start) / 1000));
  return {
    itemId: item.id,
    occurredAt: nowIso,
    correct,
    confidence,
    response,
    errorTags,
    secondsToAnswer,
  };
}

async function runPlan(
  plan: SessionPlan,
  index: ContentIndex,
  userState: UserState,
  nowIso: string,
  prompt: Prompt,
  storePaths: { statePath: string; attemptsPath: string }
): Promise<RunResult> {
  const attempts: AttemptRecord[] = [];
  const store = createJsonStateStore(storePaths);
  let lastItemId: string | undefined;
  const initialContrast = new Set(userState.contrastQueue || []);
  try {
    for (const step of plan.steps) {
      const item = index.byId[step.itemId];
      if (!item) {
        prompt.transcript.push(`Missing item for step ${step.stepId}`);
        continue;
      }
      lastItemId = item.id;
      let attempt: AttemptRecord;
      if (item.type === 'recall') {
        attempt = await handleRecall(prompt, item, index, nowIso);
      } else if (item.type === 'do_task') {
        attempt = await handleDoTask(prompt, item, nowIso);
      } else {
        attempt = await handleTeachBack(prompt, item, nowIso);
      }

      const sched = scheduleNext({ attempt, prevSchedule: userState.schedule, nowIso });
      userState.schedule.itemDueAt[attempt.itemId] = sched.nextDueAt;
      userState.schedule.itemStreak[attempt.itemId] = sched.newStreak;
      if (attempt.errorTags?.includes('confusion_pair')) {
        const contrastId = pickContrastItemId(index, attempt.itemId);
        if (contrastId) {
          userState.contrastQueue = userState.contrastQueue || [];
          if (!userState.contrastQueue.includes(contrastId)) {
            userState.contrastQueue.push(contrastId);
          }
        }
      }
      attempts.push(attempt);
      await store.appendAttempt(attempt);
    }
    const served = new Set(plan.steps.map((s) => s.itemId));
    userState.contrastQueue = (userState.contrastQueue || []).filter((id) => !served.has(id) || !initialContrast.has(id));
    await store.save(userState);
    const summary: SessionSummary = {
      planId: plan.planId,
      startedAt: plan.createdAt,
      finishedAt: new Date().toISOString(),
      totalAttempts: attempts.length,
      correctCount: attempts.filter((a) => a.correct).length,
      topErrorTags: listErrorTags().map((tag) => ({ tag, count: attempts.filter((a) => a.errorTags?.includes(tag)).length })).filter((e) => e.count > 0),
    };
    return { attempts, summary, lastItemId };
  } catch (err) {
    return { attempts, summary: undefined, lastItemId, error: err as Error };
  }
}

export { runPlan };

async function loadScriptResponses(args: { scriptPath?: string; scriptJson?: string }): Promise<string[] | undefined> {
  if (args.scriptJson) {
    return JSON.parse(args.scriptJson);
  }
  if (args.scriptPath) {
    const raw = await fs.readFile(args.scriptPath, 'utf8');
    return JSON.parse(raw);
  }
  return undefined;
}

async function main() {
  const argv = process.argv.slice(2);
  const { seed: seedArg, fresh, limit, scriptPath, scriptJson } = parseArgs(argv);
  const now = new Date();
  const seed = sanitizeSeed(seedArg || formatLocalDateSeed(now));
  const nowIso = now.toISOString();

  const scriptResponses = await loadScriptResponses({ scriptPath, scriptJson });
  const prompt = scriptResponses ? createScriptPrompt(scriptResponses) : createInteractivePrompt();

  let runLogPath = '';
  try {
    const taxonomyPath = path.resolve('content/cpa/taxonomy.yaml');
    const itemPaths = await fg(['content/cpa/items/**/*.yaml', 'content/cpa/tasks/**/*.yaml'], { dot: false });
    const taxonomy = await loadTaxonomy(taxonomyPath);
    const { index, issues: loadIssues } = await loadContentPack(itemPaths, taxonomy);
    const validation = validateIndex(index, taxonomy);
    const allIssues = [...loadIssues, ...validation.issues];
    const errors = allIssues.filter((i) => i.severity === 'error');
    if (errors.length > 0) {
      console.error('Cannot run session: content validation failed.');
      for (const issue of allIssues) {
        const location = issue.path ? `${issue.path}` : issue.itemId || '';
        console.error(`- [${issue.severity}] ${issue.message}${location ? ` (${location})` : ''}`);
      }
      process.exitCode = 1;
      return;
    }

    const store = createJsonStateStore({ statePath: 'data/state.json', attemptsPath: 'data/attempts.ndjson' });
    const userState = (await store.load()) || getDefaultUserState();

    let plan = null;
    if (!fresh) {
      plan = await tryLoadExistingPlan(seed);
    }
    if (!plan) {
      const config = { ...defaultSessionConfig(), seed };
      plan = generateSessionPlan({ nowIso, config, index, userState });
      await writePlanLog(plan, seed);
    }

    if (limit && limit > 0 && limit < plan.steps.length) {
      plan = { ...plan, steps: plan.steps.slice(0, limit) };
    }

    const result = await runPlan(plan, index, userState, nowIso, prompt, {
      statePath: 'data/state.json',
      attemptsPath: 'data/attempts.ndjson',
    });
    if (result.error) {
      (result.error as any).lastItemId = result.lastItemId;
      throw result.error;
    }

    if (!result.summary) {
      throw new Error('Session summary missing');
    }
    const artifactPath = await writeSessionArtifact({ logDir: 'logs', plan, attempts: result.attempts, summary: result.summary });
    runLogPath = await writeRunLog({ logDir: 'logs', content: prompt.transcript.join('\n') });

    console.log('Session completed');
    console.log(`Plan: ${artifactPath}`);
    console.log(`Run log: ${runLogPath}`);
  } catch (err: any) {
    const lastItemId = err?.lastItemId ? `Last item: ${err.lastItemId}\n` : '';
    runLogPath = await writeRunLog({
      logDir: 'logs',
      content: `${prompt.transcript.join('\n')}\n${lastItemId}ERROR: ${err.message}\nSTACK: ${err.stack}`,
    });
    console.error('Session failed. See run log for details:', path.relative(process.cwd(), runLogPath));
    process.exitCode = 1;
  } finally {
    await prompt.close();
  }
}

if (require.main === module) {
  main();
}
