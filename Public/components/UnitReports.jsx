import React from 'react';

export default function UnitReports({ onOpenUnitReport, onOpenAuditModule }) {
  return (
    <>
      <div className="section-title">Unit Wise Reports &amp; Audit</div>
      <div className="unit-report-section">
        <button
          className="unit-report-btn"
          onClick={() => onOpenUnitReport('profit')}
        >
          📊 Unit Wise Profit Report
        </button>
        <button
          className="unit-report-btn"
          onClick={() => onOpenUnitReport('networth')}
        >
          📊 Unit Wise Net Worth Report
        </button>
        <button
          className="unit-report-btn"
          onClick={() => onOpenUnitReport('working')}
        >
          📊 Unit Wise Working Capital Report
        </button>
        <button className="audit-btn" onClick={onOpenAuditModule}>
          🔍 Audit
        </button>
      </div>
    </>
  );
}
