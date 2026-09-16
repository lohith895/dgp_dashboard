import React from 'react';

export default function TallyBar({ connected, statusText, onForceRefresh }) {
  const dotClass = connected ? 'tally-dot online' : 'tally-dot offline';
  const badgeClass = connected ? 'tally-badge online' : 'tally-badge offline';
  const badgeText = connected ? 'ONLINE' : 'OFFLINE';

  return (
    <div className="tally-bar">
      <div className="tally-status">
        <span className={dotClass} id="tallyDot"></span>
        <span className={badgeClass}>{badgeText}</span>
        <span id="tallyStatusText" style={{ display: 'none' }}>{statusText}</span>
      </div>
      <div>
        <button onClick={onForceRefresh} className="period-btn">↻ Refresh Now</button>
      </div>
    </div>
  );
}
