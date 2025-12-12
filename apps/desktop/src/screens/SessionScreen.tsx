import React from 'react';

export const SessionScreen: React.FC = () => {
  return (
    <div className="screen">
      <div className="header-row">
        <div>
          <h1>Session</h1>
          <p>Runner UI will be implemented in Phase D2 (matches CLI rules).</p>
        </div>
        <div className="pill">Step 0 of N</div>
      </div>
      <div className="card">
        <h3>Ready for Phase D2</h3>
        <p>Supports attempt before reveal, idk, y/n/u, confidence 1-5, and error tags — to be wired next phase.</p>
      </div>
    </div>
  );
};
