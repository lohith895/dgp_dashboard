import React, { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import UnitUserModal from './UnitUserModal';

const PinIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '3px', verticalAlign: '-1px' }}>
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

const LightningIcon = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: '3px', verticalAlign: '-1px' }}>
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </svg>
);

const WarningIcon = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '3px', verticalAlign: '-1px' }}>
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

const BankIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px', verticalAlign: '-2px' }}>
    <path d="M3 21h18M3 10h18M5 10v11M9 10v11M13 10v11M17 10v11M12 3L2 10h20L12 3z" />
  </svg>
);

export default function Header({ lastUpdated, connected, onOpenAssetMaster }) {
  const { user, logout } = useAuth();
  const [unitModalOpen, setUnitModalOpen] = useState(false);

  const isAdmin = user && (user.accountType === 'admin' || user.role === 'admin' || ['super_admin', 'admin'].includes(user.role));

  return (
    <div className="header">
      <div>
        <h1>APP Finance Dashboard</h1>
        <div className="subtitle">Director General of Police — Financial Overview</div>
      </div>
      <div className="header-actions" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        <div className="timestamp">
          <div>Last Updated</div>
          <div id="lastUpdated">{lastUpdated || '—'}</div>
          <div
            id="dataSourceBadge"
            style={{
              marginTop: '4px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '2px 8px',
              borderRadius: '10px',
              fontSize: '10px',
              fontWeight: 700,
              background: connected ? '#dcfce7' : '#fee2e2',
              color: connected ? '#166534' : '#991b1b'
            }}
          >
            {connected ? <><LightningIcon /> TALLY LIVE</> : <><WarningIcon /> OFFLINE</>}
          </div>
        </div>

        <button
          onClick={onOpenAssetMaster}
          style={{
            background: 'linear-gradient(135deg, #059669, #047857)',
            color: '#fff',
            border: 'none',
            padding: '7px 14px',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            boxShadow: '0 2px 6px rgba(5, 150, 105, 0.3)'
          }}
        >
          <BankIcon /> Asset Level Master
        </button>

        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(255, 255, 255, 0.1)', padding: '6px 14px', borderRadius: '8px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'right' }}>
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#ffffff' }}>{user.name || user.email}</span>
              {user.unitName && (
                <span style={{ fontSize: '11px', color: '#a7f3d0', fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                  <PinIcon /> Unit: {user.unitName}
                </span>
              )}
            </div>
            <button
              onClick={logout}
              style={{
                background: '#ef4444',
                color: '#fff',
                border: 'none',
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Sign Out
            </button>
          </div>
        )}
      </div>

      {/* Admin Unit Account Creation Modal */}
      <UnitUserModal isOpen={unitModalOpen} onClose={() => setUnitModalOpen(false)} />
    </div>
  );
}
