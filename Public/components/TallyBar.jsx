import React from 'react';

export default function TallyBar({ connected, statusText, onForceRefresh }) {
  const dotClass = connected ? 'tally-dot online' : 'tally-dot loading';

  return (
    <div className="tally-bar">
      <div className="tally-status">
        <span className={dotClass} id="tallyDot"></span>
        <span id="tallyStatusText">{statusText}</span>
      </div>
      <div>
        <button onClick={onForceRefresh}>↻ Refresh Now</button>
      </div>
    </div>
  );
}
