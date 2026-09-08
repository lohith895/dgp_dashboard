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

const BankIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', verticalAlign: '-2px' }}>
    <path d="M3 21h18M3 10h18M5 10v11M9 10v11M13 10v11M17 10v11M12 3L2 10h20L12 3z" />
  </svg>
);

const KeyIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', verticalAlign: '-2px' }}>
    <circle cx="7.5" cy="15.5" r="5.5" />
    <path d="M21 2l-9.6 9.6" />
    <path d="M15.5 7.5l3 3" />
  </svg>
);

const FuelIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', verticalAlign: '-2px' }}>
    <line x1="3" y1="22" x2="15" y2="22" />
    <path d="M4 9h10" />
    <path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" />
    <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5.5" />
  </svg>
);

export default function UnitReports({
  onOpenUnitReport,
  onOpenAuditModule,
  onOpenAssetMaster,
  onOpenUnitModal,
  onOpenFuelStations,
  isAdmin
}) {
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
        <button
          className="unit-report-btn"
          onClick={onOpenAssetMaster}
          style={{ background: 'linear-gradient(135deg, #059669, #047857)', boxShadow: '0 2px 8px rgba(5, 150, 105, 0.3)' }}
        >
          <BankIcon /> Asset Level Master
        </button>
        <button
          className="unit-report-btn"
          onClick={() => onOpenUnitReport ? onOpenUnitReport('fuel') : onOpenFuelStations()}
          style={{ background: 'linear-gradient(135deg, #d97706, #b45309)', boxShadow: '0 2px 8px rgba(217, 119, 6, 0.3)' }}
        >
          <FuelIcon /> Fuel Stations
        </button>
        {isAdmin && (
          <button
            className="unit-report-btn"
            onClick={onOpenUnitModal}
            style={{ background: 'linear-gradient(135deg, #4f46e5, #3730a3)', boxShadow: '0 2px 8px rgba(79, 70, 229, 0.3)' }}
          >
            <KeyIcon /> Create Unit Login
          </button>
        )}
      </div>
    </>
  );
}
