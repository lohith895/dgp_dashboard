import React from 'react';

const ChartIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', verticalAlign: '-2px' }}>
    <line x1="18" y1="20" x2="18" y2="10" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="6" y1="20" x2="6" y2="14" />
  </svg>
);

const AuditIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', verticalAlign: '-2px' }}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

export default function UnitReports({ onOpenUnitReport, onOpenAuditModule }) {
  return (
    <>
      <div className="section-title">Unit Wise Reports &amp; Audit</div>
      <div className="unit-report-section">
        <button
          className="unit-report-btn"
          onClick={() => onOpenUnitReport('profit')}
        >
          <ChartIcon /> Unit Wise Profit Report
        </button>
        <button
          className="unit-report-btn"
          onClick={() => onOpenUnitReport('networth')}
        >
          <ChartIcon /> Unit Wise Net Worth Report
        </button>
        <button
          className="unit-report-btn"
          onClick={() => onOpenUnitReport('working')}
        >
          <ChartIcon /> Unit Wise Working Capital Report
        </button>
        <button className="audit-btn" onClick={onOpenAuditModule}>
          <AuditIcon /> Audit
        </button>
      </div>
    </>
  );
}
