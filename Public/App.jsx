import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';

import { useAuth } from './auth/AuthContext';

import Login from './pages/Login';

import Header from './components/Header';
import TallyBar from './components/TallyBar';
import Filters from './components/Filters';
import MonthRow from './components/MonthRow';
import FinancialCards from './components/FinancialCards';
import UnitReports from './components/UnitReports';
import ChartsSection from './components/ChartsSection';
import CashBankBalances from './components/CashBankBalances';
import UnitComparison from './components/UnitComparison';
import LedgerTable from './components/LedgerTable';
import DrilldownModal from './components/DrilldownModal';
import AssetMasterModal from './components/AssetMasterModal';
import UnitUserModal from './components/UnitUserModal';
import FuelStationsModal from './components/FuelStationsModal';
import { filterBalanceOB, isUnitMatch, isDistrictExpenseRecord } from './utils/balanceUtils';

function TallyDashboard() {
  const { user, token, logout } = useAuth();
  const isAdmin = user && (user.accountType === 'admin' || user.role === 'admin' || ['super_admin', 'admin'].includes(user.role));
  const isIndividualUnitUser = user && user.unitName && !isAdmin;

  const [assetMasterShow, setAssetMasterShow] = useState(false);
  const [unitModalShow, setUnitModalShow] = useState(false);
  const [fuelStationsShow, setFuelStationsShow] = useState(false);

  // Data State (Strictly dynamically populated from Tally DGPAPICollection)
  const [rawData, setRawData] = useState([]);
  const [openingBalances, setOpeningBalances] = useState([]);
  const [closingStock, setClosingStock] = useState([]);
  const [bankLedgers, setBankLedgers] = useState([]);
  const [bankODLedgers, setBankODLedgers] = useState([]);
  const [cashSubHeads, setCashSubHeads] = useState([]);

  // Server & Connection State
  const [liveConnected, setLiveConnected] = useState(false);
  const [tallyStatusText, setTallyStatusText] = useState('Connecting to Tally...');
  const [tallyCompany, setTallyCompany] = useState('');
  const [lastUpdated, setLastUpdated] = useState('');
  const [lastModTime, setLastModTime] = useState(0);

  // Filter States
  const [filterUnit, setFilterUnit] = useState(isIndividualUnitUser ? user.unitName : 'All');
  const [filterActivity, setFilterActivity] = useState('All');
  const [filterFrom, setFilterFrom] = useState('2025-04-01');
  const [filterTo, setFilterTo] = useState('2026-03-31');
  const [activeMonth, setActiveMonth] = useState(null);
  const [fySelect, setFySelect] = useState('2025-26');
  const hasInitialDatesSet = useRef(false);

  // Auto-sync filterUnit if unit user logs in
  useEffect(() => {
    if (isIndividualUnitUser && user?.unitName) {
      setFilterUnit(user.unitName);
    }
  }, [isIndividualUnitUser, user?.unitName]);

  // Chart & Comparison State
  const [chartPeriod, setChartPeriod] = useState('day');
  const [cmpUnit1, setCmpUnit1] = useState('');
  const [cmpUnit2, setCmpUnit2] = useState('');

  // Drilldown Modal State
  const [drilldownShow, setDrilldownShow] = useState(false);
  const [drilldownConfig, setDrilldownConfig] = useState(null);

  // Derived lists for dropdowns
  const units = useMemo(() => {
    const unitSet = new Set();
    (rawData || []).forEach(r => { if (r.u && String(r.u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") unitSet.add(String(r.u).trim()); });
    (openingBalances || []).forEach(ob => { if (ob.u && String(ob.u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") unitSet.add(String(ob.u).trim()); });
    (closingStock || []).forEach(cs => { if (cs.u && String(cs.u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") unitSet.add(String(cs.u).trim()); });
    return [...unitSet].sort();
  }, [rawData, openingBalances, closingStock]);

  const activities = useMemo(() => {
    const actSet = new Set();
    const sourceRows = filterUnit === 'All' ? (rawData || []) : (rawData || []).filter((r) => String(r.u || '').trim().toLowerCase() === filterUnit.trim().toLowerCase());
    sourceRows.forEach(r => { if (r.as) actSet.add(r.as); });
    const sourceOB = filterUnit === 'All' ? (openingBalances || []) : (openingBalances || []).filter((ob) => String(ob.u || '').trim().toLowerCase() === filterUnit.trim().toLowerCase());
    sourceOB.forEach(ob => { if (ob.as) actSet.add(ob.as); });
    const sourceCS = filterUnit === 'All' ? (closingStock || []) : (closingStock || []).filter((cs) => String(cs.u || '').trim().toLowerCase() === filterUnit.trim().toLowerCase());
    sourceCS.forEach(cs => { if (cs.as || cs.at) actSet.add(cs.as || cs.at); });
    return [...actSet].sort();
  }, [rawData, openingBalances, closingStock, filterUnit]);

  // Set initial unit comparison options when units load
  useEffect(() => {
    if (units.length > 0) {
      if (!cmpUnit1 || !units.includes(cmpUnit1)) setCmpUnit1(units[0]);
      if (!cmpUnit2 || !units.includes(cmpUnit2)) setCmpUnit2(units[1] || units[0]);
    }
  }, [units, cmpUnit1, cmpUnit2]);

  // Update Activity filter dropdown when filterUnit changes
  useEffect(() => {
    if (filterActivity !== 'All' && !activities.includes(filterActivity)) {
      setFilterActivity('All');
    }
  }, [activities, filterActivity]);

  // Server Polling Logic
  useEffect(() => {
    const LIVE_API = window.location.origin + '/api';
    let pollTimer = null;

    const checkServer = async () => {
      try {
        const res = await fetch(LIVE_API + '/status');
        if (!res.ok) return false;
        return await res.json();
      } catch (e) {
        return false;
      }
    };

    const fetchLiveData = async () => {
      try {
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(LIVE_API + '/data', { headers, signal: AbortSignal.timeout(30000) });
        if (res.status === 401) {
          console.warn("Unauthorized /api/data access - logging out user");
          logout();
          return null;
        }
        if (!res.ok) return null;
        return await res.json();
      } catch (e) {
        return null;
      }
    };

    const pollForChanges = async () => {
      const status = await checkServer();
      if (!status) {
        setLiveConnected(false);
        setTallyStatusText('Server disconnected');
        return;
      }

      if (!status.ready) {
        setLiveConnected(false);
        setTallyStatusText(status.message || 'Fetching values from Tally...');
        return;
      }

      setTallyCompany(status.tallyCompany || '');

      // Check if Root Tally is connected in real-time
      if (!status.connected) {
        setLiveConnected(false);
        setTallyStatusText(status.message || 'Root Tally is Offline');
        return;
      }

      if (status.modTime !== lastModTime || rawData.length === 0) {
        setTallyStatusText('Fetching values from Tally...');
        const liveData = await fetchLiveData();
        if (liveData) {
          const rowsList = Array.isArray(liveData.rows) ? liveData.rows : [];
          setRawData(rowsList);
          setLastModTime(liveData.modTime || status.modTime);
          if (liveData.openingBalances) setOpeningBalances(liveData.openingBalances);
          if (liveData.closingStock) setClosingStock(liveData.closingStock);
          if (liveData.meta) {
            if (liveData.meta.bankLedgers) setBankLedgers(liveData.meta.bankLedgers);
            if (liveData.meta.bankODLedgers) setBankODLedgers(liveData.meta.bankODLedgers);
            if (liveData.meta.cashSubHeads) setCashSubHeads(liveData.meta.cashSubHeads);
            if (
              !hasInitialDatesSet.current &&
              Array.isArray(liveData.meta.dateRange) &&
              liveData.meta.dateRange.length === 2 &&
              liveData.meta.dateRange[0] &&
              liveData.meta.dateRange[1]
            ) {
              setFilterFrom(liveData.meta.dateRange[0]);
              setFilterTo(liveData.meta.dateRange[1]);
              hasInitialDatesSet.current = true;
            }
          }
          setLastUpdated(new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }));
          setLiveConnected(true);
          setTallyStatusText('Live');
        }
      } else {
        setLiveConnected(true);
        setTallyStatusText('Live');
      }
    };

    pollForChanges();
    pollTimer = setInterval(pollForChanges, 3000);

    return () => {
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [lastModTime, token, logout, rawData.length]);

  const forceRefresh = async () => {
    const LIVE_API = window.location.origin + '/api';
    setLiveConnected(false);
    setTallyStatusText('Fetching values from Tally...');
    try {
      const res = await fetch(LIVE_API + '/refresh', {
        method: 'POST',
        signal: AbortSignal.timeout(60000)
      });
      if (res.ok) {
        setLastModTime(0);
      }
    } catch (e) {
      setTallyStatusText('Refresh failed: ' + e.message);
    }
  };

  // Filter Data calculation
  const getFilteredData = useCallback(() => {
    return rawData.filter((r) => {
      if (filterUnit !== 'All' && r.u !== filterUnit) return false;
      if (filterActivity !== 'All' && r.as !== filterActivity) return false;
      if (filterFrom && r.d && r.d < filterFrom) return false;
      if (filterTo && r.d && r.d > filterTo) return false;
      return true;
    });
  }, [rawData, filterUnit, filterActivity, filterFrom, filterTo]);

  const filteredData = useMemo(() => getFilteredData(), [getFilteredData]);

  // Compute effective opening balances
  const getEffectiveOB = useCallback(() => {
    let effOB = openingBalances.map((ob) => ({
      ...ob,
      obDr: ob.obDr || 0,
      obCr: ob.obCr || 0,
      mh: ob.mh || 'Current Assets',
      sh: ob.sh || 'General',
      lg: ob.lg || 'General Ledger'
    }));

    if (filterUnit !== 'All') effOB = effOB.filter((ob) => !ob.u || ob.u.trim().toLowerCase() === filterUnit.trim().toLowerCase());
    if (filterActivity !== 'All') effOB = effOB.filter((ob) => !ob.as || ob.as.trim().toLowerCase() === filterActivity.trim().toLowerCase());

    if (!filterFrom) return effOB;

    const preDateTxns = rawData.filter((r) => {
      if (filterUnit !== 'All' && r.u !== filterUnit) return false;
      if (filterActivity !== 'All' && r.as !== filterActivity) return false;
      return r.d && r.d < filterFrom;
    });

    const preMap = {};
    preDateTxns.forEach((r) => {
      const u = r.u || '';
      const c = r.c || '';
      const cat = r.cat || '';
      const sh = r.sh || 'General';
      const lg = r.lg || 'General Ledger';
      const as = r.as || '';
      const key = `${u}|${c}|${as}|${cat}|${sh}|${lg}`;
      if (!preMap[key]) preMap[key] = { dr: 0, cr: 0, u: r.u, c: r.c, cat: r.cat, mh: r.mh || 'Current Assets', sh, lg, as: r.as || '' };
      preMap[key].dr += r.dr;
      preMap[key].cr += r.cr;
    });

    const obMap = {};
    effOB.forEach((ob, i) => {
      const key = `${ob.u || ''}|${ob.c || ''}|${ob.as || ''}|${ob.cat || ''}|${ob.sh || 'General'}|${ob.lg || 'General Ledger'}`;
      obMap[key] = i;
    });

    Object.values(preMap).forEach((pre) => {
      const key = `${pre.u || ''}|${pre.c || ''}|${pre.as || ''}|${pre.cat || ''}|${pre.sh || 'General'}|${pre.lg || 'General Ledger'}`;
      if (obMap[key] !== undefined) {
        effOB[obMap[key]].obDr += pre.dr;
        effOB[obMap[key]].obCr += pre.cr;
      } else {
        effOB.push({ u: pre.u, c: pre.c, as: pre.as, mh: pre.mh || 'Current Assets', sh: pre.sh || 'General', lg: pre.lg || 'General Ledger', obDr: pre.dr, obCr: pre.cr, cat: pre.cat });
      }
    });

    return effOB;
  }, [openingBalances, rawData, filterUnit, filterActivity, filterFrom]);

  // Compute KPIs
  const computeKPIs = useCallback(
    (data, includeOB, customOB) => {
      let revIncome = 0, revExp = 0, distExp = 0, curAssetDr = 0, curAssetCr = 0, curLiabDr = 0, curLiabCr = 0;
      let capExpDr = 0, capExpCr = 0, capFundDr = 0, capFundCr = 0;

      const matchCategory = (item, targetCat) => {
        if (!item) return false;
        const c = (item.cat || '').toLowerCase().trim();
        const mh = (item.mh || '').toLowerCase().trim();
        const sh = (item.sh || '').toLowerCase().trim();
        const lg = (item.lg || '').toLowerCase().trim();
        // Classify based on Main Head (mh) and Sub Head (sh) only; lg is fallback if both heads are absent
        const comb = (mh || sh) ? `${c} ${mh} ${sh}`.trim() : `${c} ${lg}`.trim();
        const target = (targetCat || '').toLowerCase().trim();

        // 1. Direct match on item.cat
        if (c === target) return true;

        // 2. District Expenditure
        if (target === 'district expenditure' || target === 'dist expenditure' || target.includes('district') || target.includes('dist exp')) {
          return isDistrictExpenseRecord(item);
        }

        // 3. Revenue Income
        if (target === 'revenue income' || target === 'sales' || target.includes('income')) {
          if (c === 'district expenditure' || isDistrictExpenseRecord(item) || c === 'revenue expenditure') return false;
          return c === 'revenue income' || c.includes('revenue receipt') || c.includes('sales') || c.includes('income') ||
                 comb.includes('revenue income') || comb.includes('revenue receipt') || comb.includes('direct income') ||
                 comb.includes('indirect income') || comb.includes('sales account') || comb.includes('sales income');
        }

        // 4. Revenue Expenditure (exclude district, capital exp, assets, liabilities)
        if (target === 'revenue expenditure' || target.includes('revenue exp')) {
          if (c === 'district expenditure' || isDistrictExpenseRecord(item) || c === 'capital expenditure' || c === 'capital funds' || c === 'current assets' || c === 'current liabilities') {
            return false;
          }
          if (c.includes('district') || mh.includes('district')) return false;
          return c === 'revenue expenditure' || c.includes('revenue exp') || c.includes('expense') ||
                 comb.includes('revenue expenditure') || comb.includes('revenue exp') || comb.includes('indirect expense') ||
                 comb.includes('direct expense') || comb.includes('operating expense') || comb.includes('purchase account') ||
                 comb.includes('bank charge') || comb.includes('bank charges') || comb.includes('service charge');
        }

        // 5. Capital Expenditure (Fixed Assets)
        if (target === 'capital expenditure' || target.includes('fixed asset') || target.includes('cap exp')) {
          if (c === 'current assets' || c === 'current liabilities' || c === 'capital funds' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure' || isDistrictExpenseRecord(item)) {
            return false;
          }
          return c === 'capital expenditure' || c.includes('fixed asset') || c.includes('investment') ||
                 comb.includes('fixed asset') || comb.includes('capital expenditure') || comb.includes('capital exp') ||
                 comb.includes('investment') || comb.includes('investments');
        }

        // 6. Current Assets
        if (target === 'current assets') {
          if (c === 'capital expenditure' || c === 'capital funds' || c === 'current liabilities' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure' || isDistrictExpenseRecord(item)) {
            return false;
          }
          return c === 'current assets' || c.includes('current asset') ||
                 comb.includes('current asset') || comb.includes('bank account') || comb.includes('cash-in-hand') ||
                 comb.includes('sundry debtor') || comb.includes('deposits (asset)') || comb.includes('loans & advances') ||
                 comb.includes('stock');
        }

        // 7. Capital Funds
        if (target === 'capital funds') {
          if (c === 'current liabilities' || c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure' || isDistrictExpenseRecord(item)) {
            return false;
          }
          return c === 'capital funds' || c.includes('capital fund') ||
                 comb.includes('capital fund') || comb.includes('capital account') || comb.includes('reserve') ||
                 comb.includes('corpus') || comb.includes('welfare fund') || comb.includes('share capital');
        }

        // 8. Current Liabilities
        if (target === 'current liabilities') {
          if (c === 'capital funds' || c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure' || isDistrictExpenseRecord(item)) {
            return false;
          }
          return c === 'current liabilities' || c.includes('current liabilit') ||
                 comb.includes('current liabilit') || comb.includes('sundry creditor') || comb.includes('duties & taxes') ||
                 comb.includes('provisions') || comb.includes('provision') || comb.includes('short term');
        }

        return false;
      };

      data.forEach((r) => {
        const dr = r.dr || 0, cr = r.cr || 0;
        if (isDistrictExpenseRecord(r)) {
          const val = (dr !== 0 ? (dr - cr) : (cr - dr));
          distExp += (val !== 0 ? val : (dr || cr));
        } else if (matchCategory(r, 'revenue income')) {
          revIncome += (cr - dr);
        } else if (matchCategory(r, 'revenue expenditure')) {
          revExp += (dr - cr);
        } else if (matchCategory(r, 'current assets')) {
          curAssetDr += dr; curAssetCr += cr;
        } else if (matchCategory(r, 'current liabilities')) {
          curLiabDr += dr; curLiabCr += cr;
        } else if (matchCategory(r, 'capital expenditure')) {
          capExpDr += dr; capExpCr += cr;
        } else if (matchCategory(r, 'capital funds')) {
          capFundDr += dr; capFundCr += cr;
        }
      });

      if (includeOB !== false) {
        const effOB = customOB || getEffectiveOB();
        effOB.forEach((ob) => {
          const dr = ob.obDr || 0, cr = ob.obCr || 0;
          if (isDistrictExpenseRecord(ob)) {
            const val = (dr !== 0 ? (dr - cr) : (cr - dr));
            distExp += (val !== 0 ? val : (dr || cr));
          } else if (matchCategory(ob, 'revenue income')) {
            revIncome += (cr - dr);
          } else if (matchCategory(ob, 'revenue expenditure')) {
            revExp += (dr - cr);
          } else if (matchCategory(ob, 'current assets')) {
            curAssetDr += dr; curAssetCr += cr;
          } else if (matchCategory(ob, 'current liabilities')) {
            curLiabDr += dr; curLiabCr += cr;
          } else if (matchCategory(ob, 'capital expenditure')) {
            capExpDr += dr; capExpCr += cr;
          } else if (matchCategory(ob, 'capital funds')) {
            capFundDr += dr; capFundCr += cr;
          }
        });
      }

      const closingStockVal = (closingStock || []).reduce((acc, cs) => {
        const uName = (cs.u || cs.unitName || cs.c || '').trim();
        if (!isUnitMatch(uName, filterUnit)) return acc;
        if (filterActivity && filterActivity !== 'All') {
          const act = (cs.as || cs.at || cs.assetType || '').trim().toLowerCase();
          if (act && act !== filterActivity.trim().toLowerCase()) return acc;
        }
        const v = cs.val !== undefined ? cs.val : (cs.value || 0);
        return acc + (v || 0);
      }, 0);

      let openingStockVal = (closingStock || []).reduce((acc, cs) => {
        const uName = (cs.u || cs.unitName || cs.c || '').trim();
        if (!isUnitMatch(uName, filterUnit)) return acc;
        if (filterActivity && filterActivity !== 'All') {
          const act = (cs.as || cs.at || cs.assetType || '').trim().toLowerCase();
          if (act && act !== filterActivity.trim().toLowerCase()) return acc;
        }
        const v = cs.opVal !== undefined ? cs.opVal : ((cs.opQty || 0) * (cs.opRate || 0));
        return acc + (v || 0);
      }, 0);

      if (openingStockVal === 0) {
        const effOB = customOB || getEffectiveOB();
        openingStockVal = effOB.reduce((acc, ob) => {
          const uName = (ob.u || ob.unitName || ob.c || '').trim();
          if (!isUnitMatch(uName, filterUnit)) return acc;
          const sh = (ob.sh || '').toLowerCase();
          const mh = (ob.mh || '').toLowerCase();
          const lg = (ob.lg || '').toLowerCase();
          if (sh.includes('stock') || mh.includes('stock') || lg.includes('stock')) {
            return acc + ((ob.obDr || 0) - (ob.obCr || 0));
          }
          return acc;
        }, 0);
      }

      const netProfitBeforeDist = revIncome + closingStockVal - openingStockVal - revExp;
      const netProfitWithDist = revIncome + closingStockVal - openingStockVal - revExp - distExp;
      const netProfit = netProfitWithDist;

      const curAssetsBase = curAssetDr - curAssetCr;
      const curAssets = curAssetsBase + closingStockVal;
      const curAssetsWithStock = curAssets;
      const curLiab = curLiabCr - curLiabDr;
      const capExp = capExpDr - capExpCr;
      const capFunds = capFundCr - capFundDr;
      const netWorth = capExp + curAssets + closingStockVal - curLiab;
      const workingCapital = curAssets + closingStockVal - curLiab;

      return { revIncome, closingStockVal, openingStockVal, revExp, distExp, netProfitBeforeDist, netProfitWithDist, netProfit, curAssetsBase, curAssets, curAssetsWithStock, curLiab, capExp, capFunds, netWorth, workingCapital };
    },
    [getEffectiveOB, closingStock, filterUnit, filterActivity]
  );

  const kpis = useMemo(() => computeKPIs(filteredData), [computeKPIs, filteredData]);

  // Compute Unit KPIs for comparison
  const computeUnitKPIs = useCallback((data, unitName) => {
    const effOB = getEffectiveOB();
    const unitOB = unitName ? effOB.filter((ob) => (ob.u || ob.c || '').trim().toLowerCase() === unitName.trim().toLowerCase()) : effOB;
    return computeKPIs(data, true, unitOB);
  }, [computeKPIs, getEffectiveOB]);

  // Filter actions
  const handleFromDateChange = (val) => {
    hasInitialDatesSet.current = true;
    setFilterFrom(val);
    setActiveMonth(null);
  };

  const handleToDateChange = (val) => {
    hasInitialDatesSet.current = true;
    setFilterTo(val);
    setActiveMonth(null);
  };

  const handleResetFilters = () => {
    hasInitialDatesSet.current = true;
    setFilterUnit(isIndividualUnitUser ? user.unitName : 'All');
    setFilterActivity('All');
    const validDates = rawData.map(r => r.d).filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    if (validDates.length > 0) {
      setFilterFrom(validDates[0]);
      setFilterTo(validDates[validDates.length - 1]);
    } else {
      setFilterFrom('2025-04-01');
      setFilterTo('2026-03-31');
    }
    setActiveMonth(null);
  };

  const handlePrevDay = () => {
    hasInitialDatesSet.current = true;
    setActiveMonth(null);
    const f = new Date(filterFrom);
    const t = new Date(filterTo);
    f.setDate(f.getDate() - 1);
    t.setDate(t.getDate() - 1);
    setFilterFrom(f.toISOString().slice(0, 10));
    setFilterTo(t.toISOString().slice(0, 10));
  };

  const handleNextDay = () => {
    hasInitialDatesSet.current = true;
    setActiveMonth(null);
    const f = new Date(filterFrom);
    const t = new Date(filterTo);
    f.setDate(f.getDate() + 1);
    t.setDate(t.getDate() + 1);
    setFilterFrom(f.toISOString().slice(0, 10));
    setFilterTo(t.toISOString().slice(0, 10));
  };

  const handleSetMonth = (m) => {
    hasInitialDatesSet.current = true;
    setActiveMonth(m);
    const parts = fySelect.split('-');
    const startYear = parseInt(parts[0]);
    const year = m >= 4 ? startYear : startYear + 1;
    const lastDay = new Date(year, m, 0).getDate();
    const from = year + '-' + String(m).padStart(2, '0') + '-01';
    const to = year + '-' + String(m).padStart(2, '0') + '-' + String(lastDay).padStart(2, '0');
    setFilterFrom(from);
    setFilterTo(to);
  };

  const handleSetFY = (fy) => {
    hasInitialDatesSet.current = true;
    setFySelect(fy);
    setActiveMonth(null);
    const parts = fy.split('-');
    const startYear = parseInt(parts[0]);
    setFilterFrom(startYear + '-04-01');
    setFilterTo(startYear + 1 + '-03-31');
  };

  // Balance Card OB getter
  const getBalTypeOB = useCallback(
    (balType) => {
      const effOB = getEffectiveOB();
      return filterBalanceOB(effOB, balType, bankLedgers, cashSubHeads, bankODLedgers);
    },
    [getEffectiveOB, bankLedgers, cashSubHeads, bankODLedgers]
  );

  const handleOpenDrilldown = (category) => {
    setDrilldownConfig({ type: 'category', category });
    setDrilldownShow(true);
  };

  const handleOpenBalanceDrilldown = (balType) => {
    setDrilldownConfig({ type: 'balance', balType });
    setDrilldownShow(true);
  };

  const handleOpenUnitReport = (reportType) => {
    setDrilldownConfig({ type: 'unitReport', reportType });
    setDrilldownShow(true);
  };

  const handleOpenAuditModule = () => {
    setDrilldownConfig({ type: 'audit' });
    setDrilldownShow(true);
  };

  return (
    <div>
      <Header
        lastUpdated={lastUpdated}
        connected={liveConnected}
        onOpenAssetMaster={() => setAssetMasterShow(true)}
        onOpenUnitModal={() => setUnitModalShow(true)}
      />

      <TallyBar
        connected={liveConnected}
        statusText={tallyStatusText}
        txCount={rawData ? rawData.length : 0}
        onForceRefresh={forceRefresh}
      />

      <Filters
        units={units}
        activities={activities}
        filterUnit={filterUnit}
        setFilterUnit={setFilterUnit}
        filterActivity={filterActivity}
        setFilterActivity={setFilterActivity}
        filterFrom={filterFrom}
        setFilterFrom={handleFromDateChange}
        filterTo={filterTo}
        setFilterTo={handleToDateChange}
        onReset={handleResetFilters}
        onPrevDay={handlePrevDay}
        onNextDay={handleNextDay}
        user={user}
      />

      <MonthRow
        activeMonth={activeMonth}
        fySelect={fySelect}
        onSetMonth={handleSetMonth}
        onSetFY={handleSetFY}
      />

      <div className="container">
        <FinancialCards kpis={kpis} onOpenDrilldown={handleOpenDrilldown} />

        <UnitReports
          onOpenUnitReport={handleOpenUnitReport}
          onOpenAuditModule={handleOpenAuditModule}
          onOpenAssetMaster={() => setAssetMasterShow(true)}
          onOpenUnitModal={() => setUnitModalShow(true)}
          onOpenFuelStations={() => setFuelStationsShow(true)}
          isAdmin={isAdmin}
        />

        <ChartsSection
          filteredData={filteredData}
          chartPeriod={chartPeriod}
          setChartPeriod={setChartPeriod}
          cashSubHeads={cashSubHeads}
          bankLedgers={bankLedgers}
        />

        <CashBankBalances
          filteredData={filteredData}
          cashSubHeads={cashSubHeads}
          bankLedgers={bankLedgers}
          bankODLedgers={bankODLedgers}
          getBalTypeOB={getBalTypeOB}
          openingBalances={openingBalances}
          closingStock={closingStock}
          filterUnit={filterUnit}
          filterActivity={filterActivity}
          onOpenBalanceDrilldown={handleOpenBalanceDrilldown}
        />

        {!isIndividualUnitUser && (
          <UnitComparison
            rawData={rawData}
            units={units}
            cmpUnit1={cmpUnit1}
            setCmpUnit1={setCmpUnit1}
            cmpUnit2={cmpUnit2}
            setCmpUnit2={setCmpUnit2}
            filterFrom={filterFrom}
            filterTo={filterTo}
            computeUnitKPIs={computeUnitKPIs}
          />
        )}

        <LedgerTable filteredData={filteredData} />
      </div>

      <DrilldownModal
        show={drilldownShow}
        onClose={() => setDrilldownShow(false)}
        drilldownConfig={drilldownConfig}
        getFilteredData={getFilteredData}
        getEffectiveOB={getEffectiveOB}
        computeKPIs={computeKPIs}
        rawData={rawData}
        openingBalances={openingBalances}
        closingStock={closingStock}
        bankLedgers={bankLedgers}
        bankODLedgers={bankODLedgers}
        cashSubHeads={cashSubHeads}
        units={units}
      />

      <AssetMasterModal
        show={assetMasterShow}
        onClose={() => setAssetMasterShow(false)}
        units={units}
        rawData={rawData}
      />

      <FuelStationsModal
        show={fuelStationsShow}
        onClose={() => setFuelStationsShow(false)}
        units={units}
        rawData={rawData}
      />

      <UnitUserModal
        isOpen={unitModalShow}
        onClose={() => setUnitModalShow(false)}
      />
    </div>
  );
}

export default function App() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return <Login />;
  }

  return <TallyDashboard />;
}
