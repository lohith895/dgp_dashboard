import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { fmtINR } from '../utils/formatters';

// Default station types
const STATION_TYPES = [
  "Retail Outlet (RO)",
  "COCO (Company Owned Company Operated)",
  "DOCO (Dealer Owned Company Operated)",
  "DODO (Dealer Owned Dealer Operated)",
  "EV Charging Hub",
  "CNG Station",
  "Auto LPG Dispenser",
  "Bio-Fuel Outlet",
  "Commercial Depot"
];

// Available fuel types
const FUEL_OPTIONS = [
  "Petrol (MS)",
  "Speed / Premium Petrol",
  "Diesel (HSD)",
  "CNG",
  "EV Fast Charging (120kW)",
  "Auto LPG",
  "Bio-Diesel (B20)"
];

// SVG Icons
const FuelPumpIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="3" y1="22" x2="15" y2="22" />
    <path d="M4 9h10" />
    <path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" />
    <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5.5" />
  </svg>
);

const UnitIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
    <line x1="9" y1="6" x2="9.01" y2="6" />
    <line x1="15" y1="6" x2="15.01" y2="6" />
    <line x1="9" y1="10" x2="9.01" y2="10" />
    <line x1="15" y1="10" x2="15.01" y2="10" />
    <line x1="9" y1="14" x2="9.01" y2="14" />
    <line x1="15" y1="14" x2="15.01" y2="14" />
    <line x1="9" y1="18" x2="15" y2="18" />
  </svg>
);

const AssetIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

