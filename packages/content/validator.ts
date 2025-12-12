import { ContentIndex, Taxonomy, ValidationIssue, ValidationResult } from '../core/types';

function buildTopicMap(taxonomy: Taxonomy): Map<string, string> {
  const map = new Map<string, string>();
  for (const section of taxonomy.sections) {
    for (const topic of section.topics) {
      map.set(topic.id, section.id);
    }
  }
  return map;
}

export function validateIndexPure(index: ContentIndex, taxonomy: Taxonomy): ValidationResult {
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
