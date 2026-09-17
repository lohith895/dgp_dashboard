import React, { useState, useEffect } from 'react';
import { useAuth } from '../auth/AuthContext';

export default function UnitUserModal({ isOpen, onClose }) {
  const { token } = useAuth();

  const [availableUnits, setAvailableUnits] = useState([]);
  const [unitUsers, setUnitUsers] = useState([]);

  // Form State
  const [editingUserId, setEditingUserId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [activeMenuId, setActiveMenuId] = useState(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedUnit, setSelectedUnit] = useState('');
  const [customUnit, setCustomUnit] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      loadData();
    } else {
      resetForm();
    }
  }, [isOpen]);

  function resetForm() {
    setEditingUserId(null);
    setConfirmDeleteId(null);
    setActiveMenuId(null);
    setName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setCustomUnit('');
    setError('');
    setSuccessMsg('');
  }

  async function loadData() {
    try {
      const headers = { Authorization: `Bearer ${token}` };

      // Load available units from Tally/DB
      const unitsRes = await fetch('/api/admin/available-units', { headers });
      const unitsData = await unitsRes.json();
      if (unitsData.success) {
        const filteredUnits = (unitsData.units || []).filter(
          (u) => u && String(u).trim().toUpperCase() !== 'CITY POLICE SERVICE STATION'
        );
        setAvailableUnits(filteredUnits);
        if (filteredUnits.length > 0 && !selectedUnit) {
          setSelectedUnit(filteredUnits[0]);
        }
      }

      // Load existing unit users
      const usersRes = await fetch('/api/admin/unit-users', { headers });
      const usersData = await usersRes.json();
      if (usersData.success) {
        setUnitUsers(usersData.users || []);
      }
    } catch (err) {
      console.error('Failed to load unit modal data:', err);
    }
  }

  function startEditUser(u) {
    setError('');
    setSuccessMsg('');
    setConfirmDeleteId(null);
    setEditingUserId(u._id);
    setName(u.name || '');
    setEmail(u.email || '');
    setPhone(u.phone || '');
    setPassword(''); // leave blank unless updating
    setSelectedUnit(u.unitName || (availableUnits[0] || ''));
  }

  async function executeDeleteUser(userToDelete) {
    setError('');
    setSuccessMsg('');
    setConfirmDeleteId(null);

    try {
      setLoading(true);
      const res = await fetch(`/api/admin/unit-users/${userToDelete._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to delete unit user');
      }

      setSuccessMsg(`✓ Unit credentials for "${userToDelete.name}" (${userToDelete.email}) deleted successfully.`);
      if (editingUserId === userToDelete._id) {
        resetForm();
      }
      loadData();
    } catch (err) {
      setError(err.message || 'Error deleting unit user');
    } finally {
      setLoading(false);
    }
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const targetUnit = selectedUnit;

    if (!name.trim() || !email.trim() || !targetUnit) {
      setError('Please fill in Full Name, Email, and Unit Name.');
      return;
    }

    if (!editingUserId && !password) {
      setError('Password is required when creating new credentials.');
      return;
    }

    if (password && password.length < 8) {
      setError('Password must be minimum 8 characters long.');
      return;
    }

    try {
      setLoading(true);

      const isEdit = !!editingUserId;
      const url = isEdit ? `/api/admin/unit-users/${editingUserId}` : '/api/admin/create-unit-user';
      const method = isEdit ? 'PUT' : 'POST';

      const payload = {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        unitName: targetUnit
      };
      if (password) {
        payload.password = password;
      }

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to save unit user');
      }

      setSuccessMsg(isEdit ? `✓ Unit credentials updated successfully for "${targetUnit}"!` : `✓ Unit credentials created for "${targetUnit}" (${email.trim()})!`);
      resetForm();
      loadData();

    } catch (err) {
      setError(err.message || 'Error saving unit user');
    } finally {
      setLoading(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
        padding: '20px'
      }}
    >
      <div
        className="modal-card"
        style={{
          background: '#ffffff',
          borderRadius: '14px',
          maxWidth: '580px',
          width: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
          padding: '28px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: '#111827' }}>
              {editingUserId ? '✏️ Edit Unit Credentials' : '🔑 Create Unit Credentials'}
            </h2>
            <p style={{ margin: '4px 0 0 0', color: '#6b7280', fontSize: '13px' }}>
              Assign login credentials for individual units (e.g. NTR District). Unit users get isolated access to their unit data only.
            </p>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: '24px', cursor: 'pointer', color: '#6b7280' }}
          >
            ✕
          </button>
        </div>

        {successMsg && (
          <div
            style={{
              padding: '12px',
              borderRadius: '8px',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: '14px',
              marginBottom: '16px',
              fontWeight: 600
            }}
          >
            {successMsg}
          </div>
        )}

        {error && (
          <div
            style={{
              padding: '12px',
              borderRadius: '8px',
              background: '#fff1f0',
              border: '1px solid #fca5a5',
              color: '#b42318',
              fontSize: '14px',
              marginBottom: '16px',
              fontWeight: 500
            }}
          >
            ⚠ {error}
          </div>
        )}

        <form onSubmit={handleFormSubmit} style={{ marginBottom: '28px' }}>
          <div className="form-row-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '14px' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '13px', color: '#374151' }}>
                Full Name *
              </label>
              <input
                type="text"
                placeholder="e.g. NTR District Officer"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  border: '1px solid #d0d5dd',
                  borderRadius: '8px',
                  fontSize: '14px'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '13px', color: '#374151' }}>
                Assigned Unit / District *
              </label>
              <select
                value={selectedUnit}
                onChange={(e) => setSelectedUnit(e.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  border: '1px solid #d0d5dd',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: '#ffffff'
                }}
              >
                {availableUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '14px' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '13px', color: '#374151' }}>
                Email Address (Login ID) *
              </label>
              <input
                type="email"
                placeholder="ntr@dgp.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  border: '1px solid #d0d5dd',
                  borderRadius: '8px',
                  fontSize: '14px'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '13px', color: '#374151' }}>
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="Mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  border: '1px solid #d0d5dd',
                  borderRadius: '8px',
                  fontSize: '14px'
                }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '18px' }}>
            <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '13px', color: '#374151' }}>
              Password * <span style={{ color: '#6b7280', fontWeight: 400 }}>{editingUserId ? '(leave blank to keep current password)' : '(minimum 8 characters)'}</span>
            </label>
            <div style={{ position: 'relative', width: '100%' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder={editingUserId ? 'Enter new password (optional)' : 'Assign password (min 8 chars)'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 40px 10px 12px',
                  border: '1px solid #d0d5dd',
                  borderRadius: '8px',
                  fontSize: '14px'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  padding: '4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#6b7280'
                }}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            {editingUserId && (
              <button
                type="button"
                onClick={resetForm}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid #d0d5dd',
                  background: '#ffffff',
                  color: '#374151',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                Cancel Edit
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              style={{
                flex: 2,
                padding: '12px',
                borderRadius: '8px',
                background: editingUserId ? '#2563eb' : '#111827',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '14px',
                border: 'none',
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.7 : 1
              }}
            >
              {loading ? (editingUserId ? 'Updating Credentials...' : 'Creating Credentials...') : (editingUserId ? '💾 Update Unit Credentials' : '➕ Create Unit Credentials')}
            </button>
          </div>
        </form>

        {/* List of Created Unit Logins with Edit and Delete Buttons */}
        <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: '20px' }}>
          <h4 style={{ margin: '0 0 12px 0', fontSize: '15px', fontWeight: 700, color: '#374151' }}>
            📋 Created Unit Credentials ({unitUsers.length})
          </h4>

          {unitUsers.length === 0 ? (
            <p style={{ color: '#9ca3af', fontSize: '13px', margin: 0 }}>No unit login accounts created yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '240px', overflowY: 'auto' }}>
              {unitUsers.map((u) => (
                <div
                  key={u._id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    background: editingUserId === u._id ? '#eff6ff' : '#f9fafb',
                    border: editingUserId === u._id ? '1px solid #93c5fd' : '1px solid #eaecf0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div style={{ flex: 1, paddingRight: '12px' }}>
                    <div style={{ fontWeight: 600, fontSize: '14px', color: '#111827' }}>
                      {u.name} <span style={{ fontSize: '12px', color: '#2563eb', fontWeight: 500 }}>({u.email})</span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>
                      Unit: <strong style={{ color: '#059669' }}>{u.unitName || 'All Units'}</strong>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', position: 'relative' }}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        background: '#dcfce7',
                        color: '#166534'
                      }}
                    >
                      Active
                    </span>

                    {confirmDeleteId === u._id ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <button
                          type="button"
                          onClick={() => executeDeleteUser(u)}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: 'none',
                            background: '#dc2626',
                            color: '#ffffff',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: '1px solid #d0d5dd',
                            background: '#ffffff',
                            color: '#4b5563',
                            fontSize: '11px',
                            cursor: 'pointer'
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div style={{ position: 'relative' }}>
                        <button
                          type="button"
                          onClick={() => setActiveMenuId(activeMenuId === u._id ? null : u._id)}
                          title="More options"
                          style={{
                            background: '#f9fafb',
                            border: '1px solid #d1d5db',
                            borderRadius: '6px',
                            padding: '3px 8px',
                            fontSize: '16px',
                            fontWeight: 'bold',
                            color: '#374151',
                            cursor: 'pointer',
                            lineHeight: '1',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                        >
                          &#8942;
                        </button>

                        {activeMenuId === u._id && (
                          <div
                            style={{
                              position: 'absolute',
                              right: 0,
                              top: '100%',
                              marginTop: '4px',
                              background: '#ffffff',
                              border: '1px solid #e5e7eb',
                              borderRadius: '8px',
                              boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
                              zIndex: 50,
                              minWidth: '120px',
                              overflow: 'hidden'
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMenuId(null);
                                startEditUser(u);
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '8px 12px',
                                border: 'none',
                                background: 'transparent',
                                fontSize: '13px',
                                fontWeight: 600,
                                color: '#2563eb',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px'
                              }}
                              onMouseEnter={(e) => (e.target.style.background = '#eff6ff')}
                              onMouseLeave={(e) => (e.target.style.background = 'transparent')}
                            >
                              ✏️ Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMenuId(null);
                                setConfirmDeleteId(u._id);
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '8px 12px',
                                border: 'none',
                                borderTop: '1px solid #f3f4f6',
                                background: 'transparent',
                                fontSize: '13px',
                                fontWeight: 600,
                                color: '#dc2626',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px'
                              }}
                              onMouseEnter={(e) => (e.target.style.background = '#fef2f2')}
                              onMouseLeave={(e) => (e.target.style.background = 'transparent')}
                            >
                              🗑️ Delete
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
