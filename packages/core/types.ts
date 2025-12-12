export type SectionId = string;
export type TopicId = string;
export type ItemId = string;

export type ItemType = 'recall' | 'do_task' | 'teach_back';
export type RecallFormat = 'mcq' | 'short_answer';

export type Difficulty = 1 | 2 | 3 | 4 | 5;
export type Confidence = 1 | 2 | 3 | 4 | 5;

export type ErrorTag =
  | 'concept_gap'
  | 'misapplied_rule'
  | 'confusion_pair'
  | 'calculation'
  | 'reading'
  | 'careless'
  | 'time_pressure';

export interface Taxonomy {
  accreditation: string;
  sections: Array<{ id: SectionId; name: string; topics: Array<{ id: TopicId; name: string }> }>;
}

export interface ContentItemBase {
  id: ItemId;
  type: ItemType;
  section: SectionId;
  topic: TopicId;
  difficulty?: Difficulty;
  sources?: string[];
  tags?: string[];
}

export interface RecallItem extends ContentItemBase {
  type: 'recall';
  format: RecallFormat;
  prompt: string;
  choices?: string[];
  answer_key: string;
  explanation: string;
  confusion_pairs?: string[];
}

export interface DoTaskItem extends ContentItemBase {
  type: 'do_task';
  task_kind: 'fix_the_mistake' | 'build_from_scratch' | 'mini_case';
  prompt: string;
  expected_elements?: string[];
  rubric?: Array<{ id: string; scale: string }>;
}

export interface TeachBackItem extends ContentItemBase {
  type: 'teach_back';
  prompt: string;
}

export type ContentItem = RecallItem | DoTaskItem | TeachBackItem;

export interface ContentIndex {
  byId: Record<ItemId, ContentItem>;
  byTopic: Record<TopicId, ItemId[]>;
  bySection: Record<SectionId, ItemId[]>;
}

export interface AttemptRecord {
  itemId: ItemId;
  occurredAt: string;
  correct: boolean;
  confidence: Confidence;
  response?: string;
  selectedChoiceIndex?: number;
  errorTags?: ErrorTag[];
  secondsToAnswer?: number;
}

export interface ScheduleState {
  itemDueAt: Record<ItemId, string>;
  itemStreak: Record<ItemId, number>;
}

export interface MasteryState {
  topicMastery: Record<TopicId, number>;
}

export interface UserState {
  schedule: ScheduleState;
  mastery: MasteryState;
  contrastQueue?: ItemId[];
}

export interface SessionConfig {
  sectionFocus?: SectionId[];
  itemsPerSession: number;
  recallCount: number;
  doTaskCount: number;
  teachBackCount: number;
  maxConsecutiveSameTopic: number;
  duePriority: number;
  seed?: string;
}

export interface SessionStep {
  stepId: string;
  itemId: ItemId;
}

export interface SessionPlan {
  planId: string;
  createdAt: string;
  seed: string;
  steps: SessionStep[];
}

export interface SessionSummary {
  planId: string;
  startedAt: string;
  finishedAt: string;
  totalAttempts: number;
  correctCount: number;
  topErrorTags: Array<{ tag: ErrorTag; count: number }>;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  message: string;
  path?: string;
  itemId?: string;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

export interface ScheduleUpdate {
  itemId: ItemId;
  nextDueAt: string;
  newStreak: number;
  injectContrast?: boolean;
}

export interface StateStore {
  load(): Promise<UserState>;
  save(userState: UserState): Promise<void>;
  appendAttempt(attempt: AttemptRecord): Promise<void>;
}

export interface InsightReport {
  fromIso: string;
  toIso: string;
  topErrorTags: Array<{ tag: ErrorTag; count: number }>;
  topWeakTopics: Array<{ topic: TopicId; score: number }>;
  confusionPairs: Array<{ pair: string; count: number }>;
}
