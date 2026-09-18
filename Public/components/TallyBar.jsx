import React from 'react';

export default function TallyBar({ connected, statusText, txCount, onForceRefresh }) {
  const isFetching = statusText && (
    statusText.toLowerCase().includes('fetch') ||
    statusText.toLowerCase().includes('load') ||
    statusText.toLowerCase().includes('updat') ||
    statusText.toLowerCase().includes('refresh') ||
    statusText.toLowerCase().includes('connect')
  );

  const isServerDisconnected = !connected && statusText && (
    statusText.toLowerCase().includes('server disconnected') ||
    statusText.toLowerCase().includes('waiting for server')
  );

  const isTallyOffline = !connected && statusText && (
    statusText.toLowerCase().includes('offline') ||
    statusText.toLowerCase().includes('shut down')
  );

  let dotClass = 'tally-dot online';
  let displayText = `${Number(txCount || 0).toLocaleString('en-IN')} Live Transactions`;

  if (isServerDisconnected) {
    dotClass = 'tally-dot offline';
    displayText = 'Server disconnected';
  } else if (isTallyOffline) {
    dotClass = 'tally-dot offline';
    displayText = 'Root Tally is Offline';
  } else if (isFetching || !connected) {
    dotClass = 'tally-dot loading';
    displayText = 'Fetching values from Tally...';
  } else {
    dotClass = 'tally-dot online';
    displayText = `${Number(txCount || 0).toLocaleString('en-IN')} Live Transactions`;
  }

  return (
    <div className="tally-bar">
      <div className="tally-status">
        <span className={dotClass} id="tallyDot"></span>
        <span
          className="tally-tx-count"
          style={{
            fontWeight: 600,
            fontSize: '13px',
            background: 'linear-gradient(180deg, #ffffff 0%, #e2e8f0 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            color: '#ffffff',
            marginLeft: '8px',
            letterSpacing: '0.2px',
            display: 'inline-flex',
            alignItems: 'center'
          }}
        >
          {displayText}
        </span>
        <span id="tallyStatusText" style={{ display: 'none' }}>{statusText}</span>
      </div>
      <div>
        <button onClick={onForceRefresh} className="period-btn">↻ Refresh Now</button>
      </div>
    </div>
  );
}
