import React from 'react';

export const SettingsScreen: React.FC = () => {
  return (
    <div className="screen">
      <h1>Settings</h1>
      <div className="card">
        <div className="form-row">
          <label>Section focus</label>
          <div className="chips">
            <span className="chip">FAR</span>
            <span className="chip">AUD</span>
            <span className="chip">REG</span>
            <span className="chip">TCP</span>
          </div>
        </div>
        <div className="form-row">
          <label>Session length preset</label>
          <div className="chips">
            <span className="chip">10</span>
            <span className="chip">20</span>
            <span className="chip">30</span>
          </div>
        </div>
        <div className="form-row">
          <label>Data locations</label>
          <div className="muted">data/</div>
          <div className="muted">logs/</div>
        </div>
      </div>
    </div>
  );
};
