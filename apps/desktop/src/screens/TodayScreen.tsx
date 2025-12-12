import React, { useEffect, useState } from 'react';
import { loadAttempts, loadContentIndex, loadTaxonomyData, loadUserState } from '../lib/data';
import { AttemptRecord, ContentIndex, Taxonomy, UserState } from '../../../packages/core/types';
import { Link } from 'react-router-dom';

interface TodayData {
  taxonomy: Taxonomy;
  index: ContentIndex;
  state: UserState;
  attempts: AttemptRecord[];
}

function computeDueCounts(state: UserState, index: ContentIndex) {
  const now = Date.now();
  const dueToday = Object.entries(state.schedule.itemDueAt || {}).filter(([_, date]) => new Date(date).getTime() <= now).map(([id]) => id);
  const bySection: Record<string, number> = {};
  for (const id of dueToday) {
    const item = index.byId[id];
    if (!item) continue;
    bySection[item.section] = (bySection[item.section] || 0) + 1;
  }
  return { total: dueToday.length, bySection };
}

function topWeakTopics(attempts: AttemptRecord[], index: ContentIndex, limit = 3) {
  const incorrectCounts: Record<string, number> = {};
  for (const a of attempts) {
    if (!a.correct) {
      const item = index.byId[a.itemId];
      if (!item) continue;
      incorrectCounts[item.topic] = (incorrectCounts[item.topic] || 0) + 1;
    }
  }
  return Object.entries(incorrectCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([topic, count]) => ({ topic, count }));
}

function topErrorTags(attempts: AttemptRecord[], limit = 3) {
  const counts: Record<string, number> = {};
  for (const a of attempts) {
    (a.errorTags || []).forEach((t) => {
      counts[t] = (counts[t] || 0) + 1;
    });
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag, count]) => ({ tag, count }));
}

function topConfusionPairs(attempts: AttemptRecord[], limit = 3) {
  const counts: Record<string, number> = {};
  for (const a of attempts) {
    if (a.errorTags?.includes('confusion_pair')) {
      counts[a.itemId] = (counts[a.itemId] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([itemId, count]) => ({ itemId, count }));
}

export const TodayScreen: React.FC = () => {
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const taxonomy = await loadTaxonomyData();
        const index = await loadContentIndex(taxonomy);
        const state = await loadUserState();
        const attempts = await loadAttempts();
        setData({ taxonomy, index, state, attempts });
      } catch (err: any) {
        setError(err.message || 'Failed to load data');
      }
    }
    load();
  }, []);

  if (error) {
    return (
      <div className="screen">
        <h1>Today</h1>
        <div className="card error">{error}</div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="screen">
        <h1>Today</h1>
        <div className="card">Loading…</div>
      </div>
    );
  }

  const due = computeDueCounts(data.state, data.index);
  const weakTopics = topWeakTopics(data.attempts, data.index);
  const errorTags = topErrorTags(data.attempts);
  const confusionPairs = topConfusionPairs(data.attempts);

  return (
    <div className="screen">
      <div className="header-row">
        <div>
          <h1>Today</h1>
          <p>What to do now, based on shared CLI state.</p>
        </div>
        <Link to="/session" className="button primary">
          Start Today’s Session
        </Link>
      </div>

      <div className="grid two">
        <div className="card">
          <h3>Due today</h3>
          <div className="metric">{due.total}</div>
          <div className="chip-row">
            {Object.entries(due.bySection).map(([section, count]) => (
              <span key={section} className="chip">
                {section}: {count}
              </span>
            ))}
            {Object.keys(due.bySection).length === 0 && <span className="muted">No items due</span>}
          </div>
        </div>
        <div className="card">
          <h3>Biggest risks</h3>
          <div className="mini-grid">
            <div>
              <div className="muted">Weak topics</div>
              {weakTopics.length === 0 && <div className="muted">None yet</div>}
              {weakTopics.map((w) => (
                <div key={w.topic} className="pill-row">
                  <span className="pill warn">{w.topic}</span>
                  <span className="muted">{w.count} misses</span>
                </div>
              ))}
            </div>
            <div>
              <div className="muted">Error tags</div>
              {errorTags.length === 0 && <div className="muted">None yet</div>}
              {errorTags.map((e) => (
                <div key={e.tag} className="pill-row">
                  <span className="pill warn">{e.tag}</span>
                  <span className="muted">{e.count}</span>
                </div>
              ))}
            </div>
            <div>
              <div className="muted">Confusion pairs</div>
              {confusionPairs.length === 0 && <div className="muted">None yet</div>}
              {confusionPairs.map((c) => (
                <div key={c.itemId} className="pill-row">
                  <span className="pill">{c.itemId}</span>
                  <span className="muted">{c.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
