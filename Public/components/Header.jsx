import React from 'react';

export default function Header({ lastUpdated, connected }) {
  return (
    <div className="header">
      <div>
        <h1>DGP Financial Dashboard</h1>
        <div className="subtitle">Director General of Police — Financial Overview</div>
      </div>
      <div className="timestamp">
        <div>Last Updated</div>
        <div id="lastUpdated">{lastUpdated || '—'}</div>
        <div
          id="dataSourceBadge"
          style={{
            marginTop: '4px',
            display: 'inline-block',
            padding: '2px 8px',
            borderRadius: '10px',
            fontSize: '10px',
            fontWeight: 700,
            background: connected ? '#dcfce7' : '#fee2e2',
            color: connected ? '#166534' : '#991b1b'
          }}
        >
          {connected ? '⚡ TALLY LIVE' : '⚠ OFFLINE'}
        </div>
      </div>
    </div>
  );
}
