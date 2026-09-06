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

  const [unitOptions, setUnitOptions] = useState(units);
  const [selectedUnit, setSelectedUnit] = useState(defaultUnit);
  const [activeTab, setActiveTab] = useState('identification'); // 'identification' | 'legal' | 'land' | 'borders'
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const [savedAssets, setSavedAssets] = useState([]);
  const [activeMenuId, setActiveMenuId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Geo Locator State
  const [detectingGps, setDetectingGps] = useState(false);
  const [mapViewerModal, setMapViewerModal] = useState(null);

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
    latitude: '',
    longitude: '',
    geoAddress: '',
    geoLink: '',
    north: '',
    south: '',
    east: '',
    west: '',
    attachedDocument: { fileName: '', fileData: '', fileSize: 0, mimeType: '' }
  });

  // GPS Auto-detection Handler
  const handleDetectGPS = () => {
    if (!navigator.geolocation) {
      setMsg({ type: 'error', text: '⚠ Geolocation is not supported by your web browser.' });
      return;
    }
    setDetectingGps(true);
    setMsg({ type: 'info', text: '📡 Detecting your live GPS location...' });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setFormData(prev => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          geoLink: `https://www.google.com/maps?q=${lat},${lng}`
        }));
        setDetectingGps(false);
        setMsg({ type: 'success', text: `✓ Live GPS Location captured! Latitude: ${lat}, Longitude: ${lng}` });
      },
      (error) => {
        setDetectingGps(false);
        let errStr = 'Failed to get GPS location.';
        if (error.code === error.PERMISSION_DENIED) errStr = 'Location permission denied by user/browser.';
        else if (error.code === error.POSITION_UNAVAILABLE) errStr = 'Location position unavailable.';
        else if (error.code === error.TIMEOUT) errStr = 'Location request timed out.';
        setMsg({ type: 'error', text: `⚠ ${errStr}` });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Load saved asset master records from backend
  async function loadSavedAssetsList() {
    try {
      const res = await fetch('/api/assets', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.assets)) {
        setSavedAssets(data.assets);
      }
    } catch (err) {
      console.error('Failed to load saved assets list:', err);
    }
  }

  useEffect(() => {
    if (show) {
      loadSavedAssetsList();
    }
  }, [show, token]);

  // Fetch all available units from backend & props when modal is open
  useEffect(() => {
    if (!show) return;

    let isMounted = true;
    async function loadUnits() {
      const set = new Set((units || []).filter(Boolean));
      if (user?.unitName) set.add(user.unitName);

      try {
        const headers = { Authorization: `Bearer ${token}` };

        // Try admin available units
        try {
          const res = await fetch('/api/admin/available-units', { headers });
          if (res.ok) {
            const data = await res.json();
            if (data.success && Array.isArray(data.units)) {
              data.units.forEach((u) => u && set.add(u));
            }
          }
        } catch (e) {}

        // Try existing saved assets
        try {
          const resAssets = await fetch('/api/assets', { headers });
          if (resAssets.ok) {
            const dataAssets = await resAssets.json();
            if (dataAssets.success && Array.isArray(dataAssets.assets)) {
              dataAssets.assets.forEach((a) => a.unitName && set.add(a.unitName));
            }
          }
        } catch (e) {}

        const fetchedList = Array.from(set).sort();
        if (isMounted && fetchedList.length > 0) {
          setUnitOptions(fetchedList);
          if (!selectedUnit || !fetchedList.includes(selectedUnit)) {
            setSelectedUnit(user?.unitName || fetchedList[0]);
          }
        }
      } catch (err) {
        console.error('Failed to load available units:', err);
      }
    }

    loadUnits();
    return () => { isMounted = false; };
  }, [show, token, user, units]);

  // Sync selectedUnit when props or user state updates
  useEffect(() => {
    if (user?.unitName) {
      setSelectedUnit(user.unitName);
    } else if (unitOptions.length > 0 && !selectedUnit) {
      setSelectedUnit(unitOptions[0]);
    }
  }, [user, unitOptions, selectedUnit]);

  // Handle ESC key to close modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!show) return;
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [show, onClose]);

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
            latitude: a.landDetails?.latitude || '',
            longitude: a.landDetails?.longitude || '',
            geoAddress: a.landDetails?.geoAddress || '',
            geoLink: a.landDetails?.geoLink || '',
            north: a.landDetails?.borders?.north || '',
            south: a.landDetails?.borders?.south || '',
            east: a.landDetails?.borders?.east || '',
            west: a.landDetails?.borders?.west || '',
            attachedDocument: a.attachedDocument || { fileName: '', fileData: '', fileSize: 0, mimeType: '' }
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
            latitude: '',
            longitude: '',
            geoAddress: '',
            geoLink: '',
            north: '',
            south: '',
            east: '',
            west: '',
            attachedDocument: { fileName: '', fileData: '', fileSize: 0, mimeType: '' }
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

  const handleChange = (field, val) => {
    setFormData(prev => ({ ...prev, [field]: val }));
  };

  // File upload handler for per-field document attachment (Max 5MB)
  const handleFieldFileUpload = (fieldKey, e) => {
    const file = e.target.files[0];
    if (!file) return;

    const MAX_SIZE = 5 * 1024 * 1024; // 5 MB limit
    if (file.size > MAX_SIZE) {
      setMsg({
        type: 'error',
        text: `⚠ Attached file size (${(file.size / (1024 * 1024)).toFixed(2)} MB) for "${fieldKey}" exceeds 5MB limit. Please attach a file under 5MB.`
      });
      e.target.value = '';
      return;
    }

    setMsg({ type: '', text: '' });
    const reader = new FileReader();
    reader.onload = () => {
      setFormData(prev => ({
        ...prev,
        attachments: {
          ...(prev.attachments || {}),
          [fieldKey]: {
            fileName: file.name,
            fileData: reader.result,
            fileSize: file.size,
            mimeType: file.type
          }
        }
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveFieldFile = (fieldKey) => {
    setFormData(prev => {
      const nextAtt = { ...(prev.attachments || {}) };
      delete nextAtt[fieldKey];
      return { ...prev, attachments: nextAtt };
    });
  };

  const renderFieldAttachment = (fieldKey) => {
    const doc = formData.attachments?.[fieldKey];
    return (
      <div style={{ marginTop: '4px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            background: '#f1f5f9',
            border: '1px solid #cbd5e1',
            padding: '3px 8px',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '11px',
            fontWeight: 600,
            color: '#334155'
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px' }}><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg> Attach (&lt;5MB)
          <input
            type="file"
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            style={{ display: 'none' }}
            onChange={(e) => handleFieldFileUpload(fieldKey, e)}
          />
        </label>
        {doc?.fileName ? (
          <span style={{ color: '#059669', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <a href={doc.fileData} download={doc.fileName} style={{ color: '#2563eb', textDecoration: 'underline' }}>
              ✓ {doc.fileName} ({(doc.fileSize / 1024).toFixed(0)}KB)
            </a>
            <button
              type="button"
              onClick={() => handleRemoveFieldFile(fieldKey)}
              style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px', padding: '0 2px' }}
              title="Remove file"
            >
              ✕
            </button>
          </span>
        ) : (
          <span style={{ color: '#94a3b8', fontSize: '11px' }}>No doc attached</span>
        )}
      </div>
    );
  };

  const handleEditRecord = (assetItem) => {
    setActiveMenuId(null);
    if (assetItem.unitName) {
      setSelectedUnit(assetItem.unitName);
    }
    setFormData({
      unitName: assetItem.unitName || '',
      assetLocation: assetItem.assetLocation || '',
      pan: assetItem.pan || '',
      gstin: assetItem.gstin || '',
      tan: assetItem.tan || '',
      regNo: assetItem.regNo || '',
      regCertificate: assetItem.regCertificate || '',
      moa: assetItem.moa || '',
      aoa: assetItem.aoa || '',
      bylaws: assetItem.bylaws || '',
      contractAgreements: assetItem.contractAgreements || '',
      landDocuments: assetItem.landDocuments || '',
      leaseAgreement: assetItem.leaseAgreement || '',
      surveyNo: assetItem.landDetails?.surveyNo || '',
      measure: assetItem.landDetails?.measure || '',
      heldBy: assetItem.landDetails?.heldBy || '',
      latitude: assetItem.landDetails?.latitude || '',
      longitude: assetItem.landDetails?.longitude || '',
      geoAddress: assetItem.landDetails?.geoAddress || '',
      geoLink: assetItem.landDetails?.geoLink || '',
      north: assetItem.landDetails?.borders?.north || '',
      south: assetItem.landDetails?.borders?.south || '',
      east: assetItem.landDetails?.borders?.east || '',
      west: assetItem.landDetails?.borders?.west || '',
      attachedDocument: assetItem.attachedDocument || { fileName: '', fileData: '', fileSize: 0, mimeType: '' },
      attachments: assetItem.attachments || {}
    });
    setMsg({ type: 'success', text: `✓ Loaded details for "${assetItem.unitName}". Edit fields above and click "Save Master Details".` });
  };

  const handleDeleteRecord = async (assetId, unitNameKey) => {
    setConfirmDeleteId(null);
    setActiveMenuId(null);
    try {
      setLoading(true);
      const res = await fetch(`/api/assets/${assetId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to delete asset record');
      }
      setMsg({ type: 'success', text: `✓ Master details for "${unitNameKey}" deleted successfully.` });
      loadSavedAssetsList();
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error deleting asset record' });
    } finally {
      setLoading(false);
    }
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
          latitude: formData.latitude,
          longitude: formData.longitude,
          geoAddress: formData.geoAddress,
          geoLink: formData.geoLink,
          borders: {
            north: formData.north,
            south: formData.south,
            east: formData.east,
            west: formData.west
          }
        },
        attachedDocument: formData.attachedDocument,
        attachments: formData.attachments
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
      loadSavedAssetsList();
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error saving master details' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="dd-backdrop"
      onClick={(e) => e.target.className === 'dd-backdrop' && onClose()}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1100,
        padding: '20px'
      }}
    >
      <div
        className="dd-modal"
        style={{
          maxWidth: '960px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          background: '#ffffff',
          borderRadius: '12px',
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.4)'
        }}
      >
        {/* Header */}
        <div className="dd-header" style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', color: '#fff', padding: '18px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ color: '#fff', fontSize: '20px', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18M3 10h18M5 10v11M9 10v11M13 10v11M17 10v11M12 3L2 10h20L12 3z"/></svg> Asset Level Master Information
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '13px', margin: '4px 0 0 0' }}>
              Master Identification, Legal Agreements &amp; Land Details (Stored in DB &amp; Matched with Tally)
            </p>
          </div>
          <button
            className="dd-close-btn"
            onClick={onClose}
            type="button"
            style={{
              color: '#fff',
              background: 'rgba(255, 255, 255, 0.1)',
              border: 'none',
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              fontSize: '16px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="dd-body" style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
          
          {/* Unit Selector */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                Select Asset / Unit
              </label>
              {isAdmin ? (
                <select
                  value={selectedUnit}
                  onChange={(e) => setSelectedUnit(e.target.value)}
                  style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', fontWeight: 600, background: '#fff', minWidth: '280px' }}
                >
                  {unitOptions.length > 0 ? (
                    unitOptions.map((u, i) => (
                      <option key={i} value={u}>{u}</option>
                    ))
                  ) : (
                    <option value={selectedUnit || ''}>{selectedUnit || 'Loading Units...'}</option>
                  )}
                </select>
              ) : (
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v8h4"/><path d="M18 9h2a2 2 0 0 1 2 2v11h-4"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg> {selectedUnit || 'Assigned Unit'}
                </div>
              )}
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
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'identification' ? '3px solid #2563eb' : 'none', color: activeTab === 'identification' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'identification' ? 700 : 500, cursor: 'pointer', fontSize: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg> Registration &amp; Tax
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('legal')}
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'legal' ? '3px solid #2563eb' : 'none', color: activeTab === 'legal' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'legal' ? 700 : 500, cursor: 'pointer', fontSize: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg> Governance &amp; Legal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('land')}
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'land' ? '3px solid #2563eb' : 'none', color: activeTab === 'land' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'land' ? 700 : 500, cursor: 'pointer', fontSize: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> Property &amp; Leases
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('borders')}
              style={{ padding: '10px 16px', border: 'none', background: 'none', borderBottom: activeTab === 'borders' ? '3px solid #2563eb' : 'none', color: activeTab === 'borders' ? '#2563eb' : '#64748b', fontWeight: activeTab === 'borders' ? 700 : 500, cursor: 'pointer', fontSize: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg> Land Details &amp; Borders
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
                      {renderFieldAttachment('pan')}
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
                      {renderFieldAttachment('gstin')}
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
                      {renderFieldAttachment('tan')}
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
                      {renderFieldAttachment('regNo')}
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
                      {renderFieldAttachment('regCertificate')}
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
                      {renderFieldAttachment('moa')}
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
                      {renderFieldAttachment('aoa')}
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
                      {renderFieldAttachment('bylaws')}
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
                      {renderFieldAttachment('contractAgreements')}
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
                      {renderFieldAttachment('landDocuments')}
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
                      {renderFieldAttachment('leaseAgreement')}
                    </div>
                  </div>
                )}

                {/* TAB 4: Land Details & Borders */}
                {activeTab === 'borders' && (
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginBottom: '14px' }}>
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
                    <div style={{ marginBottom: '20px' }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                        Land / Property Survey Map Document
                      </label>
                      {renderFieldAttachment('landDetails')}
                    </div>

                    {/* 📍 Land Geo Locator & GPS Mapping */}
                    <div style={{ background: '#f0f9ff', padding: '16px', borderRadius: '10px', border: '1px solid #bae6fd', marginBottom: '20px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                        <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#0369a1', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          📍 Land Geo Locator & GPS Mapping
                        </h4>
                        <button
                          type="button"
                          onClick={handleDetectGPS}
                          disabled={detectingGps}
                          style={{
                            padding: '6px 14px',
                            background: '#0284c7',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: detectingGps ? 'wait' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          {detectingGps ? '⏳ Detecting GPS...' : '🎯 Detect Live GPS Location'}
                        </button>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#0369a1', marginBottom: '4px' }}>
                            Latitude (e.g. 16.506174)
                          </label>
                          <input
                            type="text"
                            value={formData.latitude}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData(prev => ({
                                ...prev,
                                latitude: val,
                                geoLink: val && prev.longitude ? `https://www.google.com/maps?q=${val},${prev.longitude}` : prev.geoLink
                              }));
                            }}
                            placeholder="e.g. 16.506174"
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #7dd3fc', fontSize: '13px', background: '#fff' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#0369a1', marginBottom: '4px' }}>
                            Longitude (e.g. 80.648015)
                          </label>
                          <input
                            type="text"
                            value={formData.longitude}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData(prev => ({
                                ...prev,
                                longitude: val,
                                geoLink: prev.latitude && val ? `https://www.google.com/maps?q=${prev.latitude},${val}` : prev.geoLink
                              }));
                            }}
                            placeholder="e.g. 80.648015"
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #7dd3fc', fontSize: '13px', background: '#fff' }}
                          />
                        </div>
                      </div>

                      <div style={{ marginBottom: '12px' }}>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#0369a1', marginBottom: '4px' }}>
                          Land Location / Address / Google Maps URL
                        </label>
                        <input
                          type="text"
                          value={formData.geoAddress}
                          onChange={(e) => handleChange('geoAddress', e.target.value)}
                          placeholder="e.g. Sy. No. 142/A, Vijayawada, NTR District, Andhra Pradesh"
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #7dd3fc', fontSize: '13px', background: '#fff' }}
                        />
                      </div>

                      {/* Live Interactive Map Preview */}
                      {(formData.latitude || formData.longitude || formData.geoAddress || formData.assetLocation) && (
                        <div style={{ marginTop: '12px', border: '1px solid #7dd3fc', borderRadius: '8px', overflow: 'hidden', background: '#fff' }}>
                          <div style={{ padding: '8px 12px', background: '#e0f2fe', fontSize: '12px', fontWeight: 700, color: '#0369a1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>
                              🗺️ Live Map Preview — {formData.latitude && formData.longitude ? `Lat: ${formData.latitude}, Lng: ${formData.longitude}` : (formData.geoAddress || formData.assetLocation || selectedUnit)}
                            </span>
                            {formData.latitude && formData.longitude && (
                              <a
                                href={`https://www.google.com/maps?q=${formData.latitude},${formData.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: '#0284c7', textDecoration: 'underline', fontSize: '11px' }}
                              >
                                Open in Google Maps ↗
                              </a>
                            )}
                          </div>
                          <iframe
                            title="Land Location Preview Map"
                            width="100%"
                            height="180"
                            frameBorder="0"
                            style={{ border: 0 }}
                            src={`https://maps.google.com/maps?q=${encodeURIComponent(
                              formData.latitude && formData.longitude
                                ? `${formData.latitude},${formData.longitude}`
                                : (formData.geoAddress || formData.assetLocation || selectedUnit)
                            )}&z=15&output=embed`}
                            allowFullScreen
                          />
                        </div>
                      )}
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

          {/* Saved Master Details List with Dropdown Actions (Edit & Delete) */}
          <div style={{ marginTop: '32px', borderTop: '2px solid #e2e8f0', paddingTop: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                📋 Saved Asset Master Records ({savedAssets.length})
              </h3>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                {isAdmin ? 'Showing all unit records' : `Showing records for ${user?.unitName || 'assigned unit'}`}
              </span>
            </div>

            {savedAssets.length === 0 ? (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '20px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                No master records saved yet. Fill in details above and click "Save Master Details".
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {savedAssets.map((a) => (
                  <div
                    key={a._id}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '10px',
                      padding: '16px',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                      position: 'relative'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                      <div>
                        <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          🏢 {a.unitName}
                          {a.assetLocation && (
                            <span style={{ fontSize: '12px', fontWeight: 500, color: '#475569', background: '#f1f5f9', padding: '2px 8px', borderRadius: '4px' }}>
                              📍 {a.assetLocation}
                            </span>
                          )}
                        </h4>
                        <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px' }}>
                          Last Updated: {new Date(a.updatedAt).toLocaleString()}
                        </div>
                      </div>

                      {/* Dropdown Actions Button (⋮ Actions ▾) */}
                      <div style={{ position: 'relative' }}>
                        {confirmDeleteId === a._id ? (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord(a._id, a.unitName)}
                              style={{ background: '#dc2626', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              style={{ background: '#e2e8f0', color: '#475569', border: 'none', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(activeMenuId === a._id ? null : a._id);
                              }}
                              style={{
                                background: '#f1f5f9',
                                border: '1px solid #cbd5e1',
                                borderRadius: '6px',
                                padding: '4px 10px',
                                fontSize: '13px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                color: '#334155'
                              }}
                              title="Actions Dropdown"
                            >
                              ⋮ Actions ▾
                            </button>

                            {activeMenuId === a._id && (
                              <div
                                style={{
                                  position: 'absolute',
                                  right: 0,
                                  top: '100%',
                                  marginTop: '4px',
                                  background: '#ffffff',
                                  border: '1px solid #cbd5e1',
                                  borderRadius: '8px',
                                  boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
                                  zIndex: 100,
                                  minWidth: '130px',
                                  overflow: 'hidden'
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleEditRecord(a)}
                                  style={{
                                    width: '100%',
                                    textAlign: 'left',
                                    padding: '10px 14px',
                                    border: 'none',
                                    background: 'none',
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    color: '#2563eb',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px'
                                  }}
                                  onMouseEnter={(e) => (e.target.style.background = '#eff6ff')}
                                  onMouseLeave={(e) => (e.target.style.background = 'none')}
                                >
                                  ✏️ Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveMenuId(null);
                                    setConfirmDeleteId(a._id);
                                  }}
                                  style={{
                                    width: '100%',
                                    textAlign: 'left',
                                    padding: '10px 14px',
                                    border: 'none',
                                    borderTop: '1px solid #f1f5f9',
                                    background: 'none',
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    color: '#dc2626',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px'
                                  }}
                                  onMouseEnter={(e) => (e.target.style.background = '#fef2f2')}
                                  onMouseLeave={(e) => (e.target.style.background = 'none')}
                                >
                                  🗑️ Delete
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Summary Details Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', fontSize: '13px', color: '#334155', background: '#f8fafc', padding: '10px 12px', borderRadius: '6px' }}>
                      <div>
                        <strong>PAN:</strong> {a.pan || '—'}{' '}
                        {a.attachments?.pan?.fileName && (
                          <a href={a.attachments.pan.fileData} download={a.attachments.pan.fileName} style={{ color: '#2563eb', fontSize: '11px', fontWeight: 600, marginLeft: '4px' }}>
                            📎 {a.attachments.pan.fileName}
                          </a>
                        )}
                      </div>
                      <div>
                        <strong>GSTIN:</strong> {a.gstin || '—'}{' '}
                        {a.attachments?.gstin?.fileName && (
                          <a href={a.attachments.gstin.fileData} download={a.attachments.gstin.fileName} style={{ color: '#2563eb', fontSize: '11px', fontWeight: 600, marginLeft: '4px' }}>
                            📎 {a.attachments.gstin.fileName}
                          </a>
                        )}
                      </div>
                      <div>
                        <strong>TAN:</strong> {a.tan || '—'}{' '}
                        {a.attachments?.tan?.fileName && (
                          <a href={a.attachments.tan.fileData} download={a.attachments.tan.fileName} style={{ color: '#2563eb', fontSize: '11px', fontWeight: 600, marginLeft: '4px' }}>
                            📎 {a.attachments.tan.fileName}
                          </a>
                        )}
                      </div>
                      <div>
                        <strong>Reg No:</strong> {a.regNo || '—'}{' '}
                        {a.attachments?.regNo?.fileName && (
                          <a href={a.attachments.regNo.fileData} download={a.attachments.regNo.fileName} style={{ color: '#2563eb', fontSize: '11px', fontWeight: 600, marginLeft: '4px' }}>
                            📎 {a.attachments.regNo.fileName}
                          </a>
                        )}
                      </div>
                      <div><strong>Survey No:</strong> {a.landDetails?.surveyNo || '—'}</div>
                      <div><strong>Measure:</strong> {a.landDetails?.measure || '—'}</div>
                      <div><strong>Held By:</strong> {a.heldBy || a.landDetails?.heldBy || '—'}</div>

                      {/* Geo Location Badge */}
                      <div style={{ gridColumn: '1 / -1', marginTop: '6px', padding: '8px 12px', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#0369a1', fontWeight: 600 }}>
                          <span>📍 Geo Location:</span>
                          {a.landDetails?.latitude && a.landDetails?.longitude ? (
                            <span style={{ fontFamily: 'monospace', fontWeight: 700, background: '#e0f2fe', padding: '2px 6px', borderRadius: '4px', color: '#0284c7' }}>
                              Lat: {a.landDetails.latitude}, Lng: {a.landDetails.longitude}
                            </span>
                          ) : (
                            <span style={{ color: '#64748b', fontWeight: 500 }}>
                              {a.landDetails?.geoAddress || a.assetLocation || 'Coordinates not saved'}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setMapViewerModal({
                            unitName: a.unitName,
                            location: a.assetLocation,
                            lat: a.landDetails?.latitude,
                            lng: a.landDetails?.longitude,
                            address: a.landDetails?.geoAddress || a.assetLocation,
                            surveyNo: a.landDetails?.surveyNo,
                            measure: a.landDetails?.measure,
                            borders: a.landDetails?.borders
                          })}
                          style={{
                            padding: '4px 10px',
                            background: '#0284c7',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          🗺️ View Location on Map
                        </button>
                      </div>

                      {/* Render any extra attached files */}
                      {a.attachments && Object.entries(a.attachments).filter(([k, v]) => v && v.fileName && !['pan', 'gstin', 'tan', 'regNo'].includes(k)).map(([key, fileObj]) => (
                        <div key={key} style={{ gridColumn: 'span 2', fontSize: '12px' }}>
                          <strong style={{ textTransform: 'capitalize' }}>{key.replace(/([A-Z])/g, ' $1')}:</strong>{' '}
                          <a href={fileObj.fileData} download={fileObj.fileName} style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'underline' }}>
                            📎 {fileObj.fileName} ({(fileObj.fileSize / 1024).toFixed(0)} KB)
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* MAP VIEWER POPUP MODAL */}
      {mapViewerModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1300,
            padding: '20px'
          }}
          onClick={() => setMapViewerModal(null)}
        >
          <div
            style={{
              maxWidth: '850px',
              width: '100%',
              background: '#ffffff',
              borderRadius: '14px',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ background: 'linear-gradient(135deg, #0284c7, #0369a1)', color: '#fff', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  🗺️ Saved Land Geo Location — {mapViewerModal.unitName}
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#e0f2fe' }}>
                  {mapViewerModal.location ? `Asset Location: ${mapViewerModal.location}` : 'Land & Boundary Mapping Details'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapViewerModal(null)}
                style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px', fontWeight: 700 }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '20px' }}>
              {/* Coordinates & Details Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '8px', padding: '10px 14px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#0369a1', textTransform: 'uppercase' }}>Latitude</div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', fontFamily: 'monospace' }}>
                    {mapViewerModal.lat || 'Not Set'}
                  </div>
                </div>
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '8px', padding: '10px 14px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#0369a1', textTransform: 'uppercase' }}>Longitude</div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', fontFamily: 'monospace' }}>
                    {mapViewerModal.lng || 'Not Set'}
                  </div>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 14px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Survey No</div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#334155' }}>
                    {mapViewerModal.surveyNo || '—'}
                  </div>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 14px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Extent / Area</div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#334155' }}>
                    {mapViewerModal.measure || '—'}
                  </div>
                </div>
              </div>

              {/* Property Borders Summary */}
              {mapViewerModal.borders && (mapViewerModal.borders.north || mapViewerModal.borders.south || mapViewerModal.borders.east || mapViewerModal.borders.west) && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px', fontSize: '12px' }}>
                  <strong style={{ color: '#1e293b', display: 'block', marginBottom: '6px' }}>🗺️ Property Borders (Boundaries):</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', color: '#475569' }}>
                    <div><strong>North:</strong> {mapViewerModal.borders.north || '—'}</div>
                    <div><strong>South:</strong> {mapViewerModal.borders.south || '—'}</div>
                    <div><strong>East:</strong> {mapViewerModal.borders.east || '—'}</div>
                    <div><strong>West:</strong> {mapViewerModal.borders.west || '—'}</div>
                  </div>
                </div>
              )}

              {/* Embedded Interactive Map */}
              <div style={{ border: '2px solid #0284c7', borderRadius: '10px', overflow: 'hidden', height: '320px', background: '#e2e8f0' }}>
                <iframe
                  title="Saved Land Geo Location Map"
                  width="100%"
                  height="100%"
                  frameBorder="0"
                  style={{ border: 0 }}
                  src={`https://maps.google.com/maps?q=${encodeURIComponent(
                    mapViewerModal.lat && mapViewerModal.lng
                      ? `${mapViewerModal.lat},${mapViewerModal.lng}`
                      : (mapViewerModal.address || mapViewerModal.location || mapViewerModal.unitName)
                  )}&z=16&output=embed`}
                  allowFullScreen
                />
              </div>

              {/* Actions Footer */}
              <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (mapViewerModal.lat && mapViewerModal.lng) {
                      navigator.clipboard.writeText(`${mapViewerModal.lat}, ${mapViewerModal.lng}`);
                      alert(`✓ Coordinates copied to clipboard: ${mapViewerModal.lat}, ${mapViewerModal.lng}`);
                    } else if (mapViewerModal.address) {
                      navigator.clipboard.writeText(mapViewerModal.address);
                      alert(`✓ Location address copied to clipboard: ${mapViewerModal.address}`);
                    }
                  }}
                  style={{ padding: '8px 16px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600, color: '#334155', cursor: 'pointer' }}
                >
                  📋 Copy Location / Coordinates
                </button>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <a
                    href={
                      mapViewerModal.lat && mapViewerModal.lng
                        ? `https://www.google.com/maps/search/?api=1&query=${mapViewerModal.lat},${mapViewerModal.lng}`
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapViewerModal.address || mapViewerModal.location || mapViewerModal.unitName)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ padding: '8px 16px', background: '#0284c7', color: '#fff', borderRadius: '6px', fontSize: '12px', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    🌐 Open Directions in Google Maps ↗
                  </a>
                  <button
                    type="button"
                    onClick={() => setMapViewerModal(null)}
                    style={{ padding: '8px 16px', background: '#475569', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Close
                  </button>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
}
