import { AttemptRecord, ScheduleState, ScheduleUpdate } from './types';

function addDays(nowIso: string, days: number): string {
  const dt = new Date(nowIso);
  dt.setTime(dt.getTime() + days * 24 * 60 * 60 * 1000);
  return dt.toISOString();
}

export function scheduleNext(args: { attempt: AttemptRecord; prevSchedule: ScheduleState; nowIso: string }): ScheduleUpdate {
  const { attempt, prevSchedule, nowIso } = args;
  const prevStreak = prevSchedule.itemStreak[attempt.itemId] || 0;
  const newStreak = attempt.correct ? prevStreak + 1 : 0;
  let daysOut = 1;

  if (!attempt.correct || attempt.confidence <= 2) {
    daysOut = 0.5;
  } else if (attempt.confidence === 3) {
    daysOut = 3;
  } else if (attempt.confidence >= 4) {
    daysOut = 7;
  }

  // Stretch intervals modestly with streaks when correct
  if (attempt.correct && newStreak > 1) {
    daysOut = daysOut + (newStreak - 1);
  }

  const update: ScheduleUpdate = {
    itemId: attempt.itemId,
    nextDueAt: addDays(nowIso, daysOut),
    newStreak,
  };

  if (attempt.errorTags && attempt.errorTags.includes('confusion_pair')) {
    update.injectContrast = true;
  }

  return update;
}
