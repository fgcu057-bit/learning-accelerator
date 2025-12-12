import fs from 'fs/promises';
import path from 'path';
import { load as yamlLoad } from 'js-yaml';
import {
  ContentIndex,
  ContentItem,
  DoTaskItem,
  RecallItem,
  SessionConfig,
  TeachBackItem,
  Taxonomy,
  ValidationIssue,
  ValidationResult,
} from '../core/types';

type TopicSectionMap = Map<string, string>; // topicId -> sectionId

async function readYaml<T>(filePath: string): Promise<T> {
  const raw = await fs.readFile(filePath, 'utf8');
  const data = yamlLoad(raw);
  return data as T;
}

function buildTopicMap(taxonomy: Taxonomy): TopicSectionMap {
  const map: TopicSectionMap = new Map();
  for (const section of taxonomy.sections) {
    for (const topic of section.topics) {
      map.set(topic.id, section.id);
    }
  }
  return map;
}

function ensureString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function requiredString(field: string, value: unknown, issues: ValidationIssue[], context: { path?: string; itemId?: string }): boolean {
  if (!ensureString(value)) {
    issues.push({ severity: 'error', message: `Missing or invalid required field: ${field}`, ...context });
    return false;
  }
  return true;
}

function validateRecall(item: any, issues: ValidationIssue[], context: { path?: string; itemId?: string }): item is RecallItem {
  const ok = [
    requiredString('format', item.format, issues, context),
    requiredString('prompt', item.prompt, issues, context),
    requiredString('answer_key', item.answer_key, issues, context),
    requiredString('explanation', item.explanation, issues, context),
  ].every(Boolean);
  if (ok && item.format === 'mcq') {
    if (!Array.isArray(item.choices) || item.choices.length === 0 || !item.choices.every((c: any) => ensureString(c))) {
      issues.push({ severity: 'error', message: 'MCQ items must include non-empty string choices', ...context });
      return false;
    }
  }
  return ok;
}

function validateDoTask(item: any, issues: ValidationIssue[], context: { path?: string; itemId?: string }): item is DoTaskItem {
  const ok = [
    requiredString('task_kind', item.task_kind, issues, context),
    requiredString('prompt', item.prompt, issues, context),
  ].every(Boolean);
  return ok;
}

function validateTeachBack(item: any, issues: ValidationIssue[], context: { path?: string; itemId?: string }): item is TeachBackItem {
  return requiredString('prompt', item.prompt, issues, context);
}

export async function loadTaxonomy(filePath: string): Promise<Taxonomy> {
  const taxonomy = await readYaml<Taxonomy>(filePath);
  if (!taxonomy || typeof taxonomy !== 'object') {
    throw new Error(`Invalid taxonomy at ${filePath}`);
  }
  if (!ensureString((taxonomy as any).accreditation)) {
    throw new Error(`Taxonomy missing accreditation at ${filePath}`);
  }
  if (!Array.isArray((taxonomy as any).sections)) {
    throw new Error(`Taxonomy sections missing or invalid at ${filePath}`);
  }
  // Lightweight shape validation
  for (const section of taxonomy.sections) {
    if (!ensureString((section as any).id) || !ensureString((section as any).name) || !Array.isArray((section as any).topics)) {
      throw new Error(`Taxonomy section invalid in ${filePath}`);
    }
    for (const topic of section.topics) {
      if (!ensureString((topic as any).id) || !ensureString((topic as any).name)) {
        throw new Error(`Taxonomy topic invalid in ${filePath}`);
      }
    }
  }
  return taxonomy;
}

