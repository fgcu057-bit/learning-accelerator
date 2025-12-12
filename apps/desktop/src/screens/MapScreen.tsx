import React, { useEffect, useState } from 'react';
import { loadAttempts, loadContentIndex, loadTaxonomyData, loadUserState } from '../lib/data';
import { AttemptRecord, ContentIndex, Taxonomy, UserState } from '../../../packages/core/types';

interface TopicInfo {
  id: string;
  name: string;
  mastery: number;
  dueCount: number;
  lastStudied?: string;
}

export const MapScreen: React.FC = () => {
  const [taxonomy, setTaxonomy] = useState<Taxonomy | null>(null);
  const [index, setIndex] = useState<ContentIndex | null>(null);
  const [state, setState] = useState<UserState | null>(null);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [selected, setSelected] = useState<TopicInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const t = await loadTaxonomyData();
        const idx = await loadContentIndex(t);
        const st = await loadUserState();
        const at = await loadAttempts();
        setTaxonomy(t);
        setIndex(idx);
        setState(st);
        setAttempts(at);
      } catch (err: any) {
        setError(err.message || 'Failed to load map');
      }
    }
    load();
  }, []);

  if (error) {
    return (
      <div className="screen">
        <h1>Map</h1>
        <div className="card error">{error}</div>
      </div>
    );
  }

  if (!taxonomy || !index || !state) {
    return (
      <div className="screen">
        <h1>Map</h1>
        <div className="card">Loading…</div>
      </div>
    );
  }

  const now = Date.now();
  const lastStudiedByTopic: Record<string, string> = {};
  for (const a of attempts) {
    const item = index.byId[a.itemId];
    if (!item) continue;
    const ts = new Date(a.occurredAt).toISOString();
    if (!lastStudiedByTopic[item.topic] || new Date(ts).getTime() > new Date(lastStudiedByTopic[item.topic]).getTime()) {
      lastStudiedByTopic[item.topic] = ts;
    }
  }

  const dueByTopic: Record<string, number> = {};
  for (const [itemId, due] of Object.entries(state.schedule.itemDueAt || {})) {
    if (new Date(due).getTime() <= now) {
      const item = index.byId[itemId];
      if (!item) continue;
      dueByTopic[item.topic] = (dueByTopic[item.topic] || 0) + 1;
    }
  }

  const mastery = state.mastery.topicMastery || {};

  const renderTopic = (topicId: string, name: string) => {
    const info: TopicInfo = {
      id: topicId,
      name,
      mastery: mastery[topicId] ?? 0,
      dueCount: dueByTopic[topicId] || 0,
      lastStudied: lastStudiedByTopic[topicId],
    };
    return (
      <div key={topicId} className="topic-row" onClick={() => setSelected(info)}>
        <div>
          <div className="topic-name">{name}</div>
          <div className="muted">{topicId}</div>
        </div>
        <div className="topic-metrics">
          <span className="pill">Mastery {info.mastery.toFixed(2)}</span>
          <span className="pill warn">Due {info.dueCount}</span>
          <span className="muted">{info.lastStudied ? `Last ${new Date(info.lastStudied).toLocaleDateString()}` : 'Not started'}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="screen map-screen">
      <h1>Map</h1>
      <div className="grid two">
        <div className="card scroll">
          {taxonomy.sections.map((section) => (
            <div key={section.id} className="section-block">
              <div className="section-header">{section.name}</div>
              {section.topics.map((t) => renderTopic(t.id, t.name))}
            </div>
          ))}
        </div>
        <div className="card">
          {selected ? (
            <div>
              <h3>{selected.name}</h3>
              <div className="pill-row">
                <span className="pill">Mastery {selected.mastery.toFixed(2)}</span>
                <span className="pill warn">Due {selected.dueCount}</span>
              </div>
              <div className="muted">{selected.lastStudied ? `Last studied ${new Date(selected.lastStudied).toLocaleString()}` : 'Not started'}</div>
              <div className="spacer" />
              <p className="muted">Recent errors:</p>
              {attempts
                .filter((a) => index.byId[a.itemId]?.topic === selected.id && !a.correct)
                .slice(-5)
                .map((a, idx) => (
                  <div key={idx} className="pill-row">
                    <span className="pill">{index.byId[a.itemId]?.id}</span>
                    <span className="muted">{a.errorTags?.join(', ') || 'n/a'}</span>
                  </div>
                ))}
              {attempts.filter((a) => index.byId[a.itemId]?.topic === selected.id && !a.correct).length === 0 && <div className="muted">No recent errors</div>}
            </div>
          ) : (
            <div className="muted">Select a topic to view details.</div>
          )}
        </div>
      </div>
    </div>
  );
};