export default function FuelStationsModal({
  show,
  onClose,
  units = [],
  rawData = []
}) {
  const { token, user } = useAuth();
  const isAdmin = user && (user.accountType === 'admin' || user.role === 'admin');

  // Active level tab: 'fuel' (Units list) | 'units' (Assets list for selected unit) | 'assets' (Fuel Stations list for selected asset)
  const [activeTab, setActiveTab] = useState('fuel');

  // Selections
  const [selectedUnit, setSelectedUnit] = useState('');
  const [selectedAsset, setSelectedAsset] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Fuel Stations list & backend status
  const [dbFuelStations, setDbFuelStations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  // Add/Edit Station Modal Form State
  const [showFormModal, setShowFormModal] = useState(false);
  const [editStationId, setEditStationId] = useState(null);
  const [formData, setFormData] = useState({
    unitName: '',
    assetName: '',
    stationName: '',
    stationCode: '',
    stationType: 'Retail Outlet (RO)',
    fuelTypes: ['Petrol (MS)', 'Diesel (HSD)'],
    nozzlesCount: 4,
    capacityLiters: 20000,
    dealerName: '',
    licenseNumber: '',
    status: 'Active',
    latitude: '',
    longitude: '',
    address: '',
    notes: ''
  });

  // 1. EXTRACT ALL UNITS
  const availableUnits = useMemo(() => {
    const set = new Set();
    rawData.forEach(r => {
      if (r.u && r.u.trim() && r.u.toUpperCase() !== "CITY POLICE SERVICE STATION") {
        set.add(r.u.trim());
      }
    });
    if (set.size === 0 && units && units.length > 0) {
      units.forEach(u => set.add(u));
    }
    return Array.from(set).sort();
  }, [rawData, units]);

  // 2. EXTRACT ALL ASSETS GROUPED BY UNIT
  const assetsByUnit = useMemo(() => {
    const map = {};
    availableUnits.forEach(u => { map[u] = new Set(); });

    rawData.forEach(r => {
      const u = r.u ? r.u.trim() : '';
      const assetLoc = (r.as || r.l || '').trim();
      if (u && assetLoc) {
        if (!map[u]) map[u] = new Set();
        map[u].add(assetLoc);
      }
    });

    dbFuelStations.forEach(s => {
      if (s.unitName && s.assetName) {
        if (!map[s.unitName]) map[s.unitName] = new Set();
        map[s.unitName].add(s.assetName);
      }
    });

    // Ensure every unit has at least a main station asset if empty
    Object.keys(map).forEach(u => {
      if (map[u].size === 0) {
        map[u].add(`${u} Main Asset`);
      }
    });

    const result = {};
    Object.keys(map).forEach(u => {
      result[u] = Array.from(map[u]).sort();
    });
    return result;
  }, [availableUnits, rawData, dbFuelStations]);

  // 3. COMBINE FUEL STATIONS FROM DATA & TEMPLATES
  const allFuelStations = useMemo(() => {
    const stationMap = {};

    // Process entries from rawData
    rawData.forEach(r => {
      const u = (r.u || '').trim();
      const assetLoc = (r.as || r.l || '').trim() || `${u} Main Asset`;
      const lg = (r.lg || '').trim();
      if (!u || !lg) return;

      const key = `${u}||${assetLoc}||${lg}`;

      if (!stationMap[key]) {
        let stType = (r.at || '').trim();
        if (!stType) {
          const lgLower = lg.toLowerCase();
          if (lgLower.includes('coco')) stType = 'COCO (Company Owned Company Operated)';
          else if (lgLower.includes('doco')) stType = 'DOCO (Dealer Owned Company Operated)';
          else if (lgLower.includes('dodo')) stType = 'DODO (Dealer Owned Dealer Operated)';
          else if (lgLower.includes('ev') || lgLower.includes('electric') || lgLower.includes('charge')) stType = 'EV Charging Hub';
          else if (lgLower.includes('cng') || lgLower.includes('gas')) stType = 'CNG Station';
          else if (lgLower.includes('lpg')) stType = 'Auto LPG Dispenser';
          else stType = 'Retail Outlet (RO)';
        }

        const fuels = [];
        const text = `${lg} ${r.sh || ''} ${r.mh || ''}`.toLowerCase();
        if (text.includes('petrol') || text.includes('ms') || text.includes('speed')) fuels.push('Petrol (MS)');
        if (text.includes('diesel') || text.includes('hsd')) fuels.push('Diesel (HSD)');
        if (text.includes('cng')) fuels.push('CNG');
        if (text.includes('ev') || text.includes('electric')) fuels.push('EV Fast Charging (120kW)');
        if (text.includes('lpg')) fuels.push('Auto LPG');
        if (fuels.length === 0) fuels.push('Petrol (MS)', 'Diesel (HSD)');

        stationMap[key] = {
          id: `data-${key}`,
          unitName: u,
          assetName: assetLoc,
          stationName: lg,
          stationCode: r.vn ? `FS-${r.vn}` : `FS-${u.replace(/\s+/g, '').slice(0, 4).toUpperCase()}-101`,
          stationType: stType,
          fuelTypes: fuels,
          nozzlesCount: 4,
          capacityLiters: 20000,
          dealerName: r.sh ? `Group: ${r.sh}` : 'Fuel Station Operations',
          licenseNumber: `LIC-${r.mh || 'DGP'}`,
          status: 'Active',
          totalTxns: 0,
          totalCredit: 0,
          totalDebit: 0,
          lastDate: r.d || '',
          mainGroup: r.mh || '',
          ledgerGroup: r.sh || '',
          address: `${assetLoc}, ${u}`,
          notes: `${r.mh || 'Fuel Station Account'}`
        };
      }

      stationMap[key].totalTxns += 1;
      stationMap[key].totalCredit += (r.cr || 0);
      stationMap[key].totalDebit += (r.dr || 0);
      if (r.d && r.d > stationMap[key].lastDate) {
        stationMap[key].lastDate = r.d;
      }
    });

    const stationList = Object.values(stationMap);

    // Merge custom saved stations
    dbFuelStations.forEach(dbStation => {
      const existingIdx = stationList.findIndex(t => 
        t.unitName === dbStation.unitName && 
        t.assetName === dbStation.assetName && 
        t.stationName === dbStation.stationName
      );

      if (existingIdx >= 0) {
        stationList[existingIdx] = {
          ...stationList[existingIdx],
          _id: dbStation._id,
          stationCode: dbStation.stationCode || stationList[existingIdx].stationCode,
          stationType: dbStation.stationType || stationList[existingIdx].stationType,
          fuelTypes: (dbStation.fuelTypes && dbStation.fuelTypes.length > 0) ? dbStation.fuelTypes : stationList[existingIdx].fuelTypes,
          nozzlesCount: dbStation.nozzlesCount || stationList[existingIdx].nozzlesCount,
          capacityLiters: dbStation.capacityLiters || stationList[existingIdx].capacityLiters,
          dealerName: dbStation.dealerName || stationList[existingIdx].dealerName,
          licenseNumber: dbStation.licenseNumber || stationList[existingIdx].licenseNumber,
          status: dbStation.status || stationList[existingIdx].status,
          latitude: dbStation.latitude || '',
          longitude: dbStation.longitude || '',
          address: dbStation.address || stationList[existingIdx].address,
          notes: dbStation.notes || stationList[existingIdx].notes
        };
      } else {
        stationList.push(dbStation);
      }
    });

    // Provide default station templates if an asset has no stations yet
    availableUnits.forEach(u => {
      const uAssets = assetsByUnit[u] || [];
      uAssets.forEach((as, idx) => {
        const hasStation = stationList.some(s => s.unitName === u && s.assetName === as);
        if (!hasStation) {
          stationList.push({
            id: `template-${u}-${as}-ro`,
            unitName: u,
            assetName: as,
            stationName: `${u} ${as} Main Petrol & Diesel Outlet`,
            stationCode: `FS-${u.replace(/\s+/g, '').toUpperCase()}-RO`,
            stationType: 'Retail Outlet (RO)',
            fuelTypes: ['Petrol (MS)', 'Speed / Premium Petrol', 'Diesel (HSD)'],
            nozzlesCount: 6,
            capacityLiters: 30000,
            dealerName: `${u} Operations`,
            licenseNumber: `LIC-FS-${u.slice(0, 3).toUpperCase()}-901`,
            status: 'Active',
            address: `${as}, ${u}`,
            notes: 'Primary retail fuel station outlet'
          });

          stationList.push({
            id: `template-${u}-${as}-coco`,
            unitName: u,
            assetName: as,
            stationName: `${u} ${as} COCO Super Bunk`,
            stationCode: `FS-${u.replace(/\s+/g, '').toUpperCase()}-COCO`,
            stationType: 'COCO (Company Owned Company Operated)',
            fuelTypes: ['Petrol (MS)', 'Diesel (HSD)', 'CNG'],
            nozzlesCount: 8,
            capacityLiters: 45000,
            dealerName: `Company Operated / ${u}`,
            licenseNumber: `LIC-COCO-${u.slice(0, 3).toUpperCase()}-902`,
            status: 'Active',
            address: `${as} Main Highway, ${u}`,
            notes: 'Company owned and company operated fuel outlet'
          });

          stationList.push({
            id: `template-${u}-${as}-ev`,
            unitName: u,
            assetName: as,
            stationName: `${u} ${as} Green Energy CNG & EV Charging Hub`,
            stationCode: `EV-${u.replace(/\s+/g, '').toUpperCase()}-101`,
            stationType: 'EV Charging Hub',
            fuelTypes: ['EV Fast Charging (120kW)', 'CNG', 'Auto LPG'],
            nozzlesCount: 4,
            capacityLiters: 15000,
            dealerName: `Green Mobility Division / ${u}`,
            licenseNumber: `LIC-EV-${u.slice(0, 3).toUpperCase()}-903`,
            status: 'Active',
            address: `${as} Clean Energy Hub, ${u}`,
            notes: 'Fast 120kW EV charging hub with dual CNG dispensers'
          });
        }
      });
    });

    return stationList;
  }, [rawData, dbFuelStations, availableUnits, assetsByUnit]);

  // Load Saved Fuel Stations from Backend API
  async function fetchDbFuelStations() {
    try {
      setLoading(true);
      const res = await fetch('/api/fuel-stations', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.stations)) {
          setDbFuelStations(data.stations);
        }
      }
    } catch (err) {
      console.warn("Could not fetch DB fuel stations from API:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (show) {
      fetchDbFuelStations();
      setActiveTab('fuel');
      setSelectedUnit('');
      setSelectedAsset('');
      setTypeFilter('All');
      setSearchQuery('');
    }
  }, [show]);

  // Handle ESC Key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (show && e.key === 'Escape' && !showFormModal) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [show, showFormModal, onClose]);

  // Handler when clicking on a Unit card ("fuel tab -> show units -> click unit -> show assets")
  const handleSelectUnit = (unitName) => {
    setSelectedUnit(unitName);
    const unitAssets = assetsByUnit[unitName] || [];
    setSelectedAsset(unitAssets[0] || '');
    setActiveTab('units'); // Switches view to Assets level
  };

  // Handler when clicking on an Asset card ("click on units -> show assets -> click asset -> show fuel stations")
  const handleSelectAsset = (assetName) => {
    setSelectedAsset(assetName);
    setActiveTab('assets'); // Switches view to Fuel Stations level
  };

  // Open Add Station Form
  const handleOpenAddForm = (preUnit = selectedUnit, preAsset = selectedAsset) => {
    const targetUnit = preUnit || availableUnits[0] || '';
    const targetAsset = preAsset || (assetsByUnit[targetUnit] && assetsByUnit[targetUnit][0]) || '';
    setEditStationId(null);
    setFormData({
      unitName: targetUnit,
      assetName: targetAsset,
      stationName: '',
      stationCode: `FS-${targetUnit.replace(/\s+/g, '').toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      stationType: 'Retail Outlet (RO)',
      fuelTypes: ['Petrol (MS)', 'Diesel (HSD)'],
      nozzlesCount: 4,
      capacityLiters: 20000,
      dealerName: '',
      licenseNumber: '',
      status: 'Active',
      latitude: '',
      longitude: '',
      address: '',
      notes: ''
    });
    setShowFormModal(true);
  };

  // Open Edit Station Form
  const handleOpenEditForm = (station) => {
    setEditStationId(station._id || station.id);
    setFormData({
      unitName: station.unitName || '',
      assetName: station.assetName || '',
      stationName: station.stationName || '',
      stationCode: station.stationCode || '',
      stationType: station.stationType || 'Retail Outlet (RO)',
      fuelTypes: station.fuelTypes || ['Petrol (MS)'],
      nozzlesCount: station.nozzlesCount || 4,
      capacityLiters: station.capacityLiters || 20000,
      dealerName: station.dealerName || '',
      licenseNumber: station.licenseNumber || '',
      status: station.status || 'Active',
      latitude: station.latitude || '',
      longitude: station.longitude || '',
      address: station.address || '',
      notes: station.notes || ''
    });
    setShowFormModal(true);
  };

  // Save Station Handler
  const handleSaveStation = async (e) => {
    e.preventDefault();
    if (!formData.unitName || !formData.assetName || !formData.stationName) {
      alert("Please fill in Unit Name, Asset Name, and Station Name.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        id: editStationId,
        ...formData
      };

      const res = await fetch('/api/fuel-stations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (data.success && data.station) {
        if (editStationId) {
          setDbFuelStations(prev => prev.map(s => (s._id === editStationId || s.id === editStationId) ? data.station : s));
        } else {
          setDbFuelStations(prev => [data.station, ...prev]);
        }
        setShowFormModal(false);
        setMsg({ type: 'success', text: '✓ Fuel Station saved successfully!' });
      } else {
        const savedItem = { ...formData, _id: editStationId || `local-${Date.now()}` };
        if (editStationId) {
          setDbFuelStations(prev => prev.map(s => (s._id === editStationId || s.id === editStationId) ? savedItem : s));
        } else {
          setDbFuelStations(prev => [savedItem, ...prev]);
        }
        setShowFormModal(false);
        setMsg({ type: 'success', text: '✓ Fuel Station saved to local session!' });
      }
    } catch (err) {
      console.warn("API save error, updated locally:", err);
      const savedItem = { ...formData, _id: editStationId || `local-${Date.now()}` };
      if (editStationId) {
        setDbFuelStations(prev => prev.map(s => (s._id === editStationId || s.id === editStationId) ? savedItem : s));
      } else {
        setDbFuelStations(prev => [savedItem, ...prev]);
      }
      setShowFormModal(false);
    } finally {
      setSaving(false);
    }
  };

  // Delete Station Handler
  const handleDeleteStation = async (stationId) => {
    if (!window.confirm("Are you sure you want to delete this Fuel Station record?")) return;
    try {
      await fetch(`/api/fuel-stations/${stationId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
    } catch (e) {}
    setDbFuelStations(prev => prev.filter(s => s._id !== stationId && s.id !== stationId));
  };

  // Compute Overall Stats
  const totalUnitsCount = availableUnits.length;
  const totalAssetsCount = Object.values(assetsByUnit).reduce((acc, list) => acc + list.length, 0);
  const totalStationsCount = allFuelStations.length;
  const activeStationsCount = allFuelStations.filter(s => s.status === 'Active').length;
  const totalNozzlesCount = allFuelStations.reduce((acc, s) => acc + (Number(s.nozzlesCount) || 0), 0);

  // Filtered Fuel Stations for current Asset & Unit view
  const currentAssetStations = useMemo(() => {
    return allFuelStations.filter(s => {
      if (selectedUnit && s.unitName !== selectedUnit) return false;
      if (selectedAsset && s.assetName !== selectedAsset) return false;

      // Type filter
      if (typeFilter !== 'All') {
        const cleanType = s.stationType || '';
        if (!cleanType.toLowerCase().includes(typeFilter.toLowerCase())) return false;
      }

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (s.stationName || '').toLowerCase().includes(q);
        const matchCode = (s.stationCode || '').toLowerCase().includes(q);
        const matchType = (s.stationType || '').toLowerCase().includes(q);
        const matchDealer = (s.dealerName || '').toLowerCase().includes(q);
        const matchFuel = (s.fuelTypes || []).some(f => f.toLowerCase().includes(q));
        if (!matchName && !matchCode && !matchType && !matchDealer && !matchFuel) return false;
      }

      return true;
    });
  }, [allFuelStations, selectedUnit, selectedAsset, typeFilter, searchQuery]);

  if (!show) return null;

  return (
    <div className="drilldown-overlay show" style={{ zIndex: 1100 }}>
      <div className="drilldown-page" style={{ maxWidth: '1350px', background: '#f8fafc', overflow: 'hidden' }}>
        
        {/* MODAL HEADER */}
        <div className="drilldown-header" style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #311b92 50%, #4338ca 100%)', padding: '22px 28px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '24px', background: 'rgba(255,255,255,0.15)', padding: '6px 12px', borderRadius: '8px' }}>⛽</span>
              <div>
                <h2 style={{ fontSize: '20px', fontWeight: '700', color: '#fff', margin: 0 }}>
                  Fuel Stations Directory &amp; Asset Management
                </h2>
                <div className="dd-breadcrumb" style={{ marginTop: '4px', fontSize: '13px', color: '#c7d2fe' }}>
                  <span onClick={() => { setActiveTab('fuel'); setSelectedUnit(''); setSelectedAsset(''); }} style={{ color: '#93c5fd', cursor: 'pointer' }}>
                    🏠 All Units (Fuel Tab)
                  </span>
                  {selectedUnit && (
                    <>
                      {' ➔ '}
                      <span onClick={() => { setActiveTab('units'); setSelectedAsset(''); }} style={{ color: '#a5f3fc', cursor: 'pointer' }}>
                        🏢 {selectedUnit}
                      </span>
                    </>
                  )}
                  {selectedAsset && (
                    <>
                      {' ➔ '}
                      <span onClick={() => setActiveTab('assets')} style={{ color: '#fef08a', fontWeight: '700' }}>
                        ⛽ {selectedAsset}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              onClick={() => handleOpenAddForm()}
              style={{
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#fff',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '8px',
                fontWeight: '600',
                fontSize: '13px',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <span>+ Add Fuel Station</span>
            </button>

            <button className="dd-close" onClick={onClose} title="Close Modal (Esc)">
              ✕
            </button>
          </div>
        </div>

        {/* TOP SUMMARY KPI STATS */}
        <div style={{ background: '#fff', padding: '16px 28px', borderBottom: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
          <div style={{ background: 'linear-gradient(135deg, #eff6ff, #dbeafe)', padding: '12px 18px', borderRadius: '10px', borderLeft: '4px solid #3b82f6' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#1e40af', textTransform: 'uppercase' }}>🏢 Total Units</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#1e3a8a', marginTop: '2px' }}>{totalUnitsCount} Units</div>
          </div>

          <div style={{ background: 'linear-gradient(135deg, #f0fdf4, #dcfce7)', padding: '12px 18px', borderRadius: '10px', borderLeft: '4px solid #10b981' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#166534', textTransform: 'uppercase' }}>🗺️ Total Assets</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#14532d', marginTop: '2px' }}>{totalAssetsCount} Assets</div>
          </div>

          <div style={{ background: 'linear-gradient(135deg, #fff7ed, #ffedd5)', padding: '12px 18px', borderRadius: '10px', borderLeft: '4px solid #f97316' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#9a3412', textTransform: 'uppercase' }}>⛽ Fuel Stations</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#7c2d12', marginTop: '2px' }}>{totalStationsCount} Outlets</div>
          </div>

          <div style={{ background: 'linear-gradient(135deg, #faf5ff, #f3e8ff)', padding: '12px 18px', borderRadius: '10px', borderLeft: '4px solid #a855f7' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b21a8', textTransform: 'uppercase' }}>⚡ Active Outlets</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#581c87', marginTop: '2px' }}>{activeStationsCount} / {totalStationsCount}</div>
          </div>

          <div style={{ background: 'linear-gradient(135deg, #fefce8, #fef08a)', padding: '12px 18px', borderRadius: '10px', borderLeft: '4px solid #eab308' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#854d0e', textTransform: 'uppercase' }}>⛽ Dispensing Nozzles</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#713f12', marginTop: '2px' }}>{totalNozzlesCount} Nozzles</div>
          </div>
        </div>

        {/* INTERACTIVE NAVIGATION TABS */}
        <div style={{ background: '#fff', padding: '12px 28px', borderBottom: '2px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '15px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => { setActiveTab('fuel'); setSelectedUnit(''); setSelectedAsset(''); }}
              style={{
                padding: '9px 18px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: '700',
                border: 'none',
                cursor: 'pointer',
                background: activeTab === 'fuel' ? 'linear-gradient(135deg, #3b82f6, #1d4ed8)' : '#f1f5f9',
                color: activeTab === 'fuel' ? '#fff' : '#475569',
                boxShadow: activeTab === 'fuel' ? '0 2px 8px rgba(59, 130, 246, 0.3)' : 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <FuelPumpIcon /> Step 1: Units Level (Fuel Tab)
            </button>

            <button
              onClick={() => {
                if (!selectedUnit && availableUnits.length > 0) setSelectedUnit(availableUnits[0]);
                setActiveTab('units');
              }}
              style={{
                padding: '9px 18px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: '700',
                border: 'none',
                cursor: 'pointer',
                background: activeTab === 'units' ? 'linear-gradient(135deg, #10b981, #047857)' : '#f1f5f9',
                color: activeTab === 'units' ? '#fff' : '#475569',
                boxShadow: activeTab === 'units' ? '0 2px 8px rgba(16, 185, 129, 0.3)' : 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <UnitIcon /> Step 2: Assets Level {selectedUnit ? `(${selectedUnit})` : ''}
            </button>

            <button
              onClick={() => {
                if (!selectedUnit && availableUnits.length > 0) setSelectedUnit(availableUnits[0]);
                const uAssets = assetsByUnit[selectedUnit || availableUnits[0]] || [];
                if (!selectedAsset && uAssets.length > 0) setSelectedAsset(uAssets[0]);
                setActiveTab('assets');
              }}
              style={{
                padding: '9px 18px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: '700',
                border: 'none',
                cursor: 'pointer',
                background: activeTab === 'assets' ? 'linear-gradient(135deg, #8b5cf6, #6d28d9)' : '#f1f5f9',
                color: activeTab === 'assets' ? '#fff' : '#475569',
                boxShadow: activeTab === 'assets' ? '0 2px 8px rgba(139, 92, 246, 0.3)' : 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <AssetIcon /> Step 3: Fuel Station Outlets {selectedAsset ? `(${selectedAsset})` : ''}
            </button>
          </div>

          {/* Quick Unit Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ fontSize: '12px', fontWeight: '600', color: '#64748b' }}>Selected Unit:</label>
            <select
              value={selectedUnit}
              onChange={(e) => handleSelectUnit(e.target.value)}
              style={{
                padding: '7px 12px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '13px',
                background: '#fff',
                fontWeight: '600',
                color: '#1e293b'
              }}
            >
              <option value="">-- All Units --</option>
              {availableUnits.map(u => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
        </div>

        {/* MAIN BODY CONTENT */}
        <div className="drilldown-body" style={{ padding: '24px 28px', maxHeight: 'calc(88vh - 200px)', overflowY: 'auto' }}>
          
          {msg.text && (
            <div style={{
              padding: '10px 16px',
              borderRadius: '8px',
              marginBottom: '16px',
              fontSize: '13px',
              fontWeight: '600',
              background: msg.type === 'error' ? '#fee2e2' : '#dcfce7',
              color: msg.type === 'error' ? '#991b1b' : '#166534',
              border: `1px solid ${msg.type === 'error' ? '#fca5a5' : '#86efac'}`
            }}>
              {msg.text}
            </div>
          )}

          {/* LEVEL 1: FUEL TAB -> SHOW UNITS */}
          {activeTab === 'fuel' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: '700', color: '#0f172a', margin: 0 }}>
                    🏢 Fuel Stations — Units Directory
                  </h3>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0 0' }}>
                    Click on any Unit below to view its registered Assets.
                  </p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '20px' }}>
                {availableUnits.map((unitName) => {
                  const uAssets = assetsByUnit[unitName] || [];
                  const uStations = allFuelStations.filter(s => s.unitName === unitName);
                  const activeCount = uStations.filter(s => s.status === 'Active').length;
                  const nozzlesSum = uStations.reduce((a, s) => a + (Number(s.nozzlesCount) || 0), 0);

                  const tallyTxns = rawData.filter(r => r.u === unitName);
                  const totalCredit = tallyTxns.reduce((a, r) => a + (r.cr || 0), 0);
                  const totalDebit = tallyTxns.reduce((a, r) => a + (r.dr || 0), 0);

                  return (
                    <div
                      key={unitName}
                      onClick={() => handleSelectUnit(unitName)}
                      style={{
                        background: '#fff',
                        borderRadius: '12px',
                        padding: '20px',
                        border: '2px solid #e2e8f0',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
                        cursor: 'pointer',
                        transition: 'all 0.25s ease',
                        position: 'relative',
                        overflow: 'hidden'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = '#3b82f6';
                        e.currentTarget.style.transform = 'translateY(-3px)';
                        e.currentTarget.style.boxShadow = '0 10px 25px rgba(59, 130, 246, 0.15)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#e2e8f0';
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.04)';
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                        <div>
                          <span style={{ fontSize: '10px', fontWeight: '700', color: '#3b82f6', background: '#eff6ff', padding: '3px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>
                            OPERATIONAL UNIT
                          </span>
                          <h4 style={{ fontSize: '18px', fontWeight: '800', color: '#1e293b', margin: '6px 0 2px 0' }}>
                            {unitName}
                          </h4>
                        </div>
                        <span style={{ fontSize: '28px', background: '#f8fafc', padding: '8px 12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                          🏢
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '12px', background: '#f8fafc', borderRadius: '8px', marginBottom: '14px' }}>
                        <div>
                          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>Assets Count</div>
                          <div style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>{uAssets.length} Assets</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>Fuel Outlets</div>
                          <div style={{ fontSize: '16px', fontWeight: '700', color: '#2563eb' }}>{uStations.length} Stations</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>Total Revenue</div>
                          <div style={{ fontSize: '13px', fontWeight: '700', color: '#059669' }}>{fmtINR(totalCredit)}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>Total Expenditure</div>
                          <div style={{ fontSize: '13px', fontWeight: '700', color: '#dc2626' }}>{fmtINR(totalDebit)}</div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px dashed #e2e8f0' }}>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>
                          {uAssets.slice(0, 2).join(', ')}{uAssets.length > 2 ? ` +${uAssets.length - 2} more` : ''}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: '700', color: '#2563eb', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          View Assets ➔
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* LEVEL 2: CLICK ON UNITS -> SHOW ASSETS */}
          {activeTab === 'units' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      onClick={() => setActiveTab('fuel')}
                      style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      ← Back to Units
                    </button>
                    <h3 style={{ fontSize: '17px', fontWeight: '700', color: '#0f172a', margin: 0 }}>
                      🗺️ Assets in {selectedUnit || 'All Units'}
                    </h3>
                  </div>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0 0' }}>
                    Click on any Asset to see its registered fuel station types &amp; outlets.
                  </p>
                </div>

                <button
                  onClick={() => handleOpenAddForm(selectedUnit)}
                  style={{ background: '#059669', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                >
                  + Add Station to {selectedUnit}
                </button>
              </div>

              {(!assetsByUnit[selectedUnit] || assetsByUnit[selectedUnit].length === 0) ? (
                <div style={{ textAlign: 'center', padding: '40px', background: '#fff', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                  <div style={{ fontSize: '32px', marginBottom: '10px' }}>🗺️</div>
                  <h4 style={{ color: '#334155' }}>No Assets Found for {selectedUnit}</h4>
                  <p style={{ color: '#64748b', fontSize: '13px' }}>Click below to add a new fuel station asset for this unit.</p>
                  <button
                    onClick={() => handleOpenAddForm(selectedUnit)}
                    style={{ background: '#2563eb', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '6px', fontWeight: '600', cursor: 'pointer', marginTop: '10px' }}
                  >
                    + Add New Fuel Station Asset
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '20px' }}>
                  {assetsByUnit[selectedUnit].map((assetName) => {
                    const aStations = allFuelStations.filter(s => s.unitName === selectedUnit && s.assetName === assetName);
                    const typesPresent = [...new Set(aStations.map(s => s.stationType))];
                    const activeCount = aStations.filter(s => s.status === 'Active').length;

                    const assetTxns = rawData.filter(r => r.u === selectedUnit && (r.as === assetName || r.l === assetName));
                    const assetRev = assetTxns.reduce((a, r) => a + (r.cr || 0), 0);

                    return (
                      <div
                        key={assetName}
                        onClick={() => handleSelectAsset(assetName)}
                        style={{
                          background: '#fff',
                          borderRadius: '12px',
                          padding: '20px',
                          border: '2px solid #e2e8f0',
                          boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
                          cursor: 'pointer',
                          transition: 'all 0.25s ease'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.borderColor = '#10b981';
                          e.currentTarget.style.transform = 'translateY(-3px)';
                          e.currentTarget.style.boxShadow = '0 10px 25px rgba(16, 185, 129, 0.15)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.borderColor = '#e2e8f0';
                          e.currentTarget.style.transform = 'translateY(0)';
                          e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.04)';
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                          <div>
                            <span style={{ fontSize: '10px', fontWeight: '700', color: '#047857', background: '#dcfce7', padding: '3px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>
                              ASSET LOCATION
                            </span>
                            <h4 style={{ fontSize: '17px', fontWeight: '800', color: '#1e293b', margin: '6px 0 2px 0' }}>
                              {assetName}
                            </h4>
                            <div style={{ fontSize: '12px', color: '#64748b' }}>Unit: {selectedUnit}</div>
                          </div>
                          <span style={{ fontSize: '26px', background: '#f0fdf4', padding: '8px 12px', borderRadius: '10px', border: '1px solid #bbf7d0' }}>
                            🗺️
                          </span>
                        </div>

                        <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', marginBottom: '14px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Stations Present:</span>
                            <span style={{ fontSize: '14px', fontWeight: '800', color: '#047857' }}>{aStations.length} Outlets</span>
                          </div>

                          {assetRev > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                              <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Sales Revenue:</span>
                              <span style={{ fontSize: '13px', fontWeight: '700', color: '#2563eb' }}>{fmtINR(assetRev)}</span>
                            </div>
                          )}

                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                            {typesPresent.length > 0 ? (
                              typesPresent.map(t => (
                                <span key={t} style={{ fontSize: '10px', background: '#e0e7ff', color: '#3730a3', padding: '2px 8px', borderRadius: '4px', fontWeight: '600' }}>
                                  {t}
                                </span>
                              ))
                            ) : (
                              <span style={{ fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>No registered station types yet</span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px dashed #e2e8f0' }}>
                          <span style={{ fontSize: '12px', color: '#059669', fontWeight: '700' }}>
                            ● {activeCount} Active
                          </span>
                          <span style={{ fontSize: '13px', fontWeight: '700', color: '#059669', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            View Fuel Stations ➔
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* LEVEL 3: CLICK ON ASSETS -> SHOW ALL TYPE OF FUEL STATIONS PRESENT IN THAT ASSET */}
          {activeTab === 'assets' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      onClick={() => setActiveTab('units')}
                      style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      ← Back to Assets
                    </button>
                    <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                      ⛽ Fuel Station Types &amp; Outlets {selectedAsset ? `in "${selectedAsset}"` : ''}
                    </h3>
                  </div>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0 0' }}>
                    Viewing fuel station types and outlet details for {selectedUnit || 'selected unit'}{selectedAsset ? ` ➔ ${selectedAsset}` : ''}.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="🔍 Search station name, code, fuel type..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '13px',
                      width: '260px',
                      background: '#fff'
                    }}
                  />

                  <button
                    onClick={() => handleOpenAddForm(selectedUnit, selectedAsset)}
                    style={{
                      background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)',
                      color: '#fff',
                      border: 'none',
                      padding: '8px 16px',
                      borderRadius: '6px',
                      fontWeight: '700',
                      fontSize: '13px',
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(139, 92, 246, 0.3)',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    + Add Station Here
                  </button>
                </div>
              </div>

              {/* FUEL STATION TYPE FILTER PILLS */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px', background: '#fff', padding: '12px 16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '12px', fontWeight: '700', color: '#64748b', alignSelf: 'center', marginRight: '4px' }}>Filter Type:</span>
                {['All', 'RO', 'COCO', 'DOCO', 'DODO', 'EV Charging', 'CNG Station', 'Auto LPG'].map((type) => (
                  <button
                    key={type}
                    onClick={() => setTypeFilter(type)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '20px',
                      fontSize: '12px',
                      fontWeight: '600',
                      border: '1px solid',
                      borderColor: typeFilter === type ? '#7c3aed' : '#cbd5e1',
                      background: typeFilter === type ? '#7c3aed' : '#f8fafc',
                      color: typeFilter === type ? '#fff' : '#475569',
                      cursor: 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    {type}
                  </button>
                ))}
              </div>

              {/* FUEL STATIONS CARDS LIST */}
              {currentAssetStations.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', background: '#fff', borderRadius: '12px', border: '1px dashed #cbd5e1' }}>
                  <div style={{ fontSize: '36px', marginBottom: '10px' }}>⛽</div>
                  <h4 style={{ color: '#334155', fontSize: '16px', fontWeight: '700' }}>
                    No Fuel Stations Found
                  </h4>
                  <p style={{ color: '#64748b', fontSize: '13px' }}>
                    {searchQuery || typeFilter !== 'All' ? 'Try adjusting your search query or station type filter.' : 'No fuel stations registered yet for this asset.'}
                  </p>
                  <button
                    onClick={() => handleOpenAddForm(selectedUnit, selectedAsset)}
                    style={{ background: '#7c3aed', color: '#fff', border: 'none', padding: '9px 18px', borderRadius: '6px', fontWeight: '700', cursor: 'pointer', marginTop: '8px' }}
                  >
                    + Add New Fuel Station
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: '20px' }}>
                  {currentAssetStations.map((st) => {
                    const isEvOrCng = (st.stationType || '').includes('EV') || (st.stationType || '').includes('CNG');

                    return (
                      <div
                        key={st._id || st.id}
                        style={{
                          background: '#fff',
                          borderRadius: '12px',
                          padding: '20px',
                          border: '1px solid #e2e8f0',
                          boxShadow: '0 4px 15px rgba(0,0,0,0.05)',
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          justify: 'space-between'
                        }}
                      >
                        <div>
                          {/* TOP CARD HEADER */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                            <div>
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: '800',
                                  padding: '3px 8px',
                                  borderRadius: '4px',
                                  textTransform: 'uppercase',
                                  background: isEvOrCng ? '#fef3c7' : '#e0e7ff',
                                  color: isEvOrCng ? '#92400e' : '#3730a3'
                                }}>
                                  {st.stationType}
                                </span>

                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: '700',
                                  padding: '3px 8px',
                                  borderRadius: '4px',
                                  background: st.status === 'Active' ? '#f0fdf4' : '#fee2e2',
                                  color: st.status === 'Active' ? '#15803d' : '#991b1b',
                                  border: '1px solid #bbf7d0'
                                }}>
                                  ● {st.status || 'Active'}
                                </span>
                              </div>

                              <h4 style={{ fontSize: '17px', fontWeight: '800', color: '#0f172a', margin: '0 0 2px 0' }}>
                                {st.stationName}
                              </h4>
                              {st.stationCode && (
                                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b' }}>
                                  CODE: {st.stationCode}
                                </div>
                              )}
                            </div>

                            <span style={{ fontSize: '24px', background: '#f8fafc', padding: '6px 10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                              {isEvOrCng ? '⚡' : '⛽'}
                            </span>
                          </div>

                          {/* FINANCIAL METRICS */}
                          {st.totalTxns > 0 && (
                            <div style={{ background: 'linear-gradient(135deg, #f8fafc, #f1f5f9)', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', border: '1px solid #e2e8f0' }}>
                              <div style={{ fontSize: '10px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                                📊 Financial Metrics:
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                <div>
                                  <div style={{ fontSize: '10px', color: '#64748b' }}>Sales Revenue (Cr)</div>
                                  <div style={{ fontSize: '13px', fontWeight: '800', color: '#059669' }}>{fmtINR(st.totalCredit)}</div>
                                </div>
                                <div>
                                  <div style={{ fontSize: '10px', color: '#64748b' }}>Expenses (Dr)</div>
                                  <div style={{ fontSize: '13px', fontWeight: '800', color: '#dc2626' }}>{fmtINR(st.totalDebit)}</div>
                                </div>
                                <div>
                                  <div style={{ fontSize: '10px', color: '#64748b' }}>Vouchers Count</div>
                                  <div style={{ fontSize: '12px', fontWeight: '700', color: '#2563eb' }}>{st.totalTxns} Entries</div>
                                </div>
                                <div>
                                  <div style={{ fontSize: '10px', color: '#64748b' }}>Last Entry</div>
                                  <div style={{ fontSize: '12px', fontWeight: '700', color: '#475569' }}>{st.lastDate || 'N/A'}</div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* FUEL TYPES OFFERED */}
                          <div style={{ marginBottom: '12px' }}>
                            <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', marginBottom: '4px', textTransform: 'uppercase' }}>
                              Fuel Options Available:
                            </div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              {(st.fuelTypes || []).map(f => (
                                <span key={f} style={{
                                  fontSize: '11px',
                                  fontWeight: '600',
                                  background: f.includes('EV') ? '#fef9c3' : f.includes('CNG') ? '#ccfbf1' : '#f1f5f9',
                                  color: f.includes('EV') ? '#854d0e' : f.includes('CNG') ? '#115e59' : '#334155',
                                  padding: '2px 8px',
                                  borderRadius: '4px',
                                  border: '1px solid #cbd5e1'
                                }}>
                                  {f}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* METRICS GRID */}
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', marginBottom: '12px' }}>
                            <div>
                              <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '600' }}>Dispensing Pumps</div>
                              <div style={{ fontSize: '14px', fontWeight: '700', color: '#0f172a' }}>
                                ⛽ {st.nozzlesCount || 4} Nozzles
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '600' }}>Tank Capacity</div>
                              <div style={{ fontSize: '14px', fontWeight: '700', color: '#2563eb' }}>
                                🛢️ {Number(st.capacityLiters || 20000).toLocaleString()} L
                              </div>
                            </div>

                            {st.dealerName && (
                              <div style={{ gridColumn: 'span 2' }}>
                                <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '600' }}>Operator / Group</div>
                                <div style={{ fontSize: '12px', fontWeight: '600', color: '#334155' }}>
                                  {st.dealerName}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* ADDRESS & GEO LINK */}
                          {st.address && (
                            <div style={{ fontSize: '12px', color: '#475569', marginBottom: '12px', display: 'flex', alignItems: 'flex-start', gap: '4px' }}>
                              <span>📍</span>
                              <span>{st.address}</span>
                            </div>
                          )}
                        </div>

                        {/* CARD ACTION BUTTONS */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #f1f5f9', marginTop: '8px' }}>
                          <div>
                            {(st.latitude && st.longitude) ? (
                              <a
                                href={`https://www.google.com/maps?q=${st.latitude},${st.longitude}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ fontSize: '11px', color: '#2563eb', fontWeight: '700', textDecoration: 'none' }}
                              >
                                🗺️ View Location Map
                              </a>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#94a3b8' }}>Asset: {st.assetName}</span>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              onClick={() => handleOpenEditForm(st)}
                              style={{ background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', padding: '4px 10px', borderRadius: '4px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                            >
                              Edit Details
                            </button>
                            <button
                              onClick={() => handleDeleteStation(st._id || st.id)}
                              style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5', padding: '4px 10px', borderRadius: '4px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>

      </div>

      {/* FORM MODAL: ADD / EDIT FUEL STATION */}
      {showFormModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.6)',
          zIndex: 1200,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '20px'
        }}>
          <div style={{
            background: '#fff',
            borderRadius: '14px',
            width: '100%',
            maxWidth: '680px',
            maxHeight: '90vh',
            overflowY: 'auto',
            boxShadow: '0 20px 50px rgba(0,0,0,0.3)'
          }}>
            <div style={{ background: 'linear-gradient(135deg, #1e1b4b, #4338ca)', color: '#fff', padding: '16px 24px', borderRadius: '14px 14px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>
                {editStationId ? 'Edit Fuel Station Record' : 'Add New Fuel Station'}
              </h3>
              <button onClick={() => setShowFormModal(false)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '18px', cursor: 'pointer' }}>✕</button>
            </div>

            <form onSubmit={handleSaveStation} style={{ padding: '24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Unit Name *</label>
                  <select
                    value={formData.unitName}
                    onChange={(e) => {
                      const u = e.target.value;
                      const uAssets = assetsByUnit[u] || [];
                      setFormData(prev => ({ ...prev, unitName: u, assetName: uAssets[0] || '' }));
                    }}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                    required
                  >
                    {availableUnits.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Asset Location Name *</label>
                  <input
                    type="text"
                    value={formData.assetName}
                    onChange={(e) => setFormData(prev => ({ ...prev, assetName: e.target.value }))}
                    placeholder="e.g. Highway Station Asset"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Station Name *</label>
                  <input
                    type="text"
                    value={formData.stationName}
                    onChange={(e) => setFormData(prev => ({ ...prev, stationName: e.target.value }))}
                    placeholder="e.g. HPCL Highway Fuel Outlet #104"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                    required
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Station Code</label>
                  <input
                    type="text"
                    value={formData.stationCode}
                    onChange={(e) => setFormData(prev => ({ ...prev, stationCode: e.target.value }))}
                    placeholder="e.g. FS-HYD-04"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Station Type</label>
                  <select
                    value={formData.stationType}
                    onChange={(e) => setFormData(prev => ({ ...prev, stationType: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  >
                    {STATION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Operating Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  >
                    <option value="Active">Active / Operational</option>
                    <option value="Under Maintenance">Under Maintenance</option>
                    <option value="Upcoming">Upcoming / Construction</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '6px' }}>Fuel Types Offered</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px', background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  {FUEL_OPTIONS.map((fOpt) => {
                    const isChecked = (formData.fuelTypes || []).includes(fOpt);
                    return (
                      <label key={fOpt} style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setFormData(prev => ({ ...prev, fuelTypes: [...(prev.fuelTypes || []), fOpt] }));
                            } else {
                              setFormData(prev => ({ ...prev, fuelTypes: (prev.fuelTypes || []).filter(item => item !== fOpt) }));
                            }
                          }}
                        />
                        {fOpt}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Nozzles Count</label>
                  <input
                    type="number"
                    value={formData.nozzlesCount}
                    onChange={(e) => setFormData(prev => ({ ...prev, nozzlesCount: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Capacity (Liters)</label>
                  <input
                    type="number"
                    value={formData.capacityLiters}
                    onChange={(e) => setFormData(prev => ({ ...prev, capacityLiters: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Dealer / Group</label>
                  <input
                    type="text"
                    value={formData.dealerName}
                    onChange={(e) => setFormData(prev => ({ ...prev, dealerName: e.target.value }))}
                    placeholder="e.g. HPCL / DGP Bunk"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Latitude</label>
                  <input
                    type="text"
                    value={formData.latitude}
                    onChange={(e) => setFormData(prev => ({ ...prev, latitude: e.target.value }))}
                    placeholder="e.g. 17.3850"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Longitude</label>
                  <input
                    type="text"
                    value={formData.longitude}
                    onChange={(e) => setFormData(prev => ({ ...prev, longitude: e.target.value }))}
                    placeholder="e.g. 78.4867"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Address &amp; Location Notes</label>
                <textarea
                  rows={2}
                  value={formData.address}
                  onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))}
                  placeholder="Complete postal address or landmark details..."
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '9px 18px', borderRadius: '6px', fontWeight: '600', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{ background: '#4338ca', color: '#fff', border: 'none', padding: '9px 22px', borderRadius: '6px', fontWeight: '700', cursor: 'pointer' }}
                >
                  {saving ? 'Saving...' : 'Save Station'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
