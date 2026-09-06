import React, { useState, useEffect } from 'react';
import { fmtINR } from '../utils/formatters';
import { useAuth } from '../auth/AuthContext';

export default function AssetMasterModal({
  show,
  onClose,
  units = [],
  rawData = []
}) {
  const { token, user } = useAuth();
  const isAdmin = user?.accountType === 'admin';
  const defaultUnit = user?.unitName || (units.length > 0 ? units[0] : '');

  const [selectedUnit, setSelectedUnit] = useState(defaultUnit);
  const [activeTab, setActiveTab] = useState('identification'); // 'identification' | 'legal' | 'land' | 'borders'
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  // Form State
  const [formData, setFormData] = useState({
    unitName: defaultUnit,
    assetLocation: '',
    pan: '',
    gstin: '',
    tan: '',
    regNo: '',
    regCertificate: '',
    moa: '',
    aoa: '',
    bylaws: '',
    contractAgreements: '',
    landDocuments: '',
    leaseAgreement: '',
    surveyNo: '',
    measure: '',
    heldBy: '',
    north: '',
    south: '',
    east: '',
    west: ''
  });

  // Sync selectedUnit when props or user state updates
  useEffect(() => {
    if (user?.unitName) {
      setSelectedUnit(user.unitName);
    } else if (units.length > 0 && !selectedUnit) {
      setSelectedUnit(units[0]);
    }
  }, [user, units]);

  // Load asset master data from backend whenever selectedUnit changes
  useEffect(() => {
    if (!show || !selectedUnit) return;

    async function loadAssetMaster() {
      try {
        setLoading(true);
        setMsg({ type: '', text: '' });
        const res = await fetch(`/api/assets/unit/${encodeURIComponent(selectedUnit)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success && data.asset) {
          const a = data.asset;
          setFormData({
            unitName: a.unitName || selectedUnit,
            assetLocation: a.assetLocation || '',
            pan: a.pan || '',
            gstin: a.gstin || '',
            tan: a.tan || '',
            regNo: a.regNo || '',
            regCertificate: a.regCertificate || '',
            moa: a.moa || '',
            aoa: a.aoa || '',
            bylaws: a.bylaws || '',
            contractAgreements: a.contractAgreements || '',
            landDocuments: a.landDocuments || '',
            leaseAgreement: a.leaseAgreement || '',
            surveyNo: a.landDetails?.surveyNo || '',
            measure: a.landDetails?.measure || '',
            heldBy: a.landDetails?.heldBy || '',
            north: a.landDetails?.borders?.north || '',
            south: a.landDetails?.borders?.south || '',
            east: a.landDetails?.borders?.east || '',
            west: a.landDetails?.borders?.west || ''
          });
        } else {
          // Reset form to blank for new unit entry
          setFormData({
            unitName: selectedUnit,
            assetLocation: '',
            pan: '',
            gstin: '',
            tan: '',
            regNo: '',
            regCertificate: '',
            moa: '',
            aoa: '',
            bylaws: '',
            contractAgreements: '',
            landDocuments: '',
            leaseAgreement: '',
            surveyNo: '',
            measure: '',
            heldBy: '',
            north: '',
            south: '',
            east: '',
            west: ''
          });
        }
      } catch (err) {
        console.error('Failed to fetch asset master:', err);
      } finally {
        setLoading(false);
      }
    }

    loadAssetMaster();
  }, [show, selectedUnit, token]);

  if (!show) return null;

  // Calculate live Tally data metrics for selectedUnit
  const tallyRows = rawData.filter(r => (r.u || '').trim() === (selectedUnit || '').trim());
  let tallyDr = 0, tallyCr = 0;
  tallyRows.forEach(r => { tallyDr += r.dr || 0; tallyCr += r.cr || 0; });
  const tallyNet = tallyDr - tallyCr;

  const handleChange = (field, val) => {
    setFormData(prev => ({ ...prev, [field]: val }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setMsg({ type: '', text: '' });

      const payload = {
        unitName: selectedUnit,
        assetLocation: formData.assetLocation,
        pan: formData.pan,
        gstin: formData.gstin,
        tan: formData.tan,
        regNo: formData.regNo,
        regCertificate: formData.regCertificate,
        moa: formData.moa,
        aoa: formData.aoa,
        bylaws: formData.bylaws,
        contractAgreements: formData.contractAgreements,
        landDocuments: formData.landDocuments,
        leaseAgreement: formData.leaseAgreement,
        landDetails: {
          surveyNo: formData.surveyNo,
          measure: formData.measure,
          heldBy: formData.heldBy,
          borders: {
            north: formData.north,
            south: formData.south,
            east: formData.east,
            west: formData.west
          }
        }
      };

      const res = await fetch('/api/assets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to save asset master details');
      }

      setMsg({ type: 'success', text: '✓ Asset Level Master Information saved successfully in database!' });
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error saving master details' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dd-backdrop" style={{ display: 'flex', zIndex: 1100 }}>
      <div className="dd-modal" style={{ maxWidth: '960px', width: '92%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        
        {/* Header */}
        <div className="dd-header" style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', color: '#fff' }}>
          <div>
            <h2 style={{ color: '#fff', fontSize: '20px', fontWeight: 700, margin: 0 }}>
              🏛️ Asset Level Master Information
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '13px', margin: '4px 0 0 0' }}>
              Master Identification, Legal Agreements &amp; Land Details (Stored in DB &amp; Matched with Tally)
            </p>
          </div>
          <button className="dd-close-btn" onClick={onClose} style={{ color: '#fff' }}>✕</button>
        </div>

        {/* Modal Body */}
        <div className="dd-body" style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
          
          {/* Unit Selector & Tally Live Match Badge */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', marginBottom: '20px', display: 'flex', flexWrap: 'wrap', gap: '20px', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                Select Asset / Unit
              </label>
              {isAdmin ? (
                <select
                  value={selectedUnit}
                  onChange={(e) => setSelectedUnit(e.target.value)}
                  style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', fontWeight: 600, background: '#fff', minWidth: '260px' }}
                >
                  {units.map((u, i) => (
                    <option key={i} value={u}>{u}</option>
                  ))}
                </select>
              ) : (
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                  🏢 {selectedUnit || 'Assigned Unit'}
                </div>
              )}
            </div>

            {/* Matched Live Tally Data Indicator */}
            <div style={{ display: 'flex', gap: '16px', background: '#ffffff', padding: '10px 16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <div>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>Tally Matched Txns</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#0284c7' }}>{tallyRows.length}</div>
              </div>
              <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: '16px' }}>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>Matched Total Debit</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#dc2626' }}>{fmtINR(tallyDr)}</div>
              </div>
              <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: '16px' }}>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>Matched Total Credit</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#059669' }}>{fmtINR(tallyCr)}</div>
              </div>
            </div>
          </div>

          {/* Alert Message */}
          {msg.text && (
            <div style={{ padding: '12px 16px', borderRadius: '8px', marginBottom: '20px', fontSize: '14px', fontWeight: 600, background: msg.type === 'success' ? '#ecfdf5' : '#fef2f2', color: msg.type === 'success' ? '#065f46' : '#991b1b', border: `1px solid ${msg.type === 'success' ? '#a7f3d0' : '#fecaca'}` }}>
              {msg.text}
            </div>
          )}

          {/* Navigation Tabs */}
          <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0', marginBottom: '20px', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setActiveTab('identification')}
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'identification' ? '3px solid #2563eb' : 'none', color: activeTab === 'identification' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'identification' ? 700 : 500, cursor: 'pointer', fontSize: '14px' }}
            >
              📋 Registration &amp; Tax
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('legal')}
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'legal' ? '3px solid #2563eb' : 'none', color: activeTab === 'legal' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'legal' ? 700 : 500, cursor: 'pointer', fontSize: '14px' }}
            >
              📜 Governance &amp; Legal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('land')}
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'land' ? '3px solid #2563eb' : 'none', color: activeTab === 'land' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'land' ? 700 : 500, cursor: 'pointer', fontSize: '14px' }}
            >
              🏡 Property &amp; Leases
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('borders')}
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'borders' ? '3px solid #2563eb' : 'none', color: activeTab === 'borders' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'borders' ? 700 : 500, cursor: 'pointer', fontSize: '14px' }}
            >
              🗺️ Land Details &amp; Borders
            </button>
          </div>

          <form onSubmit={handleSave}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                ⏳ Loading Master Information for {selectedUnit}...
              </div>
            ) : (
              <div>
                
                {/* TAB 1: Identification & Tax */}
                {activeTab === 'identification' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        PAN (Permanent Account Number)
                      </label>
                      <input
                        type="text"
                        value={formData.pan}
                        onChange={(e) => handleChange('pan', e.target.value)}
                        placeholder="e.g. ABCDE1234F"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        GSTIN (GST Identification Number)
                      </label>
                      <input
                        type="text"
                        value={formData.gstin}
                        onChange={(e) => handleChange('gstin', e.target.value)}
                        placeholder="e.g. 37ABCDE1234F1Z5"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        TAN (Tax Deduction Account Number)
                      </label>
                      <input
                        type="text"
                        value={formData.tan}
                        onChange={(e) => handleChange('tan', e.target.value)}
                        placeholder="e.g. HYDD12345E"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        Reg. No. (Registration Number)
                      </label>
                      <input
                        type="text"
                        value={formData.regNo}
                        onChange={(e) => handleChange('regNo', e.target.value)}
                        placeholder="Enter Society / Govt Reg No."
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      />
                    </div>

                    <div style={{ gridColumn: 'span 2' }}>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        Reg. Certificate (Details / Link / File Ref)
                      </label>
                      <textarea
                        rows={2}
                        value={formData.regCertificate}
                        onChange={(e) => handleChange('regCertificate', e.target.value)}
                        placeholder="Enter Registration Certificate details or document reference"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', resize: 'vertical' }}
                      />
                    </div>
                  </div>
                )}

                {/* TAB 2: Governance & Legal */}
                {activeTab === 'legal' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        MOA (Memorandum of Association)
                      </label>
                      <textarea
                        rows={3}
                        value={formData.moa}
                        onChange={(e) => handleChange('moa', e.target.value)}
                        placeholder="Enter MOA document reference or details"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', resize: 'vertical' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        AOA (Articles of Association)
                      </label>
                      <textarea
                        rows={3}
                        value={formData.aoa}
                        onChange={(e) => handleChange('aoa', e.target.value)}
                        placeholder="Enter AOA document reference or details"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', resize: 'vertical' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        Bylaws
                      </label>
                      <textarea
                        rows={3}
                        value={formData.bylaws}
                        onChange={(e) => handleChange('bylaws', e.target.value)}
                        placeholder="Enter Organization / Unit Bylaws details"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', resize: 'vertical' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        Contract Agreements
                      </label>
                      <textarea
                        rows={3}
                        value={formData.contractAgreements}
                        onChange={(e) => handleChange('contractAgreements', e.target.value)}
                        placeholder="Enter active contract agreements & vendor terms"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', resize: 'vertical' }}
                      />
                    </div>
                  </div>
                )}

                {/* TAB 3: Property & Lease */}
                {activeTab === 'land' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        Land Documents + Link Docs
                      </label>
                      <textarea
                        rows={4}
                        value={formData.landDocuments}
                        onChange={(e) => handleChange('landDocuments', e.target.value)}
                        placeholder="Enter title deed, pattadar passbook, link document details"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', resize: 'vertical' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                        Lease Agreement
                      </label>
                      <textarea
                        rows={4}
                        value={formData.leaseAgreement}
                        onChange={(e) => handleChange('leaseAgreement', e.target.value)}
                        placeholder="Enter lease duration, lessor details, monthly rent & lease deed info"
                        style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', resize: 'vertical' }}
                      />
                    </div>
                  </div>
                )}

                {/* TAB 4: Land Details & Borders */}
                {activeTab === 'borders' && (
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                          S. No. (Survey Number)
                        </label>
                        <input
                          type="text"
                          value={formData.surveyNo}
                          onChange={(e) => handleChange('surveyNo', e.target.value)}
                          placeholder="e.g. Sy. No. 142/A"
                          style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                          Measure (Extent / Area)
                        </label>
                        <input
                          type="text"
                          value={formData.measure}
                          onChange={(e) => handleChange('measure', e.target.value)}
                          placeholder="e.g. 2.5 Acres / 12,000 Sq. Ft."
                          style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                          Held By (Owner / Dept)
                        </label>
                        <input
                          type="text"
                          value={formData.heldBy}
                          onChange={(e) => handleChange('heldBy', e.target.value)}
                          placeholder="e.g. Police Dept / Govt of AP"
                          style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                        />
                      </div>
                    </div>

                    {/* Borders */}
                    <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                      <h4 style={{ margin: '0 0 14px 0', fontSize: '14px', fontWeight: 700, color: '#1e293b' }}>
                        🗺️ Property Borders (Boundaries)
                      </h4>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                            North Boundary
                          </label>
                          <input
                            type="text"
                            value={formData.north}
                            onChange={(e) => handleChange('north', e.target.value)}
                            placeholder="North border details / road"
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                            South Boundary
                          </label>
                          <input
                            type="text"
                            value={formData.south}
                            onChange={(e) => handleChange('south', e.target.value)}
                            placeholder="South border details / land"
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                            East Boundary
                          </label>
                          <input
                            type="text"
                            value={formData.east}
                            onChange={(e) => handleChange('east', e.target.value)}
                            placeholder="East border details / compound"
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                            West Boundary
                          </label>
                          <input
                            type="text"
                            value={formData.west}
                            onChange={(e) => handleChange('west', e.target.value)}
                            placeholder="West border details / building"
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Form Action Footer */}
                <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end', gap: '12px', borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
                  <button
                    type="button"
                    onClick={onClose}
                    style={{ padding: '10px 20px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    style={{ padding: '10px 24px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}
                  >
                    {saving ? 'Saving Details...' : '💾 Save Master Details'}
                  </button>
                </div>

              </div>
            )}
          </form>

        </div>
      </div>
    </div>
  );
}