export async function loadContentPack(paths: string[], taxonomy: Taxonomy): Promise<{ index: ContentIndex; issues: ValidationIssue[] }> {
  const issues: ValidationIssue[] = [];
  const byId: Record<string, ContentItem> = {};
  const byTopic: Record<string, string[]> = {};
  const bySection: Record<string, string[]> = {};
  const topicMap = buildTopicMap(taxonomy);
  const seenIds = new Set<string>();

  for (const filePath of paths) {
    const context = { path: filePath };
    let parsed: any;
    try {
      parsed = await readYaml<any>(filePath);
    } catch (err: any) {
      issues.push({ severity: 'error', message: `Failed to read YAML: ${err.message}`, path: filePath });
      continue;
    }
    if (!parsed || typeof parsed !== 'object') {
      issues.push({ severity: 'error', message: 'Content item is not an object', path: filePath });
      continue;
    }
    const itemId = parsed.id as string | undefined;
    const itemContext = { ...context, itemId };
    if (!requiredString('id', parsed.id, issues, itemContext)) {
      continue;
    }
    if (seenIds.has(parsed.id)) {
      issues.push({ severity: 'error', message: `Duplicate item id: ${parsed.id}`, ...itemContext });
      continue;
    }
    seenIds.add(parsed.id);

    const typeOk = requiredString('type', parsed.type, issues, itemContext);
    const sectionOk = requiredString('section', parsed.section, issues, itemContext);
    const topicOk = requiredString('topic', parsed.topic, issues, itemContext);

    if (!(typeOk && sectionOk && topicOk)) {
      continue;
    }

    const topicSection = topicMap.get(parsed.topic);
    if (!topicSection) {
      issues.push({ severity: 'error', message: `Unknown topic id: ${parsed.topic}`, ...itemContext });
    } else if (topicSection !== parsed.section) {
      issues.push({ severity: 'error', message: `Topic ${parsed.topic} does not belong to section ${parsed.section}`, ...itemContext });
    }

    let itemValid = true;
    if (parsed.type === 'recall') {
      itemValid = validateRecall(parsed, issues, itemContext);
    } else if (parsed.type === 'do_task') {
      itemValid = validateDoTask(parsed, issues, itemContext);
    } else if (parsed.type === 'teach_back') {
      itemValid = validateTeachBack(parsed, issues, itemContext);
    } else {
      issues.push({ severity: 'error', message: `Unknown item type: ${parsed.type}`, ...itemContext });
      itemValid = false;
    }

    if (!itemValid || issues.some((i) => i.severity === 'error' && i.itemId === parsed.id)) {
      continue;
    }

    const item = parsed as ContentItem;
    byId[item.id] = item;
    if (!byTopic[item.topic]) byTopic[item.topic] = [];
    if (!bySection[item.section]) bySection[item.section] = [];
    byTopic[item.topic].push(item.id);
    bySection[item.section].push(item.id);
  }

  const index: ContentIndex = { byId, byTopic, bySection };
  return { index, issues };
}

export function validate(index: ContentIndex, taxonomy: Taxonomy): ValidationResult {
  const issues: ValidationIssue[] = [];
  const topicMap = buildTopicMap(taxonomy);
  const sectionSet = new Set(taxonomy.sections.map((s) => s.id));

  for (const [itemId, item] of Object.entries(index.byId)) {
    if (!topicMap.has(item.topic)) {
      issues.push({ severity: 'error', message: `Item references unknown topic: ${item.topic}`, itemId });
    } else {
      const expectedSection = topicMap.get(item.topic);
      if (expectedSection && expectedSection !== item.section) {
        issues.push({ severity: 'error', message: `Item topic ${item.topic} not in section ${item.section}`, itemId });
      }
    }
    if (!sectionSet.has(item.section)) {
      issues.push({ severity: 'error', message: `Item references unknown section: ${item.section}`, itemId });
    }
    if (item.type === 'recall') {
      const recall = item as any;
      if (recall.format === 'mcq') {
        if (!Array.isArray(recall.choices) || recall.choices.length === 0) {
          issues.push({ severity: 'error', message: 'MCQ recall item missing choices', itemId });
        }
      }
      if (!recall.prompt || !recall.answer_key || !recall.explanation) {
        issues.push({ severity: 'error', message: 'Recall item missing prompt/answer/explanation', itemId });
      }
    }
    if (item.type === 'do_task') {
      const dt = item as any;
      if (!dt.task_kind || !dt.prompt) {
        issues.push({ severity: 'error', message: 'Do task missing task_kind or prompt', itemId });
      }
    }
    if (item.type === 'teach_back') {
      const tb = item as any;
      if (!tb.prompt) {
        issues.push({ severity: 'error', message: 'Teach-back missing prompt', itemId });
      }
    }
  }

  return { ok: issues.filter((i) => i.severity === 'error').length === 0, issues };
}

export function defaultSessionConfig(): SessionConfig {
  return {
    itemsPerSession: 10,
    recallCount: 8,
    doTaskCount: 1,
    teachBackCount: 1,
    maxConsecutiveSameTopic: 2,
    duePriority: 0.6,
  };
}
