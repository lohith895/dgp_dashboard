import React, { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import UnitUserModal from './UnitUserModal';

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

        {user && user.unitName && (
          <div style={{ background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0', padding: '6px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700 }}>
            📍 Unit: {user.unitName}
          </div>
        )}

        <button
          id="assetMasterBtn"
          onClick={onOpenAssetMaster}
          style={{
            background: '#059669',
            color: '#ffffff',
            border: 'none',
            padding: '8px 14px',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            boxShadow: '0 2px 4px rgba(5,150,105,0.2)'
          }}
        >
          🏛️ Asset Level Master
        </button>

        {isAdmin && (
          <button
            onClick={() => setUnitModalOpen(true)}
            style={{
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 4px rgba(37,99,235,0.2)'
            }}
          >
            🔑 Create Unit Login
          </button>
        )}

        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'rgba(255, 255, 255, 0.1)', padding: '6px 12px', borderRadius: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>{user.name || user.email}</span>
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
