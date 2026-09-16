import React from 'react';

export default function TallyBar({ connected, statusText, txCount, onForceRefresh }) {
  const dotClass = connected ? 'tally-dot online' : 'tally-dot offline';
  const badgeClass = connected ? 'tally-badge online' : 'tally-badge offline';
  const badgeText = connected ? 'ONLINE' : 'OFFLINE';

  const countText = connected && txCount !== undefined && txCount !== null
    ? `${Number(txCount).toLocaleString('en-IN')} Live Transactions`
    : '';

  return (
    <div className="tally-bar">
      <div className="tally-status">
        <span className={dotClass} id="tallyDot"></span>
        <span className={badgeClass}>{badgeText}</span>
        {connected && countText && (
          <span className="tally-tx-count" style={{ fontWeight: 600, fontSize: '12px', color: '#15803d', marginLeft: '6px' }}>
            • {countText}
          </span>
        )}
        <span id="tallyStatusText" style={{ display: 'none' }}>{statusText}</span>
      </div>
      <div>
        <button onClick={onForceRefresh} className="period-btn">↻ Refresh Now</button>
      </div>
    </div>
  );
}
