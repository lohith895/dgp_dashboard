import React from 'react';

export default function TallyBar({ connected, statusText, company, onForceRefresh }) {
  const dotClass = connected ? 'tally-dot online' : 'tally-dot loading';

  return (
    <div className="tally-bar">
      <div className="tally-status">
        <span className={dotClass} id="tallyDot"></span>
        <span id="tallyStatusText">{statusText}</span>
      </div>
      <div>
        {company && String(company).trim().toUpperCase() !== 'CITY POLICE SERVICE STATION' && (
          <span id="tallyCompany" style={{ marginRight: '15px', fontWeight: 600 }}>
            {company}
          </span>
        )}
        <button onClick={onForceRefresh}>↻ Refresh Now</button>
      </div>
    </div>
  );
}
