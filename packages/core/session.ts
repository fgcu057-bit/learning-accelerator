import {
  ContentIndex,
  ItemId,
  SessionConfig,
  SessionPlan,
  SessionStep,
  TopicId,
  UserState,
} from './types';

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let state = hashSeed(seed) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeStepId(index: number, rng: () => number): string {
  return `step_${index}_${Math.floor(rng() * 1e6)}`;
}

function sanitizeSeed(seed: string): string {
  return seed.replace(/[^a-zA-Z0-9_-]/g, '');
}

function isDue(nowIso: string, dueAt?: string): boolean {
  if (!dueAt) return false;
  return new Date(dueAt).getTime() <= new Date(nowIso).getTime();
}

interface CandidateItem {
  id: ItemId;
  topic: TopicId;
  section: string;
  type: 'recall' | 'do_task' | 'teach_back';
  due: boolean;
  mastery: number;
}

function pickByPriority(
  candidates: CandidateItem[],
  count: number,
  duePriority: number,
  rng: () => number
): CandidateItem[] {
  const dueItems = candidates.filter((c) => c.due);
  const nonDue = candidates.filter((c) => !c.due);
  const dueCount = Math.min(dueItems.length, Math.round(count * duePriority));
  const chosen: CandidateItem[] = [];
  const sortedDue = [...dueItems].sort((a, b) => a.id.localeCompare(b.id));
  chosen.push(...sortedDue.slice(0, dueCount));

  const remainingNeeded = count - chosen.length;
  if (remainingNeeded <= 0) {
    return chosen;
  }

  const sortedNonDue = [...nonDue].sort((a, b) => {
    if (a.mastery !== b.mastery) return a.mastery - b.mastery;
    return a.id.localeCompare(b.id);
  });

  const selectionPool = shuffle(sortedNonDue, rng);
  for (const item of selectionPool) {
    if (chosen.length >= count) break;
    chosen.push(item);
  }

  // If still short, backfill with remaining due items deterministically
  if (chosen.length < count) {
    for (const item of sortedDue.slice(dueCount)) {
      if (chosen.length >= count) break;
      chosen.push(item);
    }
  }

  return chosen;
}

function enforceInterleaving(items: CandidateItem[], maxConsecutive: number, rng: () => number): CandidateItem[] {
  const shuffled = shuffle(items, rng);
  const result: CandidateItem[] = [];

  for (const item of shuffled) {
    result.push(item);
  }

  for (let i = 0; i < result.length; i++) {
    let streak = 1;
    for (let j = i - 1; j >= 0; j--) {
      if (result[j].topic === result[i].topic) streak += 1;
      else break;
    }
    if (streak > maxConsecutive) {
      // find swap candidate later with different topic
      let swapIndex = -1;
      for (let k = i + 1; k < result.length; k++) {
        if (result[k].topic !== result[i].topic) {
          swapIndex = k;
          break;
        }
      }
      if (swapIndex !== -1) {
        const tmp = result[i];
        result[i] = result[swapIndex];
        result[swapIndex] = tmp;
      }
    }
  }

  return result;
}

export function generateSessionPlan(args: {
  nowIso: string;
  config: SessionConfig;
  index: ContentIndex;
  userState: UserState;
}): SessionPlan {
  const { nowIso, config, index, userState } = args;
  const seed = config.seed || nowIso;
  const rng = createRng(seed);
  const masteryByTopic = userState.mastery.topicMastery || {};
  const dueByItem = userState.schedule.itemDueAt || {};
  const contrastQueue = userState.contrastQueue || [];

  const contrastSet = new Set<string>(contrastQueue);
  const contrastItems: CandidateItem[] = [];
  for (const itemId of contrastQueue) {
    const item = index.byId[itemId];
    if (!item) continue;
    contrastItems.push({
      id: item.id,
      topic: item.topic,
      section: item.section,
      type: item.type,
      due: isDue(nowIso, dueByItem[item.id]),
      mastery: masteryByTopic[item.topic] ?? 0,
    });
  }

  const candidates: CandidateItem[] = Object.values(index.byId).map((item) => {
    const due = isDue(nowIso, dueByItem[item.id]);
    const mastery = masteryByTopic[item.topic] ?? 0;
    return { id: item.id, topic: item.topic, section: item.section, type: item.type, due, mastery } as CandidateItem;
  });

  const recallCandidates = candidates.filter((c) => c.type === 'recall' && !contrastSet.has(c.id));
  const doTaskCandidates = candidates.filter((c) => c.type === 'do_task' && !contrastSet.has(c.id));
  const teachBackCandidates = candidates.filter((c) => c.type === 'teach_back' && !contrastSet.has(c.id));

  const recalls = pickByPriority(recallCandidates, config.recallCount, config.duePriority, rng);
  const doTasks = pickByPriority(doTaskCandidates, config.doTaskCount, config.duePriority, rng);
  const teachBacks = pickByPriority(teachBackCandidates, config.teachBackCount, config.duePriority, rng);

  const combined = [...contrastItems, ...recalls, ...doTasks, ...teachBacks].slice(0, config.itemsPerSession);
  const ordered = enforceInterleaving(combined, config.maxConsecutiveSameTopic, rng);

  const steps: SessionStep[] = ordered.map((item, idx) => ({
    stepId: makeStepId(idx, rng),
    itemId: item.id,
  }));

  const planHash = hashSeed(seed + steps.map((s) => s.itemId).join(','));
  const planId = `plan_${sanitizeSeed(seed)}_${planHash.toString(16).slice(0, 6)}`;

  return {
    planId,
    createdAt: nowIso,
    seed,
    steps,
  };
}

export function serializePlan(plan: SessionPlan): string {
  return JSON.stringify(plan, null, 2);
}

export function deserializePlan(json: string): SessionPlan {
  return JSON.parse(json) as SessionPlan;
}
