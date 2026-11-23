import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { fmtINR, formatDate, fmtQty, fmtRate, cleanUom, cleanText } from '../utils/formatters';
import { compareValues, safeSort } from '../utils/sortUtils';
import { filterBalanceData, filterBalanceOB, isUnitMatch, isAssetMatch, isDistrictExpenseRecord } from '../utils/balanceUtils';

export default function DrilldownModal({
  show,
  onClose,
  drilldownConfig,
  getFilteredData,
  getEffectiveOB,
  computeKPIs,
  rawData,
  openingBalances,
  closingStock = [],
  bankLedgers = [],
  bankODLedgers = [],
  cashSubHeads = [],
  units = []
}) {
  const [accountSearch, setAccountSearch] = useState('');
  const [history, setHistory] = useState([]);
  const [currentView, setCurrentView] = useState(drilldownConfig);

  // Modal sorting states
  const [sortCol, setSortCol] = useState(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [miniTableSort, setMiniTableSort] = useState({});

  // Audit local states
  const [auditSubView, setAuditSubView] = useState(null); // null | 'bank' | 'sales' | 'purchase' | 'cash' | 'tds' | 'stock' | 'distexp'
  const [auditPartyView, setAuditPartyView] = useState(null); // null | { auditType, partyName }
  const [auditUploadedData, setAuditUploadedData] = useState(null);
  const [auditBankSelect, setAuditBankSelect] = useState('');
  const [auditBankMonth, setAuditBankMonth] = useState(null); // null (12-month summary) | 1..12 (month number)
  const [monthlyBankBalances, setMonthlyBankBalances] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_bank_monthly_balances');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('dgp_bank_monthly_balances', JSON.stringify(monthlyBankBalances));
    } catch (e) { }
  }, [monthlyBankBalances]);

  const [auditFilter, setAuditFilter] = useState('all');
  const [bankDetailTab, setBankDetailTab] = useState('matched'); // 'matched' | 'unmatched' | 'difference'
  const [unmatchedSubTab, setUnmatchedSubTab] = useState('all'); // 'all' | 'book' | 'stmt'
  // Bank OD manual balances & custom unit management
  const [manualODBalances, setManualODBalances] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_manual_od_balances');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [showAddUnit, setShowAddUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');

  const handleODBalanceChange = (unitName, value) => {
    setManualODBalances(prev => {
      const updated = { ...prev, [unitName]: value };
      try {
        localStorage.setItem('dgp_manual_od_balances', JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  };
  const [cashVerificationData, setCashVerificationData] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_cash_verification_data');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [cashEditingDate, setCashEditingDate] = useState(null);
  const [cashInputVal, setCashInputVal] = useState('');
  const [cashExpandedDate, setCashExpandedDate] = useState(null);
  // Cash drill-down: Date → Unit → Asset → Vouchers
  const [cashDrillUnit, setCashDrillUnit] = useState(null);   // selected unit for a date
  const [cashDrillAsset, setCashDrillAsset] = useState(null); // selected asset for a unit
  // per-day asset-level match results: { dateStr: { unitKey: { assetKey: { status, manualAmount, diff, expectedAmount } | 'matched' | 'not_matched' } } }
  const [cashAssetMatchData, setCashAssetMatchData] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_cash_asset_match_data');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [assetManualAmounts, setAssetManualAmounts] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_cash_asset_manual_amounts');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [voucherManualAmounts, setVoucherManualAmounts] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_cash_voucher_manual_amounts');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [voucherMatchData, setVoucherMatchData] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_cash_voucher_match_data');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [purchaseVerifyData, setPurchaseVerifyData] = useState({}); // {partyName: {idx: {status, remark}}}
  const [distExpVerifyData, setDistExpVerifyData] = useState({});
  const [auditVerifyReportFilter, setAuditVerifyReportFilter] = useState(null); // {auditType, filterStatus}
  const [auditParty, setAuditParty] = useState(null);
  // Stock In / Stock Out Interactive States
  const [stockActiveTab, setStockActiveTab] = useState('all'); // 'all' | 'in' | 'out'
  const [stockInEntries, setStockInEntries] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_stock_in_entries');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [stockOutEntries, setStockOutEntries] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_stock_out_entries');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [stockVerificationData, setStockVerificationData] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_stock_verification_data');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [stockEditingItem, setStockEditingItem] = useState(null);
  const [stockInputQty, setStockInputQty] = useState('');
  const [stockInputVal, setStockInputVal] = useState('');
  const [stockAuditFilter, setStockAuditFilter] = useState('all'); // 'all' | 'verified' | 'discrepancy' | 'pending'

  const [stockInForm, setStockInForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    partyName: '',
    gstNo: '',
    invoiceNo: '',
    itemName: 'Petrol (MS)',
    qty: '',
    rate: '',
    val: ''
  });
  const [stockOutForm, setStockOutForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    partyName: '',
    gstNo: '',
    invoiceNo: '',
    itemName: 'Petrol (MS)',
    qty: '',
    rate: '',
    val: ''
  });
  const [stockSearchText, setStockSearchText] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('dgp_stock_in_entries', JSON.stringify(stockInEntries));
    } catch (e) { }
  }, [stockInEntries]);

  useEffect(() => {
    try {
      localStorage.setItem('dgp_stock_out_entries', JSON.stringify(stockOutEntries));
    } catch (e) { }
  }, [stockOutEntries]);

  useEffect(() => {
    try {
      localStorage.setItem('dgp_stock_verification_data', JSON.stringify(stockVerificationData));
    } catch (e) { }
  }, [stockVerificationData]);

  useEffect(() => {
    try {
      localStorage.setItem('dgp_cash_verification_data', JSON.stringify(cashVerificationData));
    } catch (e) { }
  }, [cashVerificationData]);

  useEffect(() => {
    try {
      localStorage.setItem('dgp_cash_asset_match_data', JSON.stringify(cashAssetMatchData));
    } catch (e) { }
  }, [cashAssetMatchData]);

  useEffect(() => {
    try {
      localStorage.setItem('dgp_cash_asset_manual_amounts', JSON.stringify(assetManualAmounts));
    } catch (e) { }
  }, [assetManualAmounts]);

  useEffect(() => {
    try {
      localStorage.setItem('dgp_cash_voucher_manual_amounts', JSON.stringify(voucherManualAmounts));
    } catch (e) { }
  }, [voucherManualAmounts]);

  useEffect(() => {
    try {
      localStorage.setItem('dgp_cash_voucher_match_data', JSON.stringify(voucherMatchData));
    } catch (e) { }
  }, [voucherMatchData]);

  useEffect(() => {
    setCurrentView(drilldownConfig);
    setHistory([]);
    setAccountSearch('');
    setSortCol(null);
    setSortAsc(true);
    setAuditSubView(drilldownConfig?.type === 'audit' ? (drilldownConfig.auditType || null) : null);
    setAuditBankMonth(null);
    setAuditUploadedData(null);
    setAuditPartyView(null);
    setAuditVerifyReportFilter(null);
  }, [drilldownConfig]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!show) return;
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Backspace') {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        if (auditBankMonth) {
          setAuditBankMonth(null);
          return;
        }
        if (auditPartyView) {
          setAuditPartyView(null);
          return;
        }
        if (auditVerifyReportFilter) {
          setAuditVerifyReportFilter(null);
          return;
        }
        if (auditSubView) {
          setAuditSubView(null);
          return;
        }
        if (history.length > 0) {
          const prev = history[history.length - 1];
          setHistory(history.slice(0, -1));
          setCurrentView(prev);
          setSortCol(null);
          setSortAsc(true);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [show, history, onClose, auditSubView, auditBankMonth, auditPartyView, auditVerifyReportFilter]);

  if (!show || !currentView) return null;

  const pushState = (newView) => {
    setHistory([...history, currentView]);
    setCurrentView(newView);
    setAccountSearch('');
    setSortCol(null);
    setSortAsc(true);
  };

  const handleSort = (col, defaultAsc = true) => {
    if (sortCol === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(col);
      setSortAsc(defaultAsc);
    }
  };

  const getSortClass = (col) => {
    if (sortCol === col) {
      return sortAsc ? 'sort-asc' : 'sort-desc';
    }
    return '';
  };

  const applySort = (rows, defaultCol, defaultAsc = true, numericCols = [], dateCols = []) => {
    const activeCol = sortCol || defaultCol;
    const activeAsc = sortCol !== null ? sortAsc : defaultAsc;
    return safeSort(rows, activeCol, activeAsc, numericCols, dateCols);
  };

  const data = getFilteredData ? getFilteredData() : [];

  // ===== EXPORT UTILITIES (Exact implementation from app.js) =====
  const exportTableToExcel = (tableEl, filename) => {
    const XLSXLib = window.XLSX || XLSX;
    const ddBody = document.querySelector('.drilldown-body') || document.getElementById('ddBody');
    const tables = ddBody ? ddBody.querySelectorAll('table') : [];
    const safeFilename = (filename || 'Report').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim();

    if (tables.length <= 1) {
      const targetTable = tableEl || (tables.length === 1 ? tables[0] : document.querySelector('.drilldown-body table') || document.querySelector('table'));
      if (!targetTable) {
        alert('No table data found to export');
        return;
      }
      const wb = XLSXLib.utils.table_to_book(targetTable, { sheet: "Report" });
      XLSXLib.writeFile(wb, `${safeFilename}.xlsx`);
    } else {
      const wb = XLSXLib.utils.book_new();
      tables.forEach(function (t, i) {
        const heading = t.previousElementSibling || t.closest('div')?.querySelector('h3') || t.parentElement?.previousElementSibling;
        let sheetName = heading && heading.textContent
          ? heading.textContent.replace(/[→\/\*\?\[\]:]/g, '').trim().substring(0, 31)
          : 'Sheet' + (i + 1);
        if (!sheetName) sheetName = 'Sheet' + (i + 1);
        const ws = XLSXLib.utils.table_to_sheet(t);
        XLSXLib.utils.book_append_sheet(wb, ws, sheetName);
      });
      XLSXLib.writeFile(wb, `${safeFilename}.xlsx`);
    }
  };

  const exportTableToPDF = (titleText, tableEl) => {
    const ddBody = document.querySelector('.drilldown-body') || document.getElementById('ddBody');
    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('Please allow popups for PDF export.');
      return;
    }
    printWin.document.write('<html><head><title>' + (titleText || 'Report') + '</title>');
    printWin.document.write(
      '<style>' +
      'body{font-family:Arial,sans-serif;padding:20px;color:#1e293b;background:#fff}' +
      'h2{font-family:Arial,sans-serif;text-align:center;margin-bottom:15px;color:#0f172a}' +
      'table{width:100%;border-collapse:collapse;font-family:Arial,sans-serif;margin-bottom:15px}' +
      'th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:12px}' +
      'th{background:#f1f5f9;font-weight:bold;color:#334155}' +
      '.dd-bal-positive,.pos{color:#059669;font-weight:bold}' +
      '.dd-bal-negative,.neg{color:#dc2626;font-weight:bold}' +
      '.dd-summary{display:flex;gap:10px;margin-bottom:15px;flex-wrap:wrap}' +
      '.dd-summary-card{border:1px solid #e2e8f0;padding:10px;text-align:center;border-radius:6px;flex:1;min-width:150px;background:#f8fafc}' +
      '.dd-sum-label,.label{font-size:11px;font-weight:bold;color:#64748b;text-transform:uppercase}' +
      '.dd-sum-val,.value{font-size:18px;font-weight:bold;margin-top:4px}' +
      'h3{font-family:Arial,sans-serif;margin:15px 0 8px;font-size:14px;color:#334155}' +
      'div[style*="grid"]{display:flex!important;gap:15px;flex-wrap:wrap}' +
      'div[style*="grid"] > div{flex:1!important;min-width:260px}' +
      'div[style*="display:flex"]{display:flex!important;gap:20px}' +
      'div[style*="flex:1"]{flex:1!important}' +
      'button,input,select,.dd-search,.dd-back-btn{display:none!important}' +
      '@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;padding:0}@page{margin:12mm;size:landscape}}' +
      '</style>'
    );
    printWin.document.write('</head><body>');
    printWin.document.write('<h2>' + (titleText || 'Report') + '</h2>');
    if (ddBody) {
      const clone = ddBody.cloneNode(true);
      const btns = clone.querySelectorAll('button, input, select, .dd-search, .dd-back-btn');
      btns.forEach(function (b) {
        if (b.parentElement) b.parentElement.removeChild(b);
      });
      printWin.document.write(clone.innerHTML);
    }
    printWin.document.write('</body></html>');
    printWin.document.close();
    printWin.focus();
    setTimeout(function () {
      printWin.print();
      printWin.close();
    }, 400);
  };

  const printReport = (titleText) => {
    const ddBody = document.querySelector('.drilldown-body') || document.getElementById('ddBody');
    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('Please allow popups for printing.');
      return;
    }
    printWin.document.write('<html><head><title>' + (titleText || 'Report') + '</title>');
    printWin.document.write(
      '<style>' +
      'body{font-family:Arial,sans-serif;padding:20px;color:#1e293b;background:#fff}' +
      'h2{font-family:Arial,sans-serif;text-align:center;margin-bottom:15px;color:#0f172a}' +
      'table{width:100%;border-collapse:collapse;font-family:Arial,sans-serif;margin-bottom:15px}' +
      'th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:12px}' +
      'th{background:#f1f5f9;font-weight:bold;color:#334155}' +
      '.dd-bal-positive,.pos{color:#059669;font-weight:bold}' +
      '.dd-bal-negative,.neg{color:#dc2626;font-weight:bold}' +
      '.dd-summary{display:flex;gap:10px;margin-bottom:15px;flex-wrap:wrap}' +
      '.dd-summary-card{border:1px solid #e2e8f0;padding:10px;text-align:center;border-radius:6px;flex:1;min-width:150px;background:#f8fafc}' +
      '.dd-sum-label,.label{font-size:11px;font-weight:bold;color:#64748b;text-transform:uppercase}' +
      '.dd-sum-val,.value{font-size:18px;font-weight:bold;margin-top:4px}' +
      'h3{font-family:Arial,sans-serif;margin:15px 0 8px;font-size:14px;color:#334155}' +
      'div[style*="grid"]{display:flex!important;gap:15px;flex-wrap:wrap}' +
      'div[style*="grid"] > div{flex:1!important;min-width:260px}' +
      'div[style*="display:flex"]{display:flex!important;gap:20px}' +
      'div[style*="flex:1"]{flex:1!important}' +
      'button,input,select,.dd-search,.dd-back-btn{display:none!important}' +
      '@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;padding:0}@page{margin:12mm;size:landscape}}' +
      '</style>'
    );
    printWin.document.write('</head><body>');
    printWin.document.write('<h2>' + (titleText || 'Report') + '</h2>');
    if (ddBody) {
      const clone = ddBody.cloneNode(true);
      const btns = clone.querySelectorAll('button, input, select, .dd-search, .dd-back-btn');
      btns.forEach(function (b) {
        if (b.parentElement) b.parentElement.removeChild(b);
      });
      printWin.document.write(clone.innerHTML);
    }
    printWin.document.write('</body></html>');
    printWin.document.close();
    printWin.focus();
    setTimeout(function () {
      printWin.print();
      printWin.close();
    }, 400);
  };

  const renderExportToolbar = (title, tableId) => (
    <div style={{ display: 'flex', gap: '8px', marginBottom: '15px', flexWrap: 'wrap' }}>
      <button
        onClick={() => exportTableToExcel(tableId ? document.getElementById(tableId) : null, title)}
        style={{
          padding: '6px 14px',
          background: '#10b981',
          color: '#fff',
          border: 'none',
          borderRadius: '6px',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px'
        }}
      >
        📥 Excel
      </button>
      <button
        onClick={() => exportTableToPDF(title, tableId ? document.getElementById(tableId) : null)}
        style={{
          padding: '6px 14px',
          background: '#ef4444',
          color: '#fff',
          border: 'none',
          borderRadius: '6px',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px'
        }}
      >
        📄 PDF
      </button>
      <button
        onClick={() => printReport(title)}
        style={{
          padding: '6px 14px',
          background: '#3b82f6',
          color: '#fff',
          border: 'none',
          borderRadius: '6px',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px'
        }}
      >
        🖨️ Print
      </button>
    </div>
  );

  // Helper for cash, bank & stock detection directly from Tally record properties
  // cashSubHeads = server-confirmed cash sub-heads from meta.cashSubHeads
  const getBalTypeData = (type) => filterBalanceData(data, type, bankLedgers, cashSubHeads, bankODLedgers);
  const getBalTypeOB = (type) => filterBalanceOB(getEffectiveOB ? getEffectiveOB() : [], type, bankLedgers, cashSubHeads, bankODLedgers);


  // Helper: compute Unit KPIs
  const computeUnitKPIs = (unitData, unitName, assetName) => {
    const effOB = getEffectiveOB ? getEffectiveOB() : [];
    let filteredOB = unitName ? effOB.filter((ob) => (ob.u || ob.c || '').trim() === unitName.trim()) : effOB;
    if (assetName) filteredOB = filteredOB.filter((ob) => !ob.as || (ob.as || 'General') === assetName);
    const k = computeKPIs ? computeKPIs(unitData, true, filteredOB) : { revIncome: 0, revExp: 0, distExp: 0, netProfit: 0, curAssets: 0, curLiab: 0, capExp: 0, capFunds: 0, netWorth: 0, workingCapital: 0 };

    if (unitName || assetName) {
      const uStock = (closingStock || []).filter((cs) => {
        const u = (cs.u || cs.unitName || cs.c || '').trim();
        if (unitName && !isUnitMatch(u, unitName)) return false;
        if (assetName && assetName !== 'All') {
          const act = (cs.as || cs.at || cs.assetType || '').trim().toLowerCase();
          if (act && act !== assetName.trim().toLowerCase()) return false;
        }
        return true;
      });

      const csVal = uStock.reduce((acc, cs) => acc + (cs.val !== undefined ? cs.val : (cs.value || 0)), 0);
      let opVal = uStock.reduce((acc, cs) => acc + (cs.opVal !== undefined ? cs.opVal : ((cs.opQty || 0) * (cs.opRate || 0))), 0);
      if (opVal === 0) {
        opVal = filteredOB.reduce((acc, ob) => {
          const sh = (ob.sh || '').toLowerCase();
          const mh = (ob.mh || '').toLowerCase();
          const lg = (ob.lg || '').toLowerCase();
          if (sh.includes('stock') || mh.includes('stock') || lg.includes('stock')) {
            return acc + ((ob.obDr || 0) - (ob.obCr || 0));
          }
          return acc;
        }, 0);
      }

      const revInc = k.revIncome || 0;
      const rExp = k.revExp || 0;
      const dExp = k.distExp || 0;
      const npBefore = revInc + csVal - opVal - rExp;
      const npWith = revInc + csVal - opVal - rExp - dExp;
      const curAssetsBase = k.curAssetsBase !== undefined ? k.curAssetsBase : (k.curAssets - (k.closingStockVal || 0));
      const curAssets = curAssetsBase + csVal;
      const curLiab = k.curLiab || 0;
      const capExp = k.capExp || 0;
      const capFunds = k.capFunds || 0;
      const netWorth = capExp + curAssets + csVal - curLiab;
      const workingCapital = curAssets + csVal - curLiab;

      return {
        ...k,
        curAssetsBase,
        curAssets,
        curAssetsWithStock: curAssetsBase + csVal,
        curLiab,
        capExp,
        capFunds,
        closingStockVal: csVal,
        openingStockVal: opVal,
        netProfitBeforeDist: npBefore,
        netProfitWithDist: npWith,
        netProfit: npWith,
        netWorth,
        workingCapital
      };
    }
    return k;
  };

  // =========================================================================
  // MAIN RENDER CONTENT ROUTER
  // =========================================================================
  const renderContent = () => {
    const { type, category, subHead, ledger, reportType, balType, unit, asset, ledgerName, account, cat } = currentView;

    // -----------------------------------------------------------------------
    // VIEW 1: CASH / BANK / STOCK BALANCES DRILLDOWN (4-LEVEL HIERARCHY)
    // -----------------------------------------------------------------------

    // Level 1: Unit-Wise Balance Summary
    if (type === 'balance' || type === 'stock') {
      const activeBalType = type === 'stock' ? 'stock' : balType;
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', bankod: 'Bank OD', stock: 'Stock in Hand' };
      const icons = { cash: '💵', bank: '🏦', bankod: '💳', stock: '📦' };

      // ==========================================
      // SPECIALIZED STOCK DRILLDOWN (LEVEL 1)
      // ==========================================
      if (activeBalType === 'stock') {
        const unitsStockMap = {};
        const allKnownUnits = new Set();
        (rawData || []).forEach((r) => { if (r.u && String(r.u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") allKnownUnits.add(String(r.u).trim()); });
        (data || []).forEach((r) => { if (r.u && String(r.u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") allKnownUnits.add(String(r.u).trim()); });
        (closingStock || []).forEach((cs) => { if (cs.u && String(cs.u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") allKnownUnits.add(String(cs.u).trim()); });
        (openingBalances || []).forEach((ob) => { if (ob.u && String(ob.u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") allKnownUnits.add(String(ob.u).trim()); });

        allKnownUnits.forEach((uName) => {
          unitsStockMap[uName] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(), uoms: new Set() };
        });

        (closingStock || []).forEach((cs) => {
          const uKey = (cs.u || cs.c || 'General').trim();
          if (!unitsStockMap[uKey]) unitsStockMap[uKey] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(), uoms: new Set() };
          unitsStockMap[uKey].opQty += (cs.opQty || 0);
          unitsStockMap[uKey].opVal += (cs.opVal || 0);
          unitsStockMap[uKey].qty += (cs.qty || 0);
          const stockVal = cs.val !== undefined ? cs.val : (cs.value || 0);
          unitsStockMap[uKey].val += stockVal;
          if (cs.lg) unitsStockMap[uKey].items.add(cs.lg);
          if (cs.unit) {
            const cu = cleanUom(cs.unit);
            if (cu) unitsStockMap[uKey].uoms.add(cu);
          }
        });

        const relevantData = getBalTypeData('stock');
        const typeOBs = getBalTypeOB('stock');
        relevantData.forEach((r) => {
          const uKey = (r.u || r.c || 'General').trim();
          if (!unitsStockMap[uKey]) unitsStockMap[uKey] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(), uoms: new Set() };
          if (unitsStockMap[uKey].val === 0 && (r.dr || r.cr)) {
            unitsStockMap[uKey].val += (r.dr - r.cr);
          }
          if (r.lg) unitsStockMap[uKey].items.add(r.lg);
        });
        typeOBs.forEach((ob) => {
          const uKey = (ob.u || ob.c || 'General').trim();
          if (!unitsStockMap[uKey]) unitsStockMap[uKey] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(), uoms: new Set() };
          if (unitsStockMap[uKey].opVal === 0 && (ob.obDr || ob.obCr)) {
            unitsStockMap[uKey].opVal += ((ob.obDr || 0) - (ob.obCr || 0));
          }
          if (ob.lg) unitsStockMap[uKey].items.add(ob.lg);
        });

        let totalVal = 0, totalQty = 0, totalOpVal = 0, totalOpQty = 0;
        Object.values(unitsStockMap).forEach((u) => {
          totalVal += u.val;
          totalQty += u.qty;
          totalOpVal += u.opVal;
          totalOpQty += u.opQty;
        });
        const totalAvgRate = totalQty > 0 ? (totalVal / totalQty) : 0;
        const totalOpAvgRate = totalOpQty > 0 ? (totalOpVal / totalOpQty) : 0;

        const unitRows = Object.entries(unitsStockMap).map(([uName, u]) => {
          const opRate = u.opQty > 0 ? (u.opVal / u.opQty) : 0;
          const avgRate = u.qty > 0 ? (u.val / u.qty) : 0;
          const uomStr = Array.from(u.uoms).map(cleanUom).filter(Boolean).join(', ');
          return {
            name: uName,
            opQty: u.opQty,
            opRate: opRate,
            opVal: u.opVal,
            qty: u.qty,
            rate: avgRate,
            val: u.val,
            uom: uomStr,
            itemCount: u.items.size
          };
        });

        const filteredRows = applySort(
          unitRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
          'val',
          false,
          ['opQty', 'opRate', 'opVal', 'qty', 'rate', 'val', 'itemCount']
        );

        return (
          <div>
            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Opening Stock</div>
                <div className={`dd-sum-val ${totalOpVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ color: '#475569' }}>
                  {fmtINR(totalOpVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Opening Stock Qty</div>
                <div className="dd-sum-val" style={{ color: '#475569' }}>
                  {totalOpQty !== 0 ? fmtQty(totalOpQty) : '-'}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Value</div>
                <div className={`dd-sum-val ${totalVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '20px' }}>
                  {fmtINR(totalVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Qty</div>
                <div className="dd-sum-val" style={{ color: totalQty >= 0 ? '#059669' : '#dc2626' }}>
                  {totalQty !== 0 ? fmtQty(totalQty) : '-'}
                </div>
              </div>
            </div>

            {renderExportToolbar('Stock in Hand - Unit Wise', 'ddBalUnitTable')}

            <input
              type="text"
              className="dd-search"
              placeholder="Search units..."
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
            />

            <div className="dd-row-count">{filteredRows.length} units listed</div>

            <div className="dd-table-container">
              <table className="dd-account-table" id="ddBalUnitTable">
                <thead>
                  <tr>
                    <th onClick={() => handleSort('name')} className={getSortClass('name')}>Unit Name</th>
                    <th onClick={() => handleSort('opQty', false)} className={getSortClass('opQty')} style={{ textAlign: 'right' }}>Opening Stock Qty</th>
                    <th onClick={() => handleSort('opRate', false)} className={getSortClass('opRate')} style={{ textAlign: 'right' }}>Opening Rate (₹)</th>
                    <th onClick={() => handleSort('opVal', false)} className={getSortClass('opVal')} style={{ textAlign: 'right' }}>Opening Value (₹)</th>
                    <th onClick={() => handleSort('qty', false)} className={getSortClass('qty')} style={{ textAlign: 'right' }}>Closing Stock Qty</th>
                    <th onClick={() => handleSort('rate', false)} className={getSortClass('rate')} style={{ textAlign: 'right' }}>Closing Rate (₹)</th>
                    <th onClick={() => handleSort('val', false)} className={getSortClass('val')} style={{ textAlign: 'right' }}>Closing Value (₹)</th>
                    <th onClick={() => handleSort('itemCount', false)} className={getSortClass('itemCount')} style={{ textAlign: 'center' }}>Stock Items</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r, idx) => (
                    <tr key={idx} onClick={() => pushState({ type: 'balUnitAssets', balType: 'stock', unit: r.name })}>
                      <td className="acct-name">{r.name} →</td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: '#475569' }}>
                        {fmtQty(r.opQty, r.uom)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: '#6366f1' }}>
                        {fmtRate(r.opRate)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }} className={r.opVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(r.opVal)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: r.qty >= 0 ? '#059669' : '#dc2626' }}>
                        {fmtQty(r.qty, r.uom)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: '#6366f1' }}>
                        {fmtRate(r.rate)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.val >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(r.val)}
                      </td>
                      <td style={{ textAlign: 'center' }}>{r.itemCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      // CASH & BANK (LEVEL 1)
      const relevantData = getBalTypeData(balType);
      const typeOBs = getBalTypeOB(balType);
      const unitsMap = {};

      const allKnownUnits = new Set(units && units.length > 0 ? units : []);
      (rawData || []).forEach((r) => {
        const u = String(r.u || r.c || '').trim();
        if (u && u.toUpperCase() !== 'CITY POLICE SERVICE STATION') allKnownUnits.add(u);
      });
      (data || []).forEach((r) => {
        const u = String(r.u || r.c || '').trim();
        if (u && u.toUpperCase() !== 'CITY POLICE SERVICE STATION') allKnownUnits.add(u);
      });
      (openingBalances || []).forEach((ob) => {
        const u = String(ob.u || ob.c || '').trim();
        if (u && u.toUpperCase() !== 'CITY POLICE SERVICE STATION') allKnownUnits.add(u);
      });
      (closingStock || []).forEach((cs) => {
        const u = String(cs.u || cs.c || '').trim();
        if (u && u.toUpperCase() !== 'CITY POLICE SERVICE STATION') allKnownUnits.add(u);
      });
      if (allKnownUnits.size === 0) {
        [
          'Ananthapuramu', 'Chittoor', 'East Godavari', 'Guntur Urban', 'Guntur Rural',
          'Kadapa', 'Krishna', 'Kurnool', 'Nellore', 'Prakasam', 'Srikakulam',
          'Visakhapatnam City', 'Visakhapatnam Rural', 'Vizianagaram', 'West Godavari',
          'Tirupati Urban', 'Vijayawada City'
        ].forEach((u) => allKnownUnits.add(u));
      }

      relevantData.forEach((r) => {
        const rawU = (r.u || r.c || 'General').trim();
        let targetUnit = rawU;
        for (const known of allKnownUnits) {
          if (isUnitMatch(rawU, known)) {
            targetUnit = known;
            break;
          }
        }
        if (!unitsMap[targetUnit]) unitsMap[targetUnit] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        unitsMap[targetUnit].dr += (r.dr || 0);
        unitsMap[targetUnit].cr += (r.cr || 0);
        unitsMap[targetUnit].accts.add(r.lg || r.sh || 'General Ledger');
      });

      typeOBs.forEach((ob) => {
        const rawU = (ob.u || ob.c || 'General').trim();
        let targetUnit = rawU;
        for (const known of allKnownUnits) {
          if (isUnitMatch(rawU, known)) {
            targetUnit = known;
            break;
          }
        }
        if (!unitsMap[targetUnit]) unitsMap[targetUnit] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        unitsMap[targetUnit].obDr += (ob.obDr || 0);
        unitsMap[targetUnit].obCr += (ob.obCr || 0);
        unitsMap[targetUnit].accts.add(ob.lg || ob.sh || 'General Ledger');
      });

      if (balType === 'bankod') {
        Object.keys(manualODBalances).forEach(uName => {
          if (!unitsMap[uName]) {
            unitsMap[uName] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
          }
        });
      }

      let totalDr = 0, totalCr = 0, totalOB = 0, totalManualOD = 0, totalClosingBal = 0, totalAvailedBal = 0;

      const unitRows = Object.entries(unitsMap).map(([uName, u]) => {
        const ob = (u.obDr || 0) - (u.obCr || 0);
        const dr = u.dr || 0;
        const cr = u.cr || 0;
        const closingBal = ob + dr - cr;
        const manualODRaw = manualODBalances[uName];
        const odBal = manualODRaw !== undefined && manualODRaw !== '' ? parseFloat(manualODRaw) || 0 : 0;
        const availedBal = odBal - closingBal;

        totalOB += ob;
        totalDr += dr;
        totalCr += cr;
        totalClosingBal += closingBal;
        totalManualOD += odBal;
        totalAvailedBal += availedBal;

        return {
          name: uName,
          odBal,
          ob,
          dr,
          cr,
          bal: closingBal,
          availedBal,
          acctCount: u.accts.size
        };
      });

      const filteredRows = applySort(
        unitRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
        'bal',
        false,
        ['odBal', 'dr', 'cr', 'ob', 'bal', 'availedBal', 'acctCount']
      );
      const title = titles[balType] || 'Balance Summary';

      return (
        <div>
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">{icons[balType]} {title}</div>
              <div className={`dd-sum-val ${totalClosingBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '24px' }}>
                {fmtINR(totalClosingBal)}
              </div>
            </div>
            {balType === 'bankod' && (
              <div className="dd-summary-card" style={{ border: '1.5px solid #bfdbfe', background: '#eff6ff' }}>
                <div className="dd-sum-label" style={{ color: '#1d4ed8', fontWeight: 700 }}>💳 Total OD Balance</div>
                <div className="dd-sum-val" style={{ color: '#1d4ed8' }}>{fmtINR(totalManualOD)}</div>
              </div>
            )}
            {balType === 'bankod' && (
              <div className="dd-summary-card" style={{ border: '1.5px solid #bbf7d0', background: '#f0fdf4' }}>
                <div className="dd-sum-label" style={{ color: '#15803d', fontWeight: 700 }}>📊 Total Availed Balance</div>
                <div className={`dd-sum-val ${totalAvailedBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ color: totalAvailedBal >= 0 ? '#15803d' : '#dc2626' }}>
                  {fmtINR(totalAvailedBal)}
                </div>
              </div>
            )}
            <div className="dd-summary-card">
              <div className="dd-sum-label">Opening Balance</div>
              <div className={`dd-sum-val ${totalOB >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(totalOB)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Inflow (Debit)</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalDr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Outflow (Credit)</div>
              <div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalCr)}</div>
            </div>
          </div>

          {renderExportToolbar(title + ' - Unit Wise', 'ddBalUnitTable')}

          {balType === 'bankod' && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '12px' }}>
              <button
                type="button"
                className="dd-back-btn"
                style={{ margin: 0, padding: '5px 12px', fontSize: '12px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer' }}
                onClick={() => setShowAddUnit(!showAddUnit)}
              >
                {showAddUnit ? '✕ Cancel' : '➕ Add Custom Unit'}
              </button>
              {showAddUnit && (
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Enter unit name..."
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    style={{ padding: '5px 10px', fontSize: '12px', borderRadius: '6px', border: '1.5px solid #cbd5e1', outline: 'none' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newUnitName.trim()) {
                        handleODBalanceChange(newUnitName.trim(), '0');
                        setNewUnitName('');
                        setShowAddUnit(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    style={{ padding: '5px 12px', fontSize: '12px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}
                    onClick={() => {
                      if (newUnitName.trim()) {
                        handleODBalanceChange(newUnitName.trim(), '0');
                        setNewUnitName('');
                        setShowAddUnit(false);
                      }
                    }}
                  >
                    Save Unit
                  </button>
                </div>
              )}
            </div>
          )}

          <input
            type="text"
            className="dd-search"
            placeholder="Search units..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-row-count">{filteredRows.length} units listed</div>

          <div className="dd-table-container">
            <table className="dd-account-table" id="ddBalUnitTable">
              <thead>
                <tr>
                  <th onClick={() => handleSort('name')} className={getSortClass('name')}>Unit Name</th>
                  {balType === 'bankod' && (
                    <th onClick={() => handleSort('odBal', false)} className={getSortClass('odBal')} style={{ textAlign: 'right' }}>OD Balance (₹)</th>
                  )}
                  <th onClick={() => handleSort('ob', false)} className={getSortClass('ob')} style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                  <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Total Inflow (₹)</th>
                  <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Total Outflow (₹)</th>
                  <th onClick={() => handleSort('bal', false)} className={getSortClass('bal')} style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
                  {balType === 'bankod' && (
                    <th onClick={() => handleSort('availedBal', false)} className={getSortClass('availedBal')} style={{ textAlign: 'right' }}>Availed Balance (₹)</th>
                  )}
                  <th onClick={() => handleSort('acctCount', false)} className={getSortClass('acctCount')} style={{ textAlign: 'center' }}>Accounts</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, idx) => (
                  <tr
                    key={idx}
                    onClick={() =>
                      pushState(
                        balType === 'bankod'
                          ? { type: 'balAssetAccounts', balType, unit: r.name, asset: 'General' }
                          : { type: 'balUnitAssets', balType, unit: r.name }
                      )
                    }
                  >
                    <td className="acct-name">{r.name} →</td>
                    {balType === 'bankod' && (
                      <td style={{ textAlign: 'right', padding: '4px 8px' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                          <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>₹</span>
                          <input
                            type="number"
                            step="any"
                            placeholder="0.00"
                            value={manualODBalances[r.name] !== undefined ? manualODBalances[r.name] : ''}
                            onChange={(e) => handleODBalanceChange(r.name, e.target.value)}
                            style={{
                              width: '120px',
                              padding: '5px 8px',
                              fontSize: '12px',
                              fontWeight: 600,
                              textAlign: 'right',
                              border: '1.5px solid #cbd5e1',
                              borderRadius: '6px',
                              outline: 'none',
                              color: (parseFloat(manualODBalances[r.name]) || 0) < 0 ? '#dc2626' : '#0f172a',
                              background: '#fff'
                            }}
                            onFocus={(e) => { e.target.style.borderColor = '#3b82f6'; e.target.style.boxShadow = '0 0 0 2px rgba(59,130,246,0.15)'; }}
                            onBlur={(e) => { e.target.style.borderColor = '#cbd5e1'; e.target.style.boxShadow = 'none'; }}
                          />
                        </div>
                      </td>
                    )}
                    <td style={{ textAlign: 'right', fontWeight: 600 }} className={r.ob >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(r.ob || 0)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(r.bal)}
                    </td>
                    {balType === 'bankod' && (
                      <td style={{ textAlign: 'right', fontWeight: 700, color: r.availedBal >= 0 ? '#2563eb' : '#dc2626' }}>
                        {fmtINR(r.availedBal)}
                      </td>
                    )}
                    <td style={{ textAlign: 'center' }}>{r.acctCount}</td>
                  </tr>
                ))}
              </tbody>
              {filteredRows.length > 0 && (
                <tfoot>
                  <tr style={{ background: '#f8fafc', fontWeight: 700, borderTop: '2px solid #cbd5e1' }}>
                    <td style={{ padding: '8px 12px' }}>Total ({filteredRows.length} Units)</td>
                    {balType === 'bankod' && (
                      <td style={{ textAlign: 'right', padding: '8px 12px', color: '#1d4ed8' }}>{fmtINR(totalManualOD)}</td>
                    )}
                    <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700 }} className={totalOB >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(totalOB)}
                    </td>
                    <td style={{ textAlign: 'right', padding: '8px 12px', color: '#059669' }}>{fmtINR(totalDr)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 12px', color: '#dc2626' }}>{fmtINR(totalCr)}</td>
                    <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700 }} className={totalClosingBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(totalClosingBal)}
                    </td>
                    {balType === 'bankod' && (
                      <td style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700, color: totalAvailedBal >= 0 ? '#2563eb' : '#dc2626' }}>
                        {fmtINR(totalAvailedBal)}
                      </td>
                    )}
                    <td style={{ textAlign: 'center', padding: '8px 12px' }}>-</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      );
    }

    // Level 2: Asset Breakdown within a Unit
    if (type === 'balUnitAssets') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', bankod: 'Bank OD', stock: 'Stock in Hand' };
      const icons = { cash: '💵', bank: '🏦', bankod: '💳', stock: '📦' };

      // ==========================================
      // SPECIALIZED STOCK DRILLDOWN (LEVEL 2)
      // ==========================================
      if (balType === 'stock') {
        const unitCS = (closingStock || []).filter((cs) => isUnitMatch(cs.u || cs.c, unit));
        const assetsMap = {};

        unitCS.forEach((cs) => {
          const aKey = cs.as || cs.at || cs.sh || 'Stock & Inventory';
          if (!assetsMap[aKey]) assetsMap[aKey] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(), uoms: new Set() };
          assetsMap[aKey].opQty += (cs.opQty || 0);
          assetsMap[aKey].opVal += (cs.opVal || 0);
          assetsMap[aKey].qty += (cs.qty || 0);
          const stockVal = cs.val !== undefined ? cs.val : (cs.value || 0);
          assetsMap[aKey].val += stockVal;
          if (cs.lg) assetsMap[aKey].items.add(cs.lg);
          if (cs.unit) {
            const cu = cleanUom(cs.unit);
            if (cu) assetsMap[aKey].uoms.add(cu);
          }
        });

        if (unitCS.length === 0) {
          const relevantData = getBalTypeData('stock').filter((r) => isUnitMatch(r.u || r.c, unit));
          const typeOBs = getBalTypeOB('stock').filter((ob) => isUnitMatch(ob.u || ob.c, unit));

          relevantData.forEach((r) => {
            const aKey = r.as || r.at || 'Stock & Inventory';
            if (!assetsMap[aKey]) assetsMap[aKey] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(), uoms: new Set() };
            if (assetsMap[aKey].val === 0 && (r.dr || r.cr)) {
              assetsMap[aKey].val += (r.dr - r.cr);
            }
            if (r.lg) assetsMap[aKey].items.add(r.lg);
          });

          typeOBs.forEach((ob) => {
            const aKey = ob.as || ob.at || 'Stock & Inventory';
            if (!assetsMap[aKey]) assetsMap[aKey] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(), uoms: new Set() };
            if (assetsMap[aKey].opVal === 0 && (ob.obDr || ob.obCr)) {
              assetsMap[aKey].opVal += ((ob.obDr || 0) - (ob.obCr || 0));
            }
            if (ob.lg) assetsMap[aKey].items.add(ob.lg);
          });
        }

        if (Object.keys(assetsMap).length === 0) {
          assetsMap['Stock & Inventory'] = { opQty: 0, opVal: 0, qty: 0, val: 0, items: new Set(['Stock Account']), uoms: new Set() };
        }

        let totalUnitVal = 0, totalUnitQty = 0, totalUnitOpVal = 0, totalUnitOpQty = 0;
        Object.values(assetsMap).forEach((a) => {
          totalUnitVal += a.val;
          totalUnitQty += a.qty;
          totalUnitOpVal += a.opVal;
          totalUnitOpQty += a.opQty;
        });
        const unitAvgRate = totalUnitQty > 0 ? (totalUnitVal / totalUnitQty) : 0;
        const unitOpAvgRate = totalUnitOpQty > 0 ? (totalUnitOpVal / totalUnitOpQty) : 0;

        const assetRows = Object.entries(assetsMap).map(([aName, a]) => {
          const opRate = a.opQty > 0 ? (a.opVal / a.opQty) : 0;
          const avgRate = a.qty > 0 ? (a.val / a.qty) : 0;
          const uomStr = Array.from(a.uoms).map(cleanUom).filter(Boolean).join(', ');
          return {
            name: aName,
            opQty: a.opQty,
            opRate: opRate,
            opVal: a.opVal,
            qty: a.qty,
            rate: avgRate,
            val: a.val,
            uom: uomStr,
            itemCount: a.items.size
          };
        });

        const filteredRows = applySort(
          assetRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
          'val',
          false,
          ['opQty', 'opRate', 'opVal', 'qty', 'rate', 'val', 'itemCount']
        );

        return (
          <div>
            <button className="dd-back-btn" onClick={() => pushState({ type: 'balance', balType: 'stock' })}>
              ← Back to Units
            </button>

            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Opening Stock</div>
                <div className={`dd-sum-val ${totalUnitOpVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ color: '#475569' }}>
                  {fmtINR(totalUnitOpVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Opening Stock Qty</div>
                <div className="dd-sum-val" style={{ color: '#475569' }}>
                  {totalUnitOpQty !== 0 ? fmtQty(totalUnitOpQty) : '-'}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Value</div>
                <div className={`dd-sum-val ${totalUnitVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '20px' }}>
                  {fmtINR(totalUnitVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Qty</div>
                <div className="dd-sum-val" style={{ color: totalUnitQty >= 0 ? '#059669' : '#dc2626' }}>
                  {totalUnitQty !== 0 ? fmtQty(totalUnitQty) : '-'}
                </div>
              </div>
            </div>

            {renderExportToolbar(`Stock in Hand - ${unit} Assets`, 'ddBalAssetTable')}

            <input
              type="text"
              className="dd-search"
              placeholder="Search assets..."
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
            />

            <div className="dd-row-count">{filteredRows.length} assets listed</div>

            <div className="dd-table-container">
              <table className="dd-account-table" id="ddBalAssetTable">
                <thead>
                  <tr>
                    <th onClick={() => handleSort('name')} className={getSortClass('name')}>Asset Name</th>
                    <th onClick={() => handleSort('opQty', false)} className={getSortClass('opQty')} style={{ textAlign: 'right' }}>Opening Stock Qty</th>
                    <th onClick={() => handleSort('opRate', false)} className={getSortClass('opRate')} style={{ textAlign: 'right' }}>Opening Rate (₹)</th>
                    <th onClick={() => handleSort('opVal', false)} className={getSortClass('opVal')} style={{ textAlign: 'right' }}>Opening Value (₹)</th>
                    <th onClick={() => handleSort('qty', false)} className={getSortClass('qty')} style={{ textAlign: 'right' }}>Closing Stock Qty</th>
                    <th onClick={() => handleSort('rate', false)} className={getSortClass('rate')} style={{ textAlign: 'right' }}>Closing Rate (₹)</th>
                    <th onClick={() => handleSort('val', false)} className={getSortClass('val')} style={{ textAlign: 'right' }}>Closing Value (₹)</th>
                    <th onClick={() => handleSort('itemCount', false)} className={getSortClass('itemCount')} style={{ textAlign: 'center' }}>Stock Items</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r, idx) => (
                    <tr key={idx} onClick={() => pushState({ type: 'balAssetAccounts', balType: 'stock', unit, asset: r.name })}>
                      <td className="acct-name">{r.name} →</td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: '#475569' }}>
                        {fmtQty(r.opQty, r.uom)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: '#6366f1' }}>
                        {fmtRate(r.opRate)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }} className={r.opVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(r.opVal)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: r.qty >= 0 ? '#059669' : '#dc2626' }}>
                        {fmtQty(r.qty, r.uom)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: '#6366f1' }}>
                        {fmtRate(r.rate)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.val >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(r.val)}
                      </td>
                      <td style={{ textAlign: 'center' }}>{r.itemCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      // CASH & BANK (LEVEL 2)
      const relevantData = getBalTypeData(balType).filter((r) => (r.u || r.c || 'General').trim().toLowerCase() === (unit || '').trim().toLowerCase());
      const typeOBs = getBalTypeOB(balType).filter((ob) => (ob.u || ob.c || 'General').trim().toLowerCase() === (unit || '').trim().toLowerCase());

      const assetsMap = {};
      relevantData.forEach((r) => {
        const aKey = r.as || r.at || 'General';
        if (!assetsMap[aKey]) assetsMap[aKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        assetsMap[aKey].dr += r.dr;
        assetsMap[aKey].cr += r.cr;
        assetsMap[aKey].accts.add(r.lg || r.sh || 'General Ledger');
      });

      typeOBs.forEach((ob) => {
        const aKey = ob.as || ob.at || 'General';
        if (!assetsMap[aKey]) assetsMap[aKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        assetsMap[aKey].obDr += ob.obDr || 0;
        assetsMap[aKey].obCr += ob.obCr || 0;
        assetsMap[aKey].accts.add(ob.lg || ob.sh || 'General Ledger');
      });

      let totalDr = 0, totalCr = 0, totalOB = 0;
      relevantData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      Object.values(assetsMap).forEach((a) => { totalOB += (a.obDr - a.obCr); });
      const netBal = totalOB + totalDr - totalCr;

      const assetRows = Object.entries(assetsMap).map(([aName, a]) => {
        const ob = a.obDr - a.obCr;
        return { name: aName, dr: a.dr, cr: a.cr, ob, bal: ob + a.dr - a.cr, acctCount: a.accts.size };
      });

      const filteredRows = applySort(
        assetRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
        'bal',
        false,
        ['dr', 'cr', 'ob', 'bal', 'acctCount']
      );

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState({ type: 'balance', balType })}>
            ← Back to Units
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Unit</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{unit}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Inflow</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalDr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Outflow</div>
              <div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalCr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Closing Balance</div>
              <div className={`dd-sum-val ${netBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                {fmtINR(netBal)}
              </div>
            </div>
          </div>

          {renderExportToolbar(`${titles[balType]} - ${unit} Assets`, 'ddBalAssetTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search assets..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-table-container">
            <table className="dd-account-table" id="ddBalAssetTable">
              <thead>
                <tr>
                  <th onClick={() => handleSort('name')} className={getSortClass('name')}>Asset Name</th>
                  <th onClick={() => handleSort('ob', false)} className={getSortClass('ob')} style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                  <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Inflow (₹)</th>
                  <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Outflow (₹)</th>
                  <th onClick={() => handleSort('bal', false)} className={getSortClass('bal')} style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
                  <th onClick={() => handleSort('acctCount', false)} className={getSortClass('acctCount')} style={{ textAlign: 'center' }}>Accounts</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, idx) => (
                  <tr key={idx} onClick={() => pushState({ type: 'balAssetAccounts', balType, unit, asset: r.name })}>
                    <td className="acct-name">{r.name} →</td>
                    <td style={{ textAlign: 'right' }} className={r.ob >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(r.ob || 0)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(r.bal)}
                    </td>
                    <td style={{ textAlign: 'center' }}>{r.acctCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // Level 3: Accounts List for a Unit + Asset
    if (type === 'balAssetAccounts') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', bankod: 'Bank OD', stock: 'Stock in Hand' };

      // ==========================================
      // SPECIALIZED STOCK DRILLDOWN (LEVEL 3)
      // ==========================================
      if (balType === 'stock') {
        const unitCS = (closingStock || []).filter((cs) => {
          const uMatch = isUnitMatch(cs.u || cs.c, unit);
          const aKey = cs.as || cs.at || cs.sh || 'Stock & Inventory';
          const aMatch = aKey.trim().toLowerCase() === (asset || '').trim().toLowerCase() || (asset || '').toLowerCase() === 'all' || (asset || '').toLowerCase() === 'general' || (asset || '').toLowerCase() === 'stock & inventory';
          return uMatch && (aMatch || !asset);
        });

        const itemsMap = {};
        unitCS.forEach((cs) => {
          const lgKey = cleanText(cs.lg || 'Stock Item');
          if (!itemsMap[lgKey]) {
            itemsMap[lgKey] = {
              name: lgKey,
              opQty: 0,
              opRate: cs.opRate || 0,
              opVal: 0,
              qty: 0,
              rate: cs.rate || 0,
              val: 0,
              uom: cs.unit || '',
              location: cleanText(cs.l || ''),
              group: cleanText(cs.sh || cs.mh || ''),
              count: 0
            };
          }
          itemsMap[lgKey].opQty += (cs.opQty || 0);
          itemsMap[lgKey].opVal += (cs.opVal || 0);
          itemsMap[lgKey].qty += (cs.qty || 0);
          const stockVal = cs.val !== undefined ? cs.val : (cs.value || 0);
          itemsMap[lgKey].val += stockVal;
          if (cs.rate) itemsMap[lgKey].rate = cs.rate;
          if (cs.opRate) itemsMap[lgKey].opRate = cs.opRate;
          itemsMap[lgKey].count++;
        });

        if (unitCS.length === 0) {
          const relevantData = getBalTypeData('stock').filter((r) => isUnitMatch(r.u || r.c, unit) && (r.as || r.at || 'General').trim().toLowerCase() === (asset || '').trim().toLowerCase());
          const typeOBs = getBalTypeOB('stock').filter((ob) => {
            const uMatch = isUnitMatch(ob.u || ob.c, unit);
            const asMatch = (ob.as || ob.at || 'General').trim().toLowerCase() === (asset || '').trim().toLowerCase() || !ob.as || (asset || '').toLowerCase() === 'general';
            return uMatch && asMatch;
          });

          relevantData.forEach((r) => {
            const lgKey = r.lg || r.sh || 'Stock Item';
            if (!itemsMap[lgKey]) {
              itemsMap[lgKey] = { name: lgKey, opQty: 0, opRate: 0, opVal: 0, qty: 0, rate: 0, val: 0, uom: '', location: '', group: r.mh || '', count: 0 };
            }
            if (itemsMap[lgKey].val === 0 && (r.dr || r.cr)) {
              itemsMap[lgKey].val += (r.dr - r.cr);
            }
            if (r.lg) itemsMap[lgKey].count++;
          });

          typeOBs.forEach((ob) => {
            const lgKey = ob.lg || ob.sh || 'Stock Item';
            if (!itemsMap[lgKey]) {
              itemsMap[lgKey] = { name: lgKey, opQty: 0, opRate: 0, opVal: 0, qty: 0, rate: 0, val: 0, uom: '', location: '', group: ob.mh || '', count: 0 };
            }
            if (itemsMap[lgKey].opVal === 0 && (ob.obDr || ob.obCr)) {
              itemsMap[lgKey].opVal += ((ob.obDr || 0) - (ob.obCr || 0));
            }
            if (ob.lg) itemsMap[lgKey].count++;
          });
        }

        if (Object.keys(itemsMap).length === 0) {
          itemsMap['Stock-in-Hand'] = { name: 'Stock-in-Hand', opQty: 0, opRate: 0, opVal: 0, qty: 0, rate: 0, val: 0, uom: '', location: '', group: '', count: 0 };
        }

        let totalAssetVal = 0, totalAssetQty = 0, totalAssetOpVal = 0, totalAssetOpQty = 0;
        Object.values(itemsMap).forEach((it) => {
          totalAssetVal += it.val;
          totalAssetQty += it.qty;
          totalAssetOpVal += it.opVal;
          totalAssetOpQty += it.opQty;
          if ((!it.opRate || it.opRate === 0) && it.opQty > 0) {
            it.opRate = it.opVal / it.opQty;
          }
          if ((!it.rate || it.rate === 0) && it.qty > 0) {
            it.rate = it.val / it.qty;
          }
        });
        const assetAvgRate = totalAssetQty > 0 ? (totalAssetVal / totalAssetQty) : 0;

        const itemRows = Object.values(itemsMap);
        const filteredRows = applySort(
          itemRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
          'val',
          false,
          ['opQty', 'opRate', 'opVal', 'qty', 'rate', 'val', 'count']
        );

        return (
          <div>
            <button className="dd-back-btn" onClick={() => pushState({ type: 'balUnitAssets', balType: 'stock', unit })}>
              ← Back to Assets
            </button>

            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Opening Stock</div>
                <div className={`dd-sum-val ${totalAssetOpVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ color: '#475569' }}>
                  {fmtINR(totalAssetOpVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Opening Stock Qty</div>
                <div className="dd-sum-val" style={{ color: '#475569' }}>
                  {totalAssetOpQty !== 0 ? fmtQty(totalAssetOpQty) : '-'}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Value</div>
                <div className={`dd-sum-val ${totalAssetVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '20px' }}>
                  {fmtINR(totalAssetVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Qty</div>
                <div className="dd-sum-val" style={{ color: totalAssetQty >= 0 ? '#059669' : '#dc2626' }}>
                  {totalAssetQty !== 0 ? fmtQty(totalAssetQty) : '-'}
                </div>
              </div>
            </div>

            {renderExportToolbar(`Stock in Hand - ${unit} - ${asset} Items`, 'ddBalAcctsTable')}

            <input
              type="text"
              className="dd-search"
              placeholder="Search stock items..."
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
            />

            <div className="dd-row-count">{filteredRows.length} items listed</div>

            <div className="dd-table-container">
              <table className="dd-account-table" id="ddBalAcctsTable">
                <thead>
                  <tr>
                    <th onClick={() => handleSort('name')} className={getSortClass('name')}>Stock Item Name</th>
                    <th onClick={() => handleSort('opQty', false)} className={getSortClass('opQty')} style={{ textAlign: 'right' }}>Opening Stock Qty</th>
                    <th onClick={() => handleSort('opRate', false)} className={getSortClass('opRate')} style={{ textAlign: 'right' }}>Opening Rate (₹)</th>
                    <th onClick={() => handleSort('opVal', false)} className={getSortClass('opVal')} style={{ textAlign: 'right' }}>Opening Value (₹)</th>
                    <th onClick={() => handleSort('qty', false)} className={getSortClass('qty')} style={{ textAlign: 'right' }}>Closing Stock Qty</th>
                    <th onClick={() => handleSort('rate', false)} className={getSortClass('rate')} style={{ textAlign: 'right' }}>Closing Rate (₹)</th>
                    <th onClick={() => handleSort('val', false)} className={getSortClass('val')} style={{ textAlign: 'right' }}>Closing Value (₹)</th>
                    <th onClick={() => handleSort('uom')} className={getSortClass('uom')} style={{ textAlign: 'center' }}>UOM / Group</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r, idx) => (
                    <tr key={idx} style={{ cursor: 'default' }}>
                      <td className="acct-name" style={{ color: '#1e293b', fontWeight: 600 }}>{r.name}</td>
                      <td style={{ textAlign: 'right', color: '#475569' }}>
                        {r.opQty !== 0 ? fmtQty(r.opQty, r.uom) : '-'}
                      </td>
                      <td style={{ textAlign: 'right', color: '#6366f1' }}>
                        {fmtRate(r.opRate)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }} className={r.opVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(r.opVal)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: r.qty >= 0 ? '#059669' : '#dc2626' }}>
                        {fmtQty(r.qty, r.uom)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: '#6366f1' }}>
                        {fmtRate(r.rate)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.val >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(r.val)}
                      </td>
                      <td style={{ textAlign: 'center', fontSize: '12px', color: '#64748b' }}>
                        {(() => {
                          const cu = cleanUom(r.uom);
                          const cg = cleanText(r.group);
                          if (cu && cg && cu.toLowerCase() !== cg.toLowerCase()) return `${cu} • ${cg}`;
                          return cu || cg || '-';
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      // CASH & BANK (LEVEL 3)
      const relevantData = getBalTypeData(balType).filter((r) => isUnitMatch(r.u || r.c, unit) && (balType === 'bankod' ? true : isAssetMatch(r, asset)));

      const acctMap = {};
      relevantData.forEach((r) => {
        const lgKey = r.lg || r.sh || 'General Ledger';
        if (!acctMap[lgKey]) acctMap[lgKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, count: 0 };
        acctMap[lgKey].dr += r.dr;
        acctMap[lgKey].cr += r.cr;
        acctMap[lgKey].count++;
      });

      const typeOBs = getBalTypeOB(balType).filter((ob) => isUnitMatch(ob.u || ob.c, unit) && (balType === 'bankod' ? true : isAssetMatch(ob, asset)));
      typeOBs.forEach((ob) => {
        const lgKey = ob.lg || ob.sh || 'General Ledger';
        if (!acctMap[lgKey]) acctMap[lgKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, count: 0 };
        acctMap[lgKey].obDr += ob.obDr || 0;
        acctMap[lgKey].obCr += ob.obCr || 0;
        acctMap[lgKey].count++;
      });

      let totalDr = 0, totalCr = 0, totalOB = 0;
      relevantData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      Object.values(acctMap).forEach((a) => { totalOB += (a.obDr - a.obCr); });
      const netBal = totalOB + totalDr - totalCr;

      const acctRows = Object.entries(acctMap).map(([lgName, a]) => {
        const ob = a.obDr - a.obCr;
        return { name: lgName, dr: a.dr, cr: a.cr, ob, bal: ob + a.dr - a.cr, count: a.count };
      });

      const filteredRows = applySort(
        acctRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
        'bal',
        false,
        ['dr', 'cr', 'ob', 'bal', 'count']
      );

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState(balType === 'bankod' ? { type: 'balance', balType } : { type: 'balUnitAssets', balType, unit })}>
            ← Back to {balType === 'bankod' ? 'Units' : 'Assets'}
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">{balType === 'bankod' ? 'Unit' : 'Asset'}</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{balType === 'bankod' ? unit : asset}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Inflow</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalDr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Outflow</div>
              <div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalCr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Closing Balance</div>
              <div className={`dd-sum-val ${netBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                {fmtINR(netBal)}
              </div>
            </div>
          </div>

          {renderExportToolbar(`${titles[balType] || 'Bank OD'} - ${unit}${balType === 'bankod' ? '' : ` - ${asset}`} Accounts`, 'ddBalAcctsTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search accounts..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-table-container">
            <table className="dd-account-table" id="ddBalAcctsTable">
              <thead>
                <tr>
                  <th onClick={() => handleSort('name')} className={getSortClass('name')}>Account Name</th>
                  <th onClick={() => handleSort('ob', false)} className={getSortClass('ob')} style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                  <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Inflow (₹)</th>
                  <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Outflow (₹)</th>
                  <th onClick={() => handleSort('bal', false)} className={getSortClass('bal')} style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
                  <th onClick={() => handleSort('count', false)} className={getSortClass('count')} style={{ textAlign: 'center' }}>Txns</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, idx) => (
                  <tr key={idx} onClick={() => pushState({ type: 'balAccountTxns', balType, unit, asset: asset || 'General', ledgerName: r.name })}>
                    <td className="acct-name">{r.name} →</td>
                    <td style={{ textAlign: 'right' }} className={r.ob >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(r.ob || 0)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(r.bal)}
                    </td>
                    <td style={{ textAlign: 'center' }}>{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // Level 4: Ledger Transactions for a Specific Account
    if (type === 'balAccountTxns') {
      const relevantTxns = applySort(
        getBalTypeData(balType).filter(
          (r) => isUnitMatch(r.u || r.c, unit) &&
            (balType === 'bankod' ? true : (r.as || r.at || 'General').trim().toLowerCase() === (asset || '').trim().toLowerCase()) &&
            (r.lg || r.sh || '').trim().toLowerCase() === (ledgerName || '').trim().toLowerCase()
        ),
        'd',
        true,
        ['dr', 'cr'],
        ['d']
      );

      // ==========================================
      // SPECIALIZED STOCK DRILLDOWN (LEVEL 4)
      // ==========================================
      if (balType === 'stock') {
        const stockItem = (closingStock || []).find(
          (cs) => isUnitMatch(cs.u || cs.c, unit) &&
            (cs.lg || '').trim().toLowerCase() === (ledgerName || '').trim().toLowerCase()
        ) || currentView.itemDetails || {};

        const itemQty = stockItem.qty || 0;
        const itemRate = stockItem.rate || (itemQty > 0 ? ((stockItem.value || stockItem.val || 0) / itemQty) : 0);
        const itemVal = stockItem.value || stockItem.val || (itemQty * itemRate);
        const itemUom = cleanUom(stockItem.unit || stockItem.uom) || 'ltr';
        const itemLocation = stockItem.l || stockItem.location || unit || '-';
        const itemGroup = stockItem.sh || stockItem.stockGroup || stockItem.group || 'Stock';
        const itemAssetType = stockItem.at || stockItem.assetType || asset || 'Fuel Station';
        const itemAssetSubType = stockItem.as || stockItem.assetSubType || asset || 'Fuel Station';

        const opQty = stockItem.opQty || 0;
        const opRate = stockItem.opRate || (opQty > 0 ? (stockItem.opVal / opQty) : 0);
        const opVal = stockItem.opVal || 0;

        // Collect matching transactions for this unit & stock item / asset
        const unitData = (data || []).filter(
          (r) => isUnitMatch(r.u || r.c, unit)
        );

        // 1. Exact ledger match
        let itemTxns = unitData.filter(
          (r) => (r.lg || '').trim().toLowerCase() === (ledgerName || '').trim().toLowerCase()
        );

        // 2. Keyword match if exact ledger match is empty
        if (itemTxns.length === 0) {
          const cleanItem = (ledgerName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const isPetrol = cleanItem.includes('petrol') || cleanItem.includes('ms');
          const isDiesel = cleanItem.includes('diesel') || cleanItem.includes('hsd');

          itemTxns = unitData.filter((r) => {
            const rLg = (r.lg || '').toLowerCase();
            const rAs = (r.as || '').toLowerCase();
            const rDi = (r.di || '').toLowerCase();
            const assetMatch = (asset || '').toLowerCase() === rAs;

            if (isPetrol && (rLg.includes('petrol') || rLg.includes('ms') || rDi.includes('petrol') || rDi.includes('ms'))) return true;
            if (isDiesel && (rLg.includes('diesel') || rLg.includes('hsd') || rDi.includes('diesel') || rDi.includes('hsd'))) return true;
            if (assetMatch && (r.sh || '').toLowerCase().includes('stock')) return true;
            return false;
          });
        }

        // 3. Fallback to all unit asset category transactions if still empty
        if (itemTxns.length === 0 && asset) {
          itemTxns = unitData.filter(
            (r) => (r.as || '').trim().toLowerCase() === (asset || '').trim().toLowerCase()
          );
        }

        const sortedTxns = applySort(
          itemTxns.filter((r) => {
            if (!accountSearch) return true;
            const searchLower = accountSearch.toLowerCase();
            return (
              (r.d && r.d.includes(searchLower)) ||
              (r.vt && r.vt.toLowerCase().includes(searchLower)) ||
              (r.vn && String(r.vn).toLowerCase().includes(searchLower)) ||
              (r.lg && r.lg.toLowerCase().includes(searchLower)) ||
              (r.di && r.di.toLowerCase().includes(searchLower))
            );
          }),
          'd',
          true,
          ['dr', 'cr'],
          ['d']
        );

        let totalInflow = 0, totalOutflow = 0;
        sortedTxns.forEach((r) => {
          totalInflow += r.dr || 0;
          totalOutflow += r.cr || 0;
        });

        let runBal = opVal;

        return (
          <div>
            <button className="dd-back-btn" onClick={() => pushState({ type: 'balAssetAccounts', balType: 'stock', unit, asset })}>
              ← Back to Stock Items
            </button>

            {/* Summary Cards */}
            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Stock Item</div>
                <div className="dd-sum-val" style={{ fontSize: '15px', color: '#1e293b' }}>{ledgerName}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Quantity</div>
                <div className="dd-sum-val" style={{ color: itemQty >= 0 ? '#059669' : '#dc2626' }}>
                  {itemQty !== 0 ? fmtQty(itemQty, itemUom) : (opQty !== 0 ? fmtQty(opQty, itemUom) : '-')}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock Rate</div>
                <div className="dd-sum-val" style={{ color: '#6366f1' }}>
                  {itemRate > 0 ? fmtINR(itemRate) : (opRate > 0 ? fmtINR(opRate) : '-')}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Value</div>
                <div className={`dd-sum-val ${(itemVal !== 0 ? itemVal : opVal) >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                  {fmtINR(itemVal !== 0 ? itemVal : opVal)}
                </div>
              </div>
            </div>

            {/* Stock Item Specifications Card */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px 18px', marginBottom: '16px' }}>
              <div style={{ fontWeight: 600, fontSize: '13px', color: '#334155', marginBottom: '10px' }}>📦 Stock Item Specifications &amp; Location</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', fontSize: '12px' }}>
                <div><span style={{ color: '#64748b' }}>Unit:</span> <strong>{unit}</strong></div>
                <div><span style={{ color: '#64748b' }}>Asset Group:</span> <strong>{asset || itemAssetSubType}</strong></div>
                <div><span style={{ color: '#64748b' }}>Stock Group:</span> <strong>{itemGroup}</strong></div>
                <div><span style={{ color: '#64748b' }}>Location:</span> <strong>{itemLocation}</strong></div>
                <div><span style={{ color: '#64748b' }}>Asset Type:</span> <strong>{itemAssetType}</strong></div>
                <div><span style={{ color: '#64748b' }}>Base UOM:</span> <strong>{itemUom}</strong></div>
              </div>
            </div>

            {/* Inventory Balance Summary Card */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '12px 16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: '#166534', textTransform: 'uppercase' }}>Opening Stock</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: opVal >= 0 ? '#15803d' : '#dc2626', marginTop: '4px' }}>
                  {fmtINR(opVal)}
                </div>
                <div style={{ fontSize: '12px', color: '#166534', marginTop: '2px' }}>
                  Qty: {fmtQty(opQty, itemUom)} {opRate > 0 ? `@ ${fmtINR(opRate)}` : ''}
                </div>
              </div>

              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '12px 16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: '#1e40af', textTransform: 'uppercase' }}>Period Inward / Receipts</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#2563eb', marginTop: '4px' }}>
                  {fmtINR(totalInflow)}
                </div>
                <div style={{ fontSize: '12px', color: '#1e40af', marginTop: '2px' }}>
                  {sortedTxns.filter(r => r.dr > 0).length} Inward transactions
                </div>
              </div>

              <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '8px', padding: '12px 16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: '#9f1239', textTransform: 'uppercase' }}>Period Outward / Issues</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#e11d48', marginTop: '4px' }}>
                  {fmtINR(totalOutflow)}
                </div>
                <div style={{ fontSize: '12px', color: '#9f1239', marginTop: '2px' }}>
                  {sortedTxns.filter(r => r.cr > 0).length} Outward transactions
                </div>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px 16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: '#334155', textTransform: 'uppercase' }}>Closing Stock</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: (itemVal !== 0 ? itemVal : opVal) >= 0 ? '#0f172a' : '#dc2626', marginTop: '4px' }}>
                  {fmtINR(itemVal !== 0 ? itemVal : opVal)}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                  Qty: {fmtQty(itemQty !== 0 ? itemQty : opQty, itemUom)} {itemRate > 0 ? `@ ${fmtINR(itemRate)}` : ''}
                </div>
              </div>
            </div>

            {renderExportToolbar(`${ledgerName} - Stock Transactions / Specifications`, 'ddBalTxnTable')}

            <input
              type="text"
              className="dd-search"
              placeholder="Search transactions by date, voucher type, particulars..."
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
            />

            <div className="dd-row-count">{sortedTxns.length} transactions recorded</div>

            {sortedTxns.length > 0 ? (
              <div className="dd-table-container">
                <table className="dd-txn-table" id="ddBalTxnTable">
                  <thead>
                    <tr>
                      <th onClick={() => handleSort('d')} className={getSortClass('d')}>Date</th>
                      <th onClick={() => handleSort('vt')} className={getSortClass('vt')}>Voucher Type</th>
                      <th onClick={() => handleSort('vn')} className={getSortClass('vn')}>Vch No</th>
                      <th onClick={() => handleSort('lg')} className={getSortClass('lg')}>Particulars / Ledger</th>
                      <th onClick={() => handleSort('mh')} className={getSortClass('mh')}>Main Head</th>
                      <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Inward (₹)</th>
                      <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Outward (₹)</th>
                      <th style={{ textAlign: 'right' }}>Running Bal (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTxns.map((r, i) => {
                      runBal += (r.dr || 0) - (r.cr || 0);
                      return (
                        <tr key={i}>
                          <td>{formatDate(r.d)}</td>
                          <td><span className="badge" style={{ background: '#f1f5f9', color: '#475569', fontSize: '11px', padding: '2px 6px', borderRadius: '4px' }}>{r.vt || 'Voucher'}</span></td>
                          <td>{r.vn || '-'}</td>
                          <td className="acct-name">
                            {r.lg || ledgerName}
                            {r.di ? <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>{r.di}</div> : null}
                          </td>
                          <td style={{ fontSize: '11px', color: '#64748b' }}>{r.mh || '-'}</td>
                          <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                          <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }} className={runBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                            {fmtINR(runBal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '32px 20px', color: '#64748b', fontSize: '13px', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                <div style={{ fontSize: '24px', marginBottom: '8px' }}>📦</div>
                <div style={{ fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Inventory Position Synchronized from Tally Prime</div>
                <div>No individual daybook journal vouchers recorded for <strong>{ledgerName}</strong> in the selected period. Closing stock is tracked directly via Tally Prime Stock Collection.</div>
              </div>
            )}
          </div>
        );
      }

      // CASH & BANK (LEVEL 4)
      let obAmount = 0;
      const typeOBs = getBalTypeOB(balType);
      typeOBs.forEach((ob) => {
        const uMatch = isUnitMatch(ob.u || ob.c, unit);
        const asMatch = balType === 'bankod' ? true : isAssetMatch(ob, asset);
        const lgMatch = (ob.lg || ob.sh || '').trim().toLowerCase() === (ledgerName || '').trim().toLowerCase();
        if (uMatch && asMatch && lgMatch) {
          obAmount += (ob.obDr || 0) - (ob.obCr || 0);
        }
      });

      let totalDr = 0, totalCr = 0;
      relevantTxns.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      const closingBalance = obAmount + totalDr - totalCr;
      let runBal = obAmount;

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState({ type: 'balAssetAccounts', balType, unit, asset: asset || 'General' })}>
            ← Back to Accounts
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Account</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{ledgerName}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Opening Balance</div>
              <div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(obAmount)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Inflow</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalDr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Outflow</div>
              <div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalCr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Closing Balance</div>
              <div className={`dd-sum-val ${closingBalance >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                {fmtINR(closingBalance)}
              </div>
            </div>
          </div>

          {renderExportToolbar(`${ledgerName} - Transactions`, 'ddBalTxnTable')}

          <table className="dd-txn-table" id="ddBalTxnTable">
            <thead>
              <tr>
                <th onClick={() => handleSort('d')} className={getSortClass('d')}>Date</th>
                <th onClick={() => handleSort('u')} className={getSortClass('u')}>Unit</th>
                <th onClick={() => handleSort('as')} className={getSortClass('as')}>Asset</th>
                <th onClick={() => handleSort('vt')} className={getSortClass('vt')}>Voucher Type</th>
                <th onClick={() => handleSort('mh')} className={getSortClass('mh')}>Main Head</th>
                <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'right' }}>Running Bal (₹)</th>
              </tr>
            </thead>
            <tbody>
              {relevantTxns.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                    No daybook transactions recorded for this period
                  </td>
                </tr>
              ) : (
                relevantTxns.map((r, i) => {
                  runBal += r.dr - r.cr;
                  return (
                    <tr key={i}>
                      <td>{formatDate(r.d)}</td>
                      <td>{r.u}</td>
                      <td>{r.as || '-'}</td>
                      <td>{r.vt}</td>
                      <td style={{ fontSize: '11px', color: '#64748b' }}>{r.mh}</td>
                      <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }} className={runBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(runBal)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // VIEW 2: UNIT WISE REPORTS DRILLDOWN (4-LEVEL HIERARCHY)
    // -----------------------------------------------------------------------

    // Level 1: All Units Summary Report
    if (type === 'unitReport') {
      const unitMap = {};
      data.forEach((r) => {
        const u = (r.u || r.c || 'General').trim();
        if (!unitMap[u]) {
          unitMap[u] = {
            revIncome: 0, revExp: 0, distExp: 0, capExp: 0, curAssets: 0, capFunds: 0, curLiab: 0, totalDr: 0, totalCr: 0, count: 0
          };
        }
        unitMap[u].count++;
        unitMap[u].totalDr += r.dr;
        unitMap[u].totalCr += r.cr;

        if (isDistrictExpenseRecord(r)) unitMap[u].distExp += (r.dr || r.cr || 0);
        else if (r.cat === 'Revenue Income') unitMap[u].revIncome += r.cr;
        else if (r.cat === 'Revenue Expenditure') unitMap[u].revExp += r.dr;
        else if (r.cat === 'Capital Expenditure') unitMap[u].capExp += (r.dr - r.cr);
        else if (r.cat === 'Current Assets') unitMap[u].curAssets += (r.dr - r.cr);
        else if (r.cat === 'Capital Funds') unitMap[u].capFunds += (r.cr - r.dr);
        else if (r.cat === 'Current Liabilities') unitMap[u].curLiab += (r.cr - r.dr);
      });

      const unitList = Object.keys(unitMap).sort();

      let totals = { revIncome: 0, revExp: 0, distExp: 0, netProfit: 0, capExp: 0, curAssets: 0, capFunds: 0, netWorth: 0, curLiab: 0, workingCapital: 0, closingStockVal: 0, openingStockVal: 0, netProfitBeforeDist: 0, netProfitWithDist: 0 };
      const unitKPIs = [];

      unitList.forEach((u) => {
        const ud = data.filter((r) => (r.u || r.c || 'General').trim() === u);
        const k = computeUnitKPIs(ud, u);
        Object.keys(totals).forEach((key) => { totals[key] += k[key] || 0; });
        unitKPIs.push({ unit: u, kpi: k, count: unitMap[u].count });
      });

      const filteredUnits = unitKPIs.filter((item) => item.unit.toLowerCase().includes(accountSearch.toLowerCase()));
      const rType = reportType || 'profit';

      return (
        <div>
          <div className="dd-summary-scroll">
            <div className="dd-summary" style={(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') ? { display: 'grid', gridTemplateColumns: 'repeat(8, minmax(140px, 1fr))', minWidth: '1180px', gap: '8px' } : rType === 'networth' ? { display: 'grid', gridTemplateColumns: 'repeat(7, minmax(160px, 1fr))', minWidth: '1180px', gap: '8px' } : rType === 'working' ? { display: 'grid', gridTemplateColumns: 'repeat(5, minmax(160px, 1fr))', minWidth: '850px', gap: '8px' } : {}}>
              <div className="dd-summary-card" style={(rType === 'networth' || rType === 'working') ? { padding: '10px 8px' } : {}}>
                <div className="dd-sum-label" style={(rType === 'networth' || rType === 'working') ? { fontSize: '9px', letterSpacing: '0.2px' } : {}}>Total Units</div>
                <div className="dd-sum-val" style={{ color: '#1e293b', fontSize: (rType === 'networth' || rType === 'working') ? '13px' : undefined }}>{unitList.length}</div>
              </div>
              {(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') && (
                <>
                  <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px' }}>REVENUE INCOME</div>
                    <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13px' }}>{fmtINR(totals.revIncome)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px' }}>CLOSING STOCK</div>
                    <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13px' }}>{fmtINR(totals.closingStockVal)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px' }}>OPENING STOCK</div>
                    <div className="dd-sum-val" style={{ color: '#dc2626', fontSize: '13px' }}>{fmtINR(totals.openingStockVal)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px' }}>REVENUE EXPENDITURE</div>
                    <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13px' }}>{fmtINR(totals.revExp)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px' }}>DISTRICT EXPENDITURE</div>
                    <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13px' }}>{fmtINR(totals.distExp)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px' }}>NET PROFIT (DIST EXP)</div>
                    <div className={`dd-sum-val ${totals.netProfitBeforeDist >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13px' }}>
                      {fmtINR(totals.netProfitBeforeDist)}
                    </div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px' }}>NET PROFIT</div>
                    <div className={`dd-sum-val ${totals.netProfitWithDist >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13px' }}>
                      {fmtINR(totals.netProfitWithDist)}
                    </div>
                  </div>
                </>
              )}
              {rType === 'networth' && (
                <>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CAPITAL EXPENDITURE (FIXED ASSETS)</div>
                    <div className="dd-sum-val" style={{ color: '#8b5cf6', fontSize: '12.5px' }}>{fmtINR(totals.capExp)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CURRENT ASSETS</div>
                    <div className={`dd-sum-val ${totals.curAssets >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '12.5px' }}>
                      {fmtINR(totals.curAssets)}
                    </div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CLOSING STOCK</div>
                    <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '12.5px' }}>{fmtINR(totals.closingStockVal || 0)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>OTHER LIABILITIES</div>
                    <div className="dd-sum-val" style={{ color: '#d97706', fontSize: '12.5px' }}>{fmtINR(totals.curLiab)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CAPITAL FUNDS</div>
                    <div className="dd-sum-val" style={{ color: '#d97706', fontSize: '12.5px' }}>{fmtINR(totals.capFunds)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>TOTAL NET WORTH</div>
                    <div className={`dd-sum-val ${totals.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '12.5px', color: '#7c3aed' }}>
                      {fmtINR(totals.netWorth)}
                    </div>
                  </div>
                </>
              )}
              {rType === 'working' && (
                <>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CURRENT ASSETS</div>
                    <div className={`dd-sum-val ${(totals.curAssetsBase !== undefined ? totals.curAssetsBase : totals.curAssets) >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '12.5px' }}>
                      {fmtINR(totals.curAssetsBase !== undefined ? totals.curAssetsBase : (totals.curAssets - (totals.closingStockVal || 0)))}
                    </div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CLOSING STOCK</div>
                    <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '12.5px' }}>{fmtINR(totals.closingStockVal || 0)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>OTHER LIABILITIES</div>
                    <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '12.5px' }}>{fmtINR(totals.curLiab)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>WORKING CAPITAL</div>
                    <div className={`dd-sum-val ${totals.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '12.5px' }}>
                      {fmtINR(totals.workingCapital)}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {renderExportToolbar(`Unit Wise ${rType} Report`, 'ddUnitReportTable')}

          {(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') && (
            <p style={{ color: '#64748b', fontSize: '13px', margin: '10px 0 4px 0' }}>
              Net Profit = Revenue Income + Closing Stock – Opening Stock – Revenue Expenditure – District Expenditure
            </p>
          )}
          {rType === 'networth' && (
            <p style={{ color: '#64748b', fontSize: '13px', margin: '10px 0 4px 0' }}>
              Net Worth = Capital Expenditure (Fixed Assets) + Current Assets + Closing Stock – Other Liabilities
            </p>
          )}
          {rType === 'working' && (
            <p style={{ color: '#64748b', fontSize: '13px', margin: '10px 0 4px 0' }}>
              Working Capital = Current Assets + Closing Stock – Other Liabilities
            </p>
          )}

          <input
            type="text"
            className="dd-search"
            placeholder="Search units..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-table-container">
            <table className="dd-account-table" id="ddUnitReportTable">
              <thead>
                <tr>
                  <th onClick={() => handleSort('unit')} className={getSortClass('unit')}>Unit Name</th>
                  {(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') && (
                    <>
                      <th onClick={() => handleSort('revIncome', false)} className={getSortClass('revIncome')} style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                      <th onClick={() => handleSort('closingStockVal', false)} className={getSortClass('closingStockVal')} style={{ textAlign: 'right' }}>Closing Stock (₹)</th>
                      <th onClick={() => handleSort('openingStockVal', false)} className={getSortClass('openingStockVal')} style={{ textAlign: 'right' }}>Opening Stock (₹)</th>
                      <th onClick={() => handleSort('revExp', false)} className={getSortClass('revExp')} style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                      <th onClick={() => handleSort('distExp', false)} className={getSortClass('distExp')} style={{ textAlign: 'right' }}>Dist Exp (₹)</th>
                      <th onClick={() => handleSort('netProfitBeforeDist', false)} className={getSortClass('netProfitBeforeDist')} style={{ textAlign: 'right' }}>Net Profit (Dist Exp) (₹)</th>
                      <th onClick={() => handleSort('netProfit', false)} className={getSortClass('netProfit')} style={{ textAlign: 'right' }}>Net Profit (₹)</th>
                      <th onClick={() => handleSort('pct', false)} className={getSortClass('pct')} style={{ textAlign: 'right' }}>% Share</th>
                    </>
                  )}
                  {rType === 'networth' && (
                    <>
                      <th onClick={() => handleSort('capExp', false)} className={getSortClass('capExp')} style={{ textAlign: 'right' }}>Fixed Assets (₹)</th>
                      <th onClick={() => handleSort('curAssets', false)} className={getSortClass('curAssets')} style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                      <th onClick={() => handleSort('closingStockVal', false)} className={getSortClass('closingStockVal')} style={{ textAlign: 'right' }}>Closing Stock (₹)</th>
                      <th onClick={() => handleSort('curLiab', false)} className={getSortClass('curLiab')} style={{ textAlign: 'right' }}>Other Liabilities (₹)</th>
                      <th onClick={() => handleSort('capFunds', false)} className={getSortClass('capFunds')} style={{ textAlign: 'right' }}>Capital Funds (₹)</th>
                      <th onClick={() => handleSort('netWorth', false)} className={getSortClass('netWorth')} style={{ textAlign: 'right' }}>Net Worth (₹)</th>
                      <th onClick={() => handleSort('pct', false)} className={getSortClass('pct')} style={{ textAlign: 'right' }}>% Share</th>
                    </>
                  )}
                  {rType === 'working' && (
                    <>
                      <th onClick={() => handleSort('curAssets', false)} className={getSortClass('curAssets')} style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                      <th onClick={() => handleSort('closingStockVal', false)} className={getSortClass('closingStockVal')} style={{ textAlign: 'right' }}>Closing Stock (₹)</th>
                      <th onClick={() => handleSort('curLiab', false)} className={getSortClass('curLiab')} style={{ textAlign: 'right' }}>Other Liabilities (₹)</th>
                      <th onClick={() => handleSort('workingCapital', false)} className={getSortClass('workingCapital')} style={{ textAlign: 'right' }}>Working Capital (₹)</th>
                      <th onClick={() => handleSort('pct', false)} className={getSortClass('pct')} style={{ textAlign: 'right' }}>% Share</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {applySort(
                  filteredUnits.map((item) => {
                    const k = item.kpi;
                    let pctVal = null;
                    if (rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') pctVal = totals.netProfit !== 0 ? (k.netProfit / totals.netProfit) * 100 : null;
                    else if (rType === 'networth') pctVal = totals.netWorth !== 0 ? (k.netWorth / totals.netWorth) * 100 : null;
                    else pctVal = totals.workingCapital !== 0 ? (k.workingCapital / totals.workingCapital) * 100 : null;
                    return {
                      unit: item.unit,
                      revIncome: k.revIncome,
                      closingStockVal: k.closingStockVal || 0,
                      openingStockVal: k.openingStockVal || 0,
                      revExp: k.revExp,
                      distExp: k.distExp,
                      netProfitBeforeDist: k.netProfitBeforeDist || 0,
                      netProfit: k.netProfit,
                      capExp: k.capExp,
                      curAssets: k.curAssetsBase !== undefined ? k.curAssetsBase : (k.curAssets - (k.closingStockVal || 0)),
                      capFunds: k.capFunds,
                      netWorth: k.netWorth,
                      curLiab: k.curLiab,
                      workingCapital: k.workingCapital,
                      pct: pctVal
                    };
                  }),
                  (rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') ? 'netProfit' : rType === 'networth' ? 'netWorth' : 'workingCapital',
                  false,
                  ['revIncome', 'closingStockVal', 'openingStockVal', 'revExp', 'distExp', 'netProfitBeforeDist', 'netProfit', 'capExp', 'curAssets', 'capFunds', 'netWorth', 'curLiab', 'workingCapital', 'pct']
                ).map((item, idx) => (
                  <tr key={idx} onClick={() => pushState({ type: 'unitAssets', reportType: rType, unit: item.unit })} style={{ cursor: 'pointer' }}>
                    <td className="acct-name">{item.unit} →</td>
                    {(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.revIncome)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.closingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.openingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.revExp)}</td>
                        <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>{fmtINR(item.distExp)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.netProfitBeforeDist >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.netProfitBeforeDist)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.netProfit)}
                        </td>
                      </>
                    )}
                    {rType === 'networth' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#8b5cf6', fontWeight: 600 }}>{fmtINR(item.capExp)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.closingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(item.curLiab)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(item.capFunds)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.netWorth)}
                        </td>
                      </>
                    )}
                    {rType === 'working' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.closingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(item.curLiab)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.workingCapital)}
                        </td>
                      </>
                    )}
                    <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>
                      {item.pct !== null ? item.pct.toFixed(1) + '%' : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // Level 2: Unit → Assets Breakdown
    if (type === 'unitAssets') {
      const uData = data.filter((r) => (r.u || r.c || 'General').trim() === unit);
      const effOB = getEffectiveOB ? getEffectiveOB() : [];
      const uOB = effOB.filter((ob) => (ob.u || ob.c || 'General').trim() === unit);
      const uCS = (closingStock || []).filter((cs) => isUnitMatch(cs.u || cs.unitName || cs.c || '', unit));

      const allAssetsSet = new Set();
      uData.forEach((r) => allAssetsSet.add(r.as || r.at || 'General'));
      uOB.forEach((ob) => { if (ob.as) allAssetsSet.add(ob.as); });
      uCS.forEach((cs) => { if (cs.as || cs.at || cs.assetType) allAssetsSet.add(cs.as || cs.at || cs.assetType); });
      if (allAssetsSet.size === 0) allAssetsSet.add('General');
      const assets = Array.from(allAssetsSet).sort();

      let assetTotals = {
        revIncome: 0,
        closingStockVal: 0,
        openingStockVal: 0,
        revExp: 0,
        distExp: 0,
        netProfitBeforeDist: 0,
        netProfitWithDist: 0,
        netProfit: 0,
        capExp: 0,
        curAssets: 0,
        capFunds: 0,
        netWorth: 0,
        curLiab: 0,
        workingCapital: 0
      };
      const assetKPIs = [];

      assets.forEach((a) => {
        const ad = uData.filter((r) => (r.as || r.at || 'General') === a);
        const k = computeUnitKPIs(ad, unit, a);
        Object.keys(assetTotals).forEach((key) => {
          assetTotals[key] += k[key] || 0;
        });
        assetKPIs.push({ asset: a, kpi: k });
      });

      const filteredAssets = assetKPIs.filter((item) =>
        item.asset.toLowerCase().includes(accountSearch.toLowerCase())
      );
      const rType = reportType || 'profit';

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState({ type: 'unitReport', reportType: rType })}>
            ← Back to All Units
          </button>

          {(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') ? (
            <>
              <div
                className="dd-summary"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(8, 1fr)',
                  gap: '8px'
                }}
              >
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>TOTAL ASSETS</div>
                  <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{assets.length}</div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>REVENUE INCOME</div>
                  <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.revIncome)}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>CLOSING STOCK</div>
                  <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.closingStockVal)}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>OPENING STOCK</div>
                  <div className="dd-sum-val dd-bal-negative" style={{ color: '#dc2626', fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.openingStockVal)}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>REVENUE EXPENDITURE</div>
                  <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.revExp)}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>DISTRICT EXPENDITURE</div>
                  <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.distExp)}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>NET PROFIT (DIST EXP)</div>
                  <div
                    className={`dd-sum-val ${assetTotals.netProfitBeforeDist >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}
                    style={{ fontSize: '13.5px' }}
                  >
                    {fmtINR(assetTotals.netProfitBeforeDist)}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>NET PROFIT</div>
                  <div
                    className={`dd-sum-val ${assetTotals.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}
                    style={{ fontSize: '13.5px' }}
                  >
                    {fmtINR(assetTotals.netProfit)}
                  </div>
                </div>
              </div>
              <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
                Net Profit = Revenue Income + Closing Stock – Opening Stock – Revenue Expenditure – District Expenditure
              </p>
            </>
          ) : rType === 'networth' ? (
            <>
              <div className="dd-summary-scroll">
                <div
                  className="dd-summary"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, minmax(160px, 1fr))',
                    minWidth: '1180px',
                    gap: '8px'
                  }}
                >
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>TOTAL ASSETS</div>
                    <div className="dd-sum-val" style={{ fontSize: '13px', color: '#1e293b' }}>{assets.length}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CAPITAL EXPENDITURE (FIXED ASSETS)</div>
                    <div className="dd-sum-val" style={{ color: '#8b5cf6', fontSize: '12.5px' }}>{fmtINR(assetTotals.capExp)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CURRENT ASSETS</div>
                    <div className={`dd-sum-val ${assetTotals.curAssets >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '12.5px' }}>
                      {fmtINR(assetTotals.curAssets)}
                    </div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CLOSING STOCK</div>
                    <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '12.5px' }}>{fmtINR(assetTotals.closingStockVal || 0)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>OTHER LIABILITIES</div>
                    <div className="dd-sum-val" style={{ color: '#d97706', fontSize: '12.5px' }}>{fmtINR(assetTotals.curLiab)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CAPITAL FUNDS</div>
                    <div className="dd-sum-val" style={{ color: '#d97706', fontSize: '12.5px' }}>{fmtINR(assetTotals.capFunds)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>TOTAL NET WORTH</div>
                    <div className={`dd-sum-val ${assetTotals.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '12.5px', color: '#7c3aed' }}>
                      {fmtINR(assetTotals.netWorth)}
                    </div>
                  </div>
                </div>
              </div>
              <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
                Net Worth = Capital Expenditure (Fixed Assets) + Current Assets + Closing Stock – Other Liabilities
              </p>
            </>
          ) : rType === 'working' ? (
            <>
              <div
                className="dd-summary"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  gap: '8px'
                }}
              >
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>TOTAL ASSETS</div>
                  <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{assets.length}</div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>CURRENT ASSETS</div>
                  <div className={`dd-sum-val ${(assetTotals.curAssetsBase !== undefined ? assetTotals.curAssetsBase : assetTotals.curAssets) >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.curAssetsBase !== undefined ? assetTotals.curAssetsBase : (assetTotals.curAssets - (assetTotals.closingStockVal || 0)))}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>CLOSING STOCK</div>
                  <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>{fmtINR(assetTotals.closingStockVal || 0)}</div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>OTHER LIABILITIES</div>
                  <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13.5px' }}>{fmtINR(assetTotals.curLiab)}</div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>WORKING CAPITAL</div>
                  <div className={`dd-sum-val ${assetTotals.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.workingCapital)}
                  </div>
                </div>
              </div>
              <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
                Working Capital = Current Assets + Closing Stock – Other Liabilities
              </p>
            </>
          ) : (
            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Unit</div>
                <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{unit}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Total Assets</div>
                <div className="dd-sum-val" style={{ color: '#3b82f6' }}>{assets.length}</div>
              </div>
            </div>
          )}

          {renderExportToolbar(`${unit} - ${rType} by Asset`, 'ddUnitAssetReportTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search assets..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div style={{ overflowX: 'auto' }}>
            <table className="dd-account-table" id="ddUnitAssetReportTable">
              <thead>
                <tr>
                  <th onClick={() => handleSort('asset')} className={getSortClass('asset')}>Asset Name</th>
                  {(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') && (
                    <>
                      <th onClick={() => handleSort('revIncome', false)} className={getSortClass('revIncome')} style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                      <th onClick={() => handleSort('closingStockVal', false)} className={getSortClass('closingStockVal')} style={{ textAlign: 'right' }}>Closing Stock (₹)</th>
                      <th onClick={() => handleSort('openingStockVal', false)} className={getSortClass('openingStockVal')} style={{ textAlign: 'right' }}>Opening Stock (₹)</th>
                      <th onClick={() => handleSort('revExp', false)} className={getSortClass('revExp')} style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                      <th onClick={() => handleSort('distExp', false)} className={getSortClass('distExp')} style={{ textAlign: 'right' }}>Dist Exp (₹)</th>
                      <th onClick={() => handleSort('netProfitBeforeDist', false)} className={getSortClass('netProfitBeforeDist')} style={{ textAlign: 'right' }}>Net Profit (Dist Exp) (₹)</th>
                      <th onClick={() => handleSort('netProfit', false)} className={getSortClass('netProfit')} style={{ textAlign: 'right' }}>Net Profit (₹)</th>
                    </>
                  )}
                  {rType === 'networth' && (
                    <>
                      <th onClick={() => handleSort('capExp', false)} className={getSortClass('capExp')} style={{ textAlign: 'right' }}>Fixed Assets (₹)</th>
                      <th onClick={() => handleSort('curAssets', false)} className={getSortClass('curAssets')} style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                      <th onClick={() => handleSort('closingStockVal', false)} className={getSortClass('closingStockVal')} style={{ textAlign: 'right' }}>Closing Stock (₹)</th>
                      <th onClick={() => handleSort('curLiab', false)} className={getSortClass('curLiab')} style={{ textAlign: 'right' }}>Other Liabilities (₹)</th>
                      <th onClick={() => handleSort('capFunds', false)} className={getSortClass('capFunds')} style={{ textAlign: 'right' }}>Capital Funds (₹)</th>
                      <th onClick={() => handleSort('netWorth', false)} className={getSortClass('netWorth')} style={{ textAlign: 'right' }}>Net Worth (₹)</th>
                    </>
                  )}
                  {rType === 'working' && (
                    <>
                      <th onClick={() => handleSort('curAssets', false)} className={getSortClass('curAssets')} style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                      <th onClick={() => handleSort('closingStockVal', false)} className={getSortClass('closingStockVal')} style={{ textAlign: 'right' }}>Closing Stock (₹)</th>
                      <th onClick={() => handleSort('curLiab', false)} className={getSortClass('curLiab')} style={{ textAlign: 'right' }}>Other Liabilities (₹)</th>
                      <th onClick={() => handleSort('workingCapital', false)} className={getSortClass('workingCapital')} style={{ textAlign: 'right' }}>Working Capital (₹)</th>
                    </>
                  )}
                  <th onClick={() => handleSort('pct', false)} className={getSortClass('pct')} style={{ textAlign: 'right' }}>% Share</th>
                </tr>
              </thead>
              <tbody>
                {applySort(
                  filteredAssets.map((item) => {
                    const k = item.kpi;
                    let pctVal = null;
                    if (rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') pctVal = assetTotals.netProfit !== 0 ? (k.netProfit / assetTotals.netProfit) * 100 : null;
                    else if (rType === 'networth') pctVal = assetTotals.netWorth !== 0 ? (k.netWorth / assetTotals.netWorth) * 100 : null;
                    else pctVal = assetTotals.workingCapital !== 0 ? (k.workingCapital / assetTotals.workingCapital) * 100 : null;

                    return {
                      asset: item.asset,
                      revIncome: k.revIncome,
                      closingStockVal: k.closingStockVal || 0,
                      openingStockVal: k.openingStockVal || 0,
                      revExp: k.revExp,
                      distExp: k.distExp,
                      netProfitBeforeDist: k.netProfitBeforeDist || 0,
                      netProfit: k.netProfit,
                      capExp: k.capExp,
                      curAssets: k.curAssetsBase !== undefined ? k.curAssetsBase : (k.curAssets - (k.closingStockVal || 0)),
                      capFunds: k.capFunds,
                      netWorth: k.netWorth,
                      curLiab: k.curLiab,
                      workingCapital: k.workingCapital,
                      pct: pctVal
                    };
                  }),
                  (rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') ? 'netProfit' : rType === 'networth' ? 'netWorth' : 'workingCapital',
                  false,
                  ['revIncome', 'closingStockVal', 'openingStockVal', 'revExp', 'distExp', 'netProfitBeforeDist', 'netProfit', 'capExp', 'curAssets', 'capFunds', 'netWorth', 'curLiab', 'workingCapital', 'pct']
                ).map((item, idx) => (
                  <tr key={idx} onClick={() => pushState({ type: 'unitAccounts', reportType: rType, unit, asset: item.asset })} style={{ cursor: 'pointer' }}>
                    <td className="acct-name">{item.asset} →</td>
                    {(rType === 'profit' || rType === 'fuel' || rType === 'fuelStation') && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.revIncome)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.closingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.openingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.revExp)}</td>
                        <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>{fmtINR(item.distExp)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.netProfitBeforeDist >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.netProfitBeforeDist)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.netProfit)}
                        </td>
                      </>
                    )}
                    {rType === 'networth' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#8b5cf6', fontWeight: 600 }}>{fmtINR(item.capExp)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.closingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(item.curLiab)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(item.capFunds)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.netWorth)}
                        </td>
                      </>
                    )}
                    {rType === 'working' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.closingStockVal)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.curLiab)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(item.workingCapital)}
                        </td>
                      </>
                    )}
                    <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>
                      {item.pct !== null ? item.pct.toFixed(1) + '%' : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // Level 2B: Unit → Net Profit Breakdown (for Profit report type)
    if (type === 'unitNetProfitBreakdown') {
      const rType = reportType || 'profit';
      const unitData = data.filter((r) => (r.u || r.c || 'General').trim() === unit);
      const kpis = computeUnitKPIs(unitData, unit);
      const netProfitBefore = kpis.netProfitBeforeDist !== undefined
        ? kpis.netProfitBeforeDist
        : (kpis.revIncome + (kpis.closingStockVal || 0) - (kpis.openingStockVal || 0) - kpis.revExp);
      const netProfitWith = kpis.netProfitWithDist !== undefined
        ? kpis.netProfitWithDist
        : (kpis.revIncome + (kpis.closingStockVal || 0) - (kpis.openingStockVal || 0) - kpis.revExp - kpis.distExp);

      // Unit-scoped mini account table helper
      const renderUnitMiniTable = (catName, isCreditBased, headingTitle, headingColor, categoryPushName) => {
        const matchCat = (item) => {
          if (!item) return false;
          const c = (item.cat || '').toLowerCase().trim();
          const mh = (item.mh || '').toLowerCase().trim();
          const sh = (item.sh || '').toLowerCase().trim();
          const lg = (item.lg || '').toLowerCase().trim();
          const comb = `${c} ${mh} ${sh} ${lg}`;
          const target = catName.toLowerCase().trim();
          if (c === target) return true;
          if (catName === 'District Expenditure' || target.includes('district') || target.includes('dist exp')) {
            return isDistrictExpenseRecord(item);
          }
          if (isDistrictExpenseRecord(item)) return false;
          if (target === 'revenue income' || target.includes('income')) {
            return c === 'revenue income' || c.includes('sales') || c.includes('income') || comb.includes('revenue income') || comb.includes('direct income') || comb.includes('indirect income');
          }
          if (target === 'revenue expenditure' || target.includes('revenue exp')) {
            if (c.includes('district') || (item.mh || '').toLowerCase().includes('district')) return false;
            return c === 'revenue expenditure' || c.includes('expense') || comb.includes('revenue expenditure') || comb.includes('indirect expense') || comb.includes('direct expense') || comb.includes('bank charge') || comb.includes('charge');
          }
          return false;
        };

        const catData = unitData.filter(matchCat);
        const effOB = getEffectiveOB ? getEffectiveOB() : [];
        const catOB = effOB.filter((ob) => (ob.u || '').trim() === unit).filter(matchCat);

        const groups = {};
        catData.forEach((r) => {
          const key = r.lg || r.sh || 'General Ledger';
          if (!groups[key]) groups[key] = { name: key, dr: 0, cr: 0, sh: r.sh || 'General', lg: r.lg || key, cat: r.cat };
          groups[key].dr += r.dr || 0;
          groups[key].cr += r.cr || 0;
        });
        catOB.forEach((ob) => {
          const key = ob.lg || ob.sh || 'General Ledger';
          if (!groups[key]) groups[key] = { name: key, dr: 0, cr: 0, sh: ob.sh || 'General', lg: ob.lg || key, cat: ob.cat };
          groups[key].dr += ob.obDr || 0;
          groups[key].cr += ob.obCr || 0;
        });

        let rows = Object.values(groups)
          .map((vals) => ({ ...vals, bal: isCreditBased ? vals.cr - vals.dr : vals.dr - vals.cr }))
          .filter((r) => Math.abs(r.bal) > 0.0001 || r.dr > 0 || r.cr > 0)
          .sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));

        const totalBal = rows.reduce((s, r) => s + r.bal, 0);

        return (
          <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
            <h3
              style={{ fontSize: '14px', fontWeight: 700, color: headingColor, marginBottom: '10px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              onClick={() => pushState({ type: 'category', category: categoryPushName || catName })}
            >
              <span>{headingTitle} →</span>
              <span style={{ fontSize: '12px', fontWeight: 700, color: headingColor }}>{fmtINR(totalBal)}</span>
            </h3>
            <div style={{ overflowX: 'auto', maxHeight: '350px' }}>
              <table className="dd-account-table" style={{ fontSize: '12px', width: '100%' }}>
                <thead>
                  <tr>
                    <th>ACCOUNT</th>
                    <th style={{ textAlign: 'right' }}>AMOUNT (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr><td colSpan="2" style={{ textAlign: 'center', color: '#94a3b8', padding: '12px' }}>No accounts</td></tr>
                  ) : (
                    rows.map((r, i) => (
                      <tr
                        key={i}
                        style={{ cursor: 'pointer' }}
                        onClick={() => pushState({ type: 'transactions', category: r.cat || categoryPushName || catName, subHead: r.sh, ledger: r.lg })}
                      >
                        <td className="acct-name" style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.name}>{r.name} →</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>{fmtINR(r.bal)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      };

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState({ type: 'unitReport', reportType: rType })}>
            ← Back to All Units
          </button>

          {renderExportToolbar(`${unit} - Net Profit Breakdown`, 'ddUnitNetProfitTable')}

          <div className="dd-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px' }} id="ddUnitNetProfitTable">
            <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
              <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>REVENUE INCOME</div>
              <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.revIncome)}</div>
            </div>
            <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
              <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>CLOSING STOCK</div>
              <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.closingStockVal || 0)}</div>
            </div>
            <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
              <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>OPENING STOCK</div>
              <div className="dd-sum-val dd-bal-negative" style={{ color: '#dc2626', fontSize: '13.5px' }}>{fmtINR(kpis.openingStockVal || 0)}</div>
            </div>
            <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
              <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>REVENUE EXPENDITURE</div>
              <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.revExp)}</div>
            </div>
            <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
              <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>DISTRICT EXPENDITURE</div>
              <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.distExp)}</div>
            </div>
            <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
              <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>NET PROFIT (DIST EXP)</div>
              <div className={`dd-sum-val ${netProfitBefore >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13.5px' }}>
                {fmtINR(netProfitBefore)}
              </div>
            </div>
            <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
              <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>NET PROFIT</div>
              <div className={`dd-sum-val ${netProfitWith >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13.5px' }}>
                {fmtINR(netProfitWith)}
              </div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Net Profit = Revenue Income + Closing Stock – Opening Stock – Revenue Expenditure – District Expenditure
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '15px' }}>
            {renderUnitMiniTable('Revenue Income', true, 'Revenue Income', '#059669', 'Revenue Income')}
            {renderUnitMiniTable('Revenue Expenditure', false, 'Revenue Expenditure', '#dc2626', 'Revenue Expenditure')}
            {renderUnitMiniTable('District Expenditure', false, 'Dist Expenditure', '#dc2626', 'District Expenditure')}
          </div>
        </div>
      );
    }

    // Level 3: Accounts List under Unit + Asset
    if (type === 'unitAccounts') {
      const uData = data.filter((r) => (r.u || r.c || 'General').trim() === unit && (r.as || r.at || 'General') === asset);
      const rType = reportType || 'profit';

      let cats = [];
      if (rType === 'profit') cats = ['Revenue Income', 'Revenue Expenditure', 'District Expenditure'];
      else if (rType === 'networth') cats = ['Capital Expenditure', 'Current Assets', 'Current Liabilities', 'Capital Funds'];
      else cats = ['Current Assets', 'Current Liabilities'];

      const catData = uData.filter((r) => cats.includes(r.cat));
      const groups = {};
      catData.forEach((r) => {
        const key = r.lg || r.sh || 'General Ledger';
        if (!groups[key]) groups[key] = { dr: 0, cr: 0, obDr: 0, obCr: 0, sh: r.sh || 'General', cat: r.cat };
        groups[key].dr += r.dr;
        groups[key].cr += r.cr;
      });

      const effOB = getEffectiveOB ? getEffectiveOB() : [];
      const unitAssetOB = effOB.filter((ob) => (ob.u || ob.c || 'General').trim() === unit && cats.includes(ob.cat) && (!ob.as || (ob.as || 'General') === asset || asset === 'General'));
      unitAssetOB.forEach((ob) => {
        const key = ob.lg || ob.sh || 'General Ledger';
        if (!groups[key]) groups[key] = { dr: 0, cr: 0, obDr: 0, obCr: 0, sh: ob.sh || 'General', cat: ob.cat };
        groups[key].obDr += ob.obDr || 0;
        groups[key].obCr += ob.obCr || 0;
      });

      const rows = Object.entries(groups).map(([name, v]) => {
        const isLiab = v.cat === 'Current Liabilities' || v.cat === 'Capital Funds' || (v.cat || '').toLowerCase().includes('liab') || (v.cat || '').toLowerCase().includes('capital');
        const ob = isLiab ? (v.obCr - v.obDr) : (v.obDr - v.obCr);
        return { name, dr: v.dr, cr: v.cr, ob, sh: v.sh, cat: v.cat, bal: isLiab ? (ob + v.cr - v.dr) : (ob + v.dr - v.cr) };
      });

      const filteredRows = applySort(
        rows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
        'bal',
        false,
        ['dr', 'cr', 'ob', 'bal']
      );

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState({ type: 'unitAssets', reportType: rType, unit })}>
            ← Back to {unit}
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Asset</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{asset}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Accounts</div>
              <div className="dd-sum-val" style={{ color: '#3b82f6' }}>{rows.length}</div>
            </div>
          </div>

          {renderExportToolbar(`${unit} / ${asset} - Accounts`, 'ddUnitAcctsReportTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search accounts..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <table className="dd-account-table" id="ddUnitAcctsReportTable">
            <thead>
              <tr>
                <th onClick={() => handleSort('name')} className={getSortClass('name')}>Account Name</th>
                <th onClick={() => handleSort('cat')} className={getSortClass('cat')}>Category</th>
                <th onClick={() => handleSort('ob', false)} className={getSortClass('ob')} style={{ textAlign: 'right' }}>Opening Bal</th>
                <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Debit</th>
                <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Credit</th>
                <th onClick={() => handleSort('bal', false)} className={getSortClass('bal')} style={{ textAlign: 'right' }}>Closing Bal</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, idx) => (
                <tr key={idx} onClick={() => pushState({ type: 'unitLedger', reportType: rType, unit, asset, account: r.name, subHead: r.sh, cat: r.cat })}>
                  <td className="acct-name">{r.name} →</td>
                  <td>{r.cat}</td>
                  <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>{fmtINR(r.ob || 0)}</td>
                  <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                  <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {fmtINR(r.bal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    // Level 4: Unit Ledger Transactions
    if (type === 'unitLedger') {
      const uData = applySort(
        data.filter((r) => r.u === unit && (r.as || r.at || 'General') === asset && r.lg === account),
        'd',
        true,
        ['dr', 'cr'],
        ['d']
      );

      let obAmount = 0;
      const effOB = getEffectiveOB ? getEffectiveOB() : [];
      const acctOB = effOB.filter((ob) => ob.u === unit && ob.lg === account && (!ob.as || (ob.as || 'General') === asset));
      acctOB.forEach((ob) => { obAmount += (ob.obDr || 0) - (ob.obCr || 0); });

      let totalDr = 0, totalCr = 0;
      uData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      const closingBalance = obAmount + totalDr - totalCr;
      let runBal = obAmount;

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState({ type: 'unitAccounts', reportType, unit, asset })}>
            ← Back to {asset}
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Account</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{account}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Opening Balance</div>
              <div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(obAmount)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Debit</div>
              <div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalDr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Credit</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalCr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Closing Balance</div>
              <div className={`dd-sum-val ${closingBalance >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                {fmtINR(closingBalance)}
              </div>
            </div>
          </div>

          {renderExportToolbar(`${account} - Ledger`, 'ddUnitLedgerTable')}

          <table className="dd-txn-table" id="ddUnitLedgerTable">
            <thead>
              <tr>
                <th onClick={() => handleSort('d')} className={getSortClass('d')}>Date</th>
                <th onClick={() => handleSort('mh')} className={getSortClass('mh')}>Main Head</th>
                <th onClick={() => handleSort('sh')} className={getSortClass('sh')}>Sub Head</th>
                <th onClick={() => handleSort('vt')} className={getSortClass('vt')}>Voucher Type</th>
                <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'right' }}>Running Bal (₹)</th>
              </tr>
            </thead>
            <tbody>
              {uData.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                    No daybook transactions recorded for this period
                  </td>
                </tr>
              ) : (
                uData.map((r, i) => {
                  runBal += r.dr - r.cr;
                  return (
                    <tr key={i}>
                      <td>{formatDate(r.d)}</td>
                      <td>{r.mh}</td>
                      <td>{r.sh}</td>
                      <td>{r.vt}</td>
                      <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }} className={runBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(runBal)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      );
    }

    // Helper to render mini account tables with effective opening balances & interactive sorting
    const renderMiniAccountTable = (catName, isCreditBased, headingTitle, headingColor, categoryPushName) => {
      const matchCategory = (item) => {
        if (!item) return false;
        const c = (item.cat || '').toLowerCase().trim();
        const mh = (item.mh || '').toLowerCase().trim();
        const sh = (item.sh || '').toLowerCase().trim();
        const lg = (item.lg || '').toLowerCase().trim();
        // Classify based on Main Head (mh) and Sub Head (sh) only; lg is fallback if both heads are absent
        const comb = (mh || sh) ? `${c} ${mh} ${sh}`.trim() : `${c} ${lg}`.trim();
        const target = catName.toLowerCase().trim();

        // 1. Direct match on item.cat
        if (c === target) return true;

        // 2. District Expenditure
        if (catName === 'District Expenditure' || target === 'district expenditure' || target === 'dist expenditure' || target.includes('district') || target.includes('dist exp')) {
          return isDistrictExpenseRecord(item);
        }
        if (isDistrictExpenseRecord(item)) return false;

        // 3. Revenue Income
        if (target === 'revenue income' || target === 'sales' || target.includes('income')) {
          if (c === 'district expenditure' || c === 'revenue expenditure') return false;
          return c === 'revenue income' || c.includes('revenue receipt') || c.includes('sales') || c.includes('income') ||
            comb.includes('revenue income') || comb.includes('revenue receipt') || comb.includes('direct income') ||
            comb.includes('indirect income') || comb.includes('sales account') || comb.includes('sales income');
        }

        // 4. Revenue Expenditure (exclude district, capital exp, assets, liabilities)
        if (target === 'revenue expenditure' || target.includes('revenue exp')) {
          if (c === 'district expenditure' || c === 'capital expenditure' || c === 'capital funds' || c === 'current assets' || c === 'current liabilities') {
            return false;
          }
          if (c.includes('district') || (item.mh || '').toLowerCase().includes('district')) return false;
          return c === 'revenue expenditure' || c.includes('revenue exp') || c.includes('expense') ||
            comb.includes('revenue expenditure') || comb.includes('revenue exp') || comb.includes('indirect expense') ||
            comb.includes('direct expense') || comb.includes('operating expense') || comb.includes('purchase account') ||
            comb.includes('bank charge') || comb.includes('bank charges') || comb.includes('service charge');
        }

        // 5. Capital Expenditure (Fixed Assets)
        if (target === 'capital expenditure' || target.includes('fixed asset') || target.includes('cap exp')) {
          if (c === 'current assets' || c === 'current liabilities' || c === 'capital funds' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') {
            return false;
          }
          return c === 'capital expenditure' || c.includes('fixed asset') || c.includes('investment') ||
            comb.includes('fixed asset') || comb.includes('capital expenditure') || comb.includes('capital exp') ||
            comb.includes('investment') || comb.includes('investments');
        }

        // 6. Current Assets
        if (target === 'current assets') {
          if (c === 'capital expenditure' || c === 'capital funds' || c === 'current liabilities' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') {
            return false;
          }
          return c === 'current assets' || c.includes('current asset') ||
            comb.includes('current asset') || comb.includes('bank account') || comb.includes('cash-in-hand') ||
            comb.includes('sundry debtor') || comb.includes('deposits (asset)') || comb.includes('loans & advances') ||
            comb.includes('stock');
        }

        // 7. Capital Funds (Net Worth Liabilities: Capital Account, Welfare Fund, Corpus, Reserves)
        if (target === 'capital funds') {
          if (c === 'current liabilities' || c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') {
            return false;
          }
          return c === 'capital funds' || c.includes('capital fund') ||
            comb.includes('capital fund') || comb.includes('capital account') || comb.includes('reserve') ||
            comb.includes('corpus') || comb.includes('welfare fund') || comb.includes('share capital');
        }

        // 8. Current Liabilities (Creditors, Duties & Taxes, Provisions)
        if (target === 'current liabilities') {
          if (c === 'capital funds' || c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') {
            return false;
          }
          return c === 'current liabilities' || c.includes('current liabilit') ||
            comb.includes('current liabilit') || comb.includes('sundry creditor') || comb.includes('duties & taxes') ||
            comb.includes('provisions') || comb.includes('provision') || comb.includes('short term');
        }

        // 9. Generic Liabilities
        if (target === 'liabilities') {
          if (c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') {
            return false;
          }
          return c === 'capital funds' || c === 'current liabilities' || c.includes('liabilit');
        }

        return false;
      };

      const catData = data.filter(matchCategory);
      const effOB = getEffectiveOB ? getEffectiveOB() : [];
      const catOB = effOB.filter(matchCategory);

      const groups = {};
      catData.forEach((r) => {
        const key = r.lg || r.sh || 'General Ledger';
        const shName = r.sh || 'General';
        if (!groups[key]) groups[key] = { name: key, dr: 0, cr: 0, obDr: 0, obCr: 0, sh: shName, lg: r.lg || key, cat: r.cat };
        groups[key].dr += r.dr || 0;
        groups[key].cr += r.cr || 0;
      });

      catOB.forEach((ob) => {
        const key = ob.lg || ob.sh || 'General Ledger';
        const shName = ob.sh || 'General';
        if (!groups[key]) groups[key] = { name: key, dr: 0, cr: 0, obDr: 0, obCr: 0, sh: shName, lg: ob.lg || key, cat: ob.cat };
        groups[key].obDr = (groups[key].obDr || 0) + (ob.obDr || 0);
        groups[key].obCr = (groups[key].obCr || 0) + (ob.obCr || 0);
      });

      let rows = Object.values(groups)
        .map((vals) => {
          const obDr = vals.obDr || 0;
          const obCr = vals.obCr || 0;
          const ob = isCreditBased ? (obCr - obDr) : (obDr - obCr);
          const bal = isCreditBased ? (ob + vals.cr - vals.dr) : (ob + vals.dr - vals.cr);
          return { ...vals, ob, bal };
        })
        .filter((r) => Math.abs(r.bal) > 0.0001 || r.dr > 0 || r.cr > 0 || Math.abs(r.ob) > 0.0001);

      const currentSort = miniTableSort[catName] || { col: 'bal', asc: false };
      rows.sort((a, b) => {
        if (currentSort.col === 'bal') {
          return currentSort.asc
            ? Math.abs(a.bal) - Math.abs(b.bal)
            : Math.abs(b.bal) - Math.abs(a.bal);
        }
        return compareValues(a[currentSort.col], b[currentSort.col], currentSort.asc);
      });

      const toggleSort = (col) => {
        setMiniTableSort((prev) => {
          const cur = prev[catName] || { col: 'bal', asc: false };
          if (cur.col === col) {
            return { ...prev, [catName]: { col, asc: !cur.asc } };
          }
          return { ...prev, [catName]: { col, asc: col === 'name' } };
        });
      };

      const getColClass = (col) => {
        const cur = miniTableSort[catName] || { col: 'bal', asc: false };
        if (cur.col === col) return cur.asc ? 'sort-asc' : 'sort-desc';
        return '';
      };

      let csTotal = 0;
      if (catName === 'Current Assets' || categoryPushName === 'Current Assets') {
        csTotal = (closingStock || []).reduce((acc, cs) => {
          const v = cs.val !== undefined ? cs.val : (cs.value || 0);
          return acc + (v || 0);
        }, 0);
      }

      const totalMiniBal = rows.reduce((sum, r) => sum + r.bal, 0) + csTotal;

      return (
        <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
          <h3
            style={{ fontSize: '14px', fontWeight: 700, color: headingColor, marginBottom: '10px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
            onClick={() => pushState({ type: 'category', category: categoryPushName || catName })}
          >
            <span>{headingTitle} →</span>
            <span style={{ fontSize: '12px', fontWeight: 700, color: headingColor }}>
              {fmtINR(totalMiniBal)}
            </span>
          </h3>
          <div style={{ overflowX: 'auto', maxHeight: '350px' }}>
            <table className="dd-account-table" style={{ fontSize: '12px', width: '100%' }}>
              <thead>
                <tr>
                  <th onClick={() => toggleSort('name')} className={getColClass('name')} style={{ cursor: 'pointer' }}>
                    ACCOUNT
                  </th>
                  <th onClick={() => toggleSort('bal')} className={getColClass('bal')} style={{ textAlign: 'right', cursor: 'pointer' }}>
                    AMOUNT (₹)
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan="2" style={{ textAlign: 'center', color: '#94a3b8', padding: '12px' }}>No accounts</td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr
                      key={i}
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        if (r.lg && r.sh) {
                          pushState({ type: 'transactions', category: r.cat || categoryPushName || catName, subHead: r.sh, ledger: r.lg });
                        } else {
                          pushState({ type: 'category', category: r.cat || categoryPushName || catName });
                        }
                      }}
                    >
                      <td className="acct-name" style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.name}>
                        {r.name} →
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                        {fmtINR(r.bal)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    };

    if (type === 'category' && (category === 'Net Profit' || category === 'Income & Expenditure')) {
      const kpis = computeKPIs ? computeKPIs(data) : { revIncome: 0, closingStockVal: 0, openingStockVal: 0, revExp: 0, distExp: 0, netProfitBeforeDist: 0, netProfitWithDist: 0, netProfit: 0 };
      const netProfitBefore = kpis.netProfitBeforeDist !== undefined ? kpis.netProfitBeforeDist : (kpis.revIncome + (kpis.closingStockVal || 0) - (kpis.openingStockVal || 0) - kpis.revExp);
      const netProfitWith = kpis.netProfitWithDist !== undefined ? kpis.netProfitWithDist : (kpis.revIncome + (kpis.closingStockVal || 0) - (kpis.openingStockVal || 0) - kpis.revExp - kpis.distExp);

      return (
        <div>
          {renderExportToolbar('Net Profit Breakdown', 'ddNetProfitOverview')}

          <div className="dd-summary-scroll">
            <div className="dd-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(150px, 1fr))', minWidth: '1050px', gap: '8px' }}>
              <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>REVENUE INCOME</div>
                <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.revIncome)}</div>
              </div>
              <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>CLOSING STOCK</div>
                <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.closingStockVal || 0)}</div>
              </div>
              <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>OPENING STOCK</div>
                <div className="dd-sum-val dd-bal-negative" style={{ color: '#dc2626', fontSize: '13.5px' }}>{fmtINR(kpis.openingStockVal || 0)}</div>
              </div>
              <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>REVENUE EXPENDITURE</div>
                <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.revExp)}</div>
              </div>
              <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>DISTRICT EXPENDITURE</div>
                <div className="dd-sum-val dd-bal-negative" style={{ fontSize: '13.5px' }}>{fmtINR(kpis.distExp)}</div>
              </div>
              <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>NET PROFIT (DIST EXP)</div>
                <div className={`dd-sum-val ${netProfitBefore >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13.5px' }}>
                  {fmtINR(netProfitBefore)}
                </div>
              </div>
              <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>NET PROFIT</div>
                <div className={`dd-sum-val ${netProfitWith >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13.5px' }}>
                  {fmtINR(netProfitWith)}
                </div>
              </div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Net Profit = Revenue Income + Closing Stock – Opening Stock – Revenue Expenditure – District Expenditure
          </p>

          <div className="dd-tables-scroll">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(280px, 1fr))', minWidth: '870px', gap: '15px' }} id="ddNetProfitOverview">
              {renderMiniAccountTable('Revenue Income', true, 'Revenue Income', '#059669', 'Revenue Income')}
              {renderMiniAccountTable('Revenue Expenditure', false, 'Revenue Expenditure', '#dc2626', 'Revenue Expenditure')}
              {renderMiniAccountTable('District Expenditure', false, 'Dist Expenditure', '#dc2626', 'District Expenditure')}
            </div>
          </div>
        </div>
      );
    }

    if (type === 'incExpUnitAssets') {
      const selectedUnit = currentView.unit;
      const unitData = data.filter((r) => (r.u || r.c || 'General').trim() === selectedUnit);

      let unitRevInc = 0, unitRevExp = 0, unitDistExp = 0;
      const assetMap = {};

      unitData.forEach((r) => {
        const a = r.as || r.at || 'General Asset';
        if (!assetMap[a]) {
          assetMap[a] = { revIncome: 0, revExp: 0, distExp: 0, count: 0 };
        }
        assetMap[a].count++;
        if (isDistrictExpenseRecord(r)) {
          assetMap[a].distExp += (r.dr || r.cr || 0);
          unitDistExp += (r.dr || r.cr || 0);
        } else if (r.cat === 'Revenue Income') {
          assetMap[a].revIncome += r.cr;
          unitRevInc += r.cr;
        } else if (r.cat === 'Revenue Expenditure') {
          assetMap[a].revExp += r.dr;
          unitRevExp += r.dr;
        }
      });

      // Note: stock adjustment (closing − opening stock) is not attributable at unit/asset
      // granularity, so this figure is Net Income & Expenditure (not the same as top-level Net Profit).
      const unitNetIncome = unitRevInc - unitRevExp - unitDistExp;
      const assetList = Object.keys(assetMap).sort();
      const assetRows = assetList.map((a) => {
        const item = assetMap[a];
        const net = item.revIncome - item.revExp - item.distExp;
        return { asset: a, revIncome: item.revIncome, revExp: item.revExp, distExp: item.distExp, net, count: item.count };
      });

      const filteredAssets = applySort(
        assetRows.filter((r) => r.asset.toLowerCase().includes(accountSearch.toLowerCase())),
        'net',
        false,
        ['revIncome', 'revExp', 'distExp', 'net', 'count']
      );

      return (
        <div>
          <button
            className="dd-back-btn"
            onClick={() => {
              if (history.length > 0) {
                const prev = history[history.length - 1];
                setHistory(history.slice(0, -1));
                setCurrentView(prev);
              } else {
                setCurrentView({ type: 'category', category: 'Net Profit' });
              }
            }}
          >
            ← Back to Unit Wise Income & Expenditure
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Unit Name</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{selectedUnit}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Revenue Income</div>
              <div className="dd-sum-val dd-bal-positive">{fmtINR(unitRevInc)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Expenditure</div>
              <div className="dd-sum-val dd-bal-negative">{fmtINR(unitRevExp + unitDistExp)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Net Income & Expenditure
                <span title="Stock adjustment (closing − opening stock) is excluded at unit level; see top-level Net Profit for the full figure."
                  style={{ marginLeft: '4px', fontSize: '10px', color: '#94a3b8', cursor: 'help' }}>ⓘ</span>
              </div>
              <div className={`dd-sum-val ${unitNetIncome >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '24px' }}>
                {fmtINR(unitNetIncome)}
              </div>
            </div>
          </div>

          {renderExportToolbar(`${selectedUnit} - Asset Wise Income & Expenditure`, 'ddAssetIncomeExpTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search assets..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-row-count">{filteredAssets.length} assets listed (click any asset row to view transactions)</div>

          <div className="dd-table-container">
            <table className="dd-account-table" id="ddAssetIncomeExpTable">
              <thead>
                <tr>
                  <th onClick={() => handleSort('asset')} className={getSortClass('asset')}>Asset Name</th>
                  <th onClick={() => handleSort('revIncome', false)} className={getSortClass('revIncome')} style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                  <th onClick={() => handleSort('revExp', false)} className={getSortClass('revExp')} style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                  <th onClick={() => handleSort('distExp', false)} className={getSortClass('distExp')} style={{ textAlign: 'right' }}>Dist Exp (₹)</th>
                  <th onClick={() => handleSort('net', false)} className={getSortClass('net')} style={{ textAlign: 'right' }}>Net Income & Exp (₹) ⓘ</th>
                  <th onClick={() => handleSort('count', false)} className={getSortClass('count')} style={{ textAlign: 'center' }}>Txns</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssets.map((item, idx) => (
                  <tr
                    key={idx}
                    style={{ cursor: 'pointer' }}
                    onClick={() => pushState({ type: 'assetWiseTransactions', unit: selectedUnit, asset: item.asset })}
                  >
                    <td className="acct-name">{item.asset} →</td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.revIncome)}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.revExp)}</td>
                    <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>{fmtINR(item.distExp)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={item.net >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(item.net)}
                    </td>
                    <td style={{ textAlign: 'center' }}>{item.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (type === 'assetWiseTransactions') {
      const selectedAsset = currentView.asset;
      const selectedUnit = currentView.unit;
      const rawAssetTxns = data.filter(
        (r) =>
          (!selectedUnit || (r.u || r.c || 'General').trim() === selectedUnit) &&
          (r.as || r.at || 'General Asset') === selectedAsset
      );

      let totalDr = 0, totalCr = 0, revInc = 0, revExp = 0, distExp = 0;
      rawAssetTxns.forEach((r) => {
        totalDr += r.dr;
        totalCr += r.cr;
        if (isDistrictExpenseRecord(r)) distExp += (r.dr || r.cr || 0);
        else if (r.cat === 'Revenue Income') revInc += r.cr;
        else if (r.cat === 'Revenue Expenditure') revExp += r.dr;
      });
      const netVal = revInc - revExp - distExp;
      let runBal = 0;

      const filteredTxns = applySort(
        rawAssetTxns.filter((r) =>
          [r.d, r.u, r.mh, r.sh, r.lg, r.vt].join(' ').toLowerCase().includes(accountSearch.toLowerCase())
        ),
        'd',
        true,
        ['dr', 'cr'],
        ['d']
      );

      return (
        <div>
          <button
            className="dd-back-btn"
            onClick={() => {
              if (history.length > 0) {
                const prev = history[history.length - 1];
                setHistory(history.slice(0, -1));
                setCurrentView(prev);
              } else if (selectedUnit) {
                setCurrentView({ type: 'incExpUnitAssets', unit: selectedUnit });
              } else {
                setCurrentView({ type: 'category', category: 'Net Profit' });
              }
            }}
          >
            ← Back to {selectedUnit ? `${selectedUnit} Assets` : 'Asset Wise Income & Expenditure'}
          </button>

          <div className="dd-summary">
            {selectedUnit && (
              <div className="dd-summary-card">
                <div className="dd-sum-label">Unit Name</div>
                <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{selectedUnit}</div>
              </div>
            )}
            <div className="dd-summary-card">
              <div className="dd-sum-label">Asset Name</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{selectedAsset}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Revenue Income</div>
              <div className="dd-sum-val dd-bal-positive">{fmtINR(revInc)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Expenditure</div>
              <div className="dd-sum-val dd-bal-negative">{fmtINR(revExp + distExp)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Net Income & Expenditure
                <span title="Stock adjustment (closing − opening stock) is excluded at asset level; see top-level Net Profit for the full figure."
                  style={{ marginLeft: '4px', fontSize: '10px', color: '#94a3b8', cursor: 'help' }}>ⓘ</span>
              </div>
              <div className={`dd-sum-val ${netVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                {fmtINR(netVal)}
              </div>
            </div>
          </div>

          {renderExportToolbar(`${selectedAsset} - Transactions`, 'ddAssetTxnTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search transactions..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-row-count">{filteredTxns.length} transactions for {selectedAsset}</div>

          <div className="dd-table-container">
            <table className="dd-txn-table" id="ddAssetTxnTable">
              <thead>
                <tr>
                  <th onClick={() => handleSort('d')} className={getSortClass('d')}>Date</th>
                  <th onClick={() => handleSort('u')} className={getSortClass('u')}>Unit</th>
                  <th onClick={() => handleSort('mh')} className={getSortClass('mh')}>Main Head</th>
                  <th onClick={() => handleSort('sh')} className={getSortClass('sh')}>Sub Head</th>
                  <th onClick={() => handleSort('lg')} className={getSortClass('lg')}>Ledger Account</th>
                  <th onClick={() => handleSort('vt')} className={getSortClass('vt')}>Voucher Type</th>
                  <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Debit (₹)</th>
                  <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Credit (₹)</th>
                  <th style={{ textAlign: 'right' }}>Running Bal (₹)</th>
                </tr>
              </thead>
              <tbody>
                {filteredTxns.map((r, i) => {
                  runBal += r.dr - r.cr;
                  return (
                    <tr key={i}>
                      <td>{formatDate(r.d)}</td>
                      <td>{r.u}</td>
                      <td>{r.mh}</td>
                      <td>{r.sh}</td>
                      <td className="acct-name">{r.lg}</td>
                      <td>{r.vt}</td>
                      <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: runBal >= 0 ? '#059669' : '#dc2626' }}>
                        {fmtINR(runBal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (type === 'category' && category === 'Net Worth') {
      const kpis = computeKPIs ? computeKPIs(data) : { capExp: 0, curAssets: 0, closingStockVal: 0, capFunds: 0, curLiab: 0, netWorth: 0 };

      return (
        <div>
          {renderExportToolbar('Net Worth Breakdown', 'ddNetWorthOverview')}

          <div className="dd-summary-scroll">
            <div className="dd-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(180px, 1fr))', minWidth: '1150px', gap: '10px' }}>
              <div className="dd-summary-card">
                <div className="dd-sum-label">CAPITAL EXPENDITURE (FIXED ASSETS)</div>
                <div className="dd-sum-val" style={{ color: '#8b5cf6', fontSize: '14.5px' }}>{fmtINR(kpis.capExp)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">CURRENT ASSETS</div>
                <div className={`dd-sum-val ${kpis.curAssets >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '14.5px' }}>
                  {fmtINR(kpis.curAssets)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">CLOSING STOCK</div>
                <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '14.5px' }}>{fmtINR(kpis.closingStockVal || 0)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">OTHER LIABILITIES</div>
                <div className="dd-sum-val" style={{ color: '#d97706', fontSize: '14.5px' }}>
                  {fmtINR(kpis.curLiab)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">CAPITAL FUNDS</div>
                <div className="dd-sum-val" style={{ color: '#d97706', fontSize: '14.5px' }}>{fmtINR(kpis.capFunds)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">NET WORTH</div>
                <div className={`dd-sum-val ${kpis.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '15px', color: '#7c3aed' }}>
                  {fmtINR(kpis.netWorth)}
                </div>
              </div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Net Worth = Capital Expenditure (Fixed Assets) + Current Assets + Closing Stock – Other Liabilities
          </p>

          <div className="dd-tables-scroll">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(280px, 1fr))', minWidth: '1150px', gap: '15px' }} id="ddNetWorthOverview">
              {renderMiniAccountTable('Capital Expenditure', false, 'Capital Exp (Fixed Assets)', '#8b5cf6', 'Capital Expenditure')}
              {renderMiniAccountTable('Current Assets', false, 'Current Assets', '#059669', 'Current Assets')}
              {renderMiniAccountTable('Current Liabilities', true, 'Other Liabilities', '#d97706', 'Current Liabilities')}
              {renderMiniAccountTable('Capital Funds', true, 'Capital Funds', '#d97706', 'Capital Funds')}
            </div>
          </div>
        </div>
      );
    }

    if (type === 'category' && category === 'Working Capital') {
      const kpis = computeKPIs ? computeKPIs(data) : { curAssets: 0, closingStockVal: 0, curLiab: 0, workingCapital: 0 };
      const curAssetsVal = kpis.curAssets || 0;
      const closingStockVal = kpis.closingStockVal || 0;
      const otherLiabVal = kpis.curLiab || 0;
      const workingCapitalVal = curAssetsVal + closingStockVal - otherLiabVal;

      return (
        <div>
          {renderExportToolbar('Working Capital Breakdown', 'ddWCOverview')}

          <div className="dd-summary-scroll">
            <div className="dd-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(180px, 1fr))', minWidth: '760px', gap: '10px' }}>
              <div className="dd-summary-card">
                <div className="dd-sum-label">CURRENT ASSETS</div>
                <div className={`dd-sum-val ${curAssetsVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '14.5px' }}>
                  {fmtINR(curAssetsVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">CLOSING STOCK</div>
                <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '14.5px' }}>{fmtINR(closingStockVal)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">OTHER LIABILITIES</div>
                <div className="dd-sum-val" style={{ color: '#d97706', fontSize: '14.5px' }}>
                  {fmtINR(otherLiabVal)}
                </div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">WORKING CAPITAL</div>
                <div className={`dd-sum-val ${workingCapitalVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '15px', color: '#f59e0b' }}>
                  {fmtINR(workingCapitalVal)}
                </div>
              </div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Working Capital = Current Assets + Closing Stock – Other Liabilities
          </p>

          <div className="dd-tables-scroll">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(280px, 1fr))', minWidth: '600px', gap: '20px' }} id="ddWCOverview">
              {renderMiniAccountTable('Current Assets', false, 'Current Assets', '#059669', 'Current Assets')}
              {renderMiniAccountTable('Current Liabilities', true, 'Other Liabilities', '#d97706', 'Current Liabilities')}
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // VIEW 4: CATEGORY ACCOUNTS LIST & TRANSACTIONS
    // -----------------------------------------------------------------------

    if (type === 'category') {
      const matchCat = (item) => {
        if (!item) return false;
        const c = (item.cat || '').toLowerCase().trim();
        const mh = (item.mh || '').toLowerCase().trim();
        const sh = (item.sh || '').toLowerCase().trim();
        const lg = (item.lg || '').toLowerCase().trim();
        // Classify based on Main Head (mh) and Sub Head (sh) only; lg is fallback if both heads are absent
        const comb = (mh || sh) ? `${c} ${mh} ${sh}`.trim() : `${c} ${lg}`.trim();
        const target = (category || '').toLowerCase().trim();

        if (c === target) return true;

        if (category === 'District Expenditure' || target === 'district expenditure' || target === 'dist expenditure' || target.includes('district') || target.includes('dist exp')) {
          return isDistrictExpenseRecord(item);
        }
        if (isDistrictExpenseRecord(item)) return false;

        if (target === 'revenue income' || target === 'sales' || target.includes('income')) {
          if (c === 'district expenditure' || isDistrictExpenseRecord(item) || c === 'revenue expenditure') return false;
          return c === 'revenue income' || c.includes('revenue receipt') || c.includes('sales') || c.includes('income') ||
            comb.includes('revenue income') || comb.includes('revenue receipt') || comb.includes('direct income') ||
            comb.includes('indirect income') || comb.includes('sales account') || comb.includes('sales income');
        }

        if (target === 'revenue expenditure' || target.includes('revenue exp')) {
          if (c === 'district expenditure' || isDistrictExpenseRecord(item) || c === 'capital expenditure' || c === 'capital funds' || c === 'current assets' || c === 'current liabilities') return false;
          if (c.includes('district') || (item.mh || '').toLowerCase().includes('district')) return false;
          return c === 'revenue expenditure' || c.includes('revenue exp') || c.includes('expense') ||
            comb.includes('revenue expenditure') || comb.includes('revenue exp') || comb.includes('indirect expense') ||
            comb.includes('direct expense') || comb.includes('operating expense') || comb.includes('purchase account') ||
            comb.includes('bank charge') || comb.includes('bank charges') || comb.includes('service charge');
        }

        if (target === 'capital expenditure' || target.includes('fixed asset') || target.includes('cap exp')) {
          if (c === 'current assets' || c === 'current liabilities' || c === 'capital funds' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') return false;
          return c === 'capital expenditure' || c.includes('fixed asset') || c.includes('investment') ||
            comb.includes('fixed asset') || comb.includes('capital expenditure') || comb.includes('capital exp') ||
            comb.includes('investment') || comb.includes('investments');
        }

        if (target === 'current assets') {
          if (c === 'capital expenditure' || c === 'capital funds' || c === 'current liabilities' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') return false;
          return c === 'current assets' || c.includes('current asset') ||
            comb.includes('current asset') || comb.includes('bank account') || comb.includes('cash-in-hand') ||
            comb.includes('sundry debtor') || comb.includes('deposits (asset)') || comb.includes('loans & advances') ||
            comb.includes('stock');
        }

        if (target === 'capital funds') {
          if (c === 'current liabilities' || c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') return false;
          return c === 'capital funds' || c.includes('capital fund') ||
            comb.includes('capital fund') || comb.includes('capital account') || comb.includes('reserve') ||
            comb.includes('corpus') || comb.includes('welfare fund') || comb.includes('share capital');
        }

        if (target === 'current liabilities') {
          if (c === 'capital funds' || c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') return false;
          return c === 'current liabilities' || c.includes('current liabilit') ||
            comb.includes('current liabilit') || comb.includes('sundry creditor') || comb.includes('duties & taxes') ||
            comb.includes('provisions') || comb.includes('provision') || comb.includes('short term');
        }

        if (target === 'liabilities') {
          if (c === 'current assets' || c === 'capital expenditure' || c === 'revenue income' || c === 'revenue expenditure' || c === 'district expenditure') return false;
          return c === 'capital funds' || c === 'current liabilities' || c.includes('liabilit');
        }

        return false;
      };

      const catData = data.filter(matchCat);
      const subHeadGroups = {};

      catData.forEach((r) => {
        const sh = r.sh || 'General';
        if (!subHeadGroups[sh]) subHeadGroups[sh] = {};
        const lg = r.lg || r.sh || 'General Ledger';
        if (!subHeadGroups[sh][lg]) subHeadGroups[sh][lg] = { debit: 0, credit: 0, count: 0, obDr: 0, obCr: 0 };
        subHeadGroups[sh][lg].debit += r.dr || 0;
        subHeadGroups[sh][lg].credit += r.cr || 0;
        subHeadGroups[sh][lg].count++;
      });

      const effOBAccts = getEffectiveOB ? getEffectiveOB() : [];
      effOBAccts.forEach((ob) => {
        if (!matchCat(ob)) return;
        const sh = ob.sh || 'General';
        const lg = ob.lg || ob.sh || 'General Ledger';
        if (!subHeadGroups[sh]) subHeadGroups[sh] = {};
        if (!subHeadGroups[sh][lg]) subHeadGroups[sh][lg] = { debit: 0, credit: 0, count: 0, obDr: 0, obCr: 0 };
        subHeadGroups[sh][lg].obDr += ob.obDr || 0;
        subHeadGroups[sh][lg].obCr += ob.obCr || 0;
      });

      let totalDr = 0, totalCr = 0;
      catData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });

      const subHeadNames = Object.keys(subHeadGroups).sort();
      let accountRows = [];
      const isLiab = category === 'Revenue Income' || category === 'Current Liabilities' || category === 'Capital Funds';
      subHeadNames.forEach((sh) => {
        const ledgers = subHeadGroups[sh];
        Object.keys(ledgers).sort().forEach((lg) => {
          const acc = ledgers[lg];
          const ob = isLiab ? ((acc.obCr || 0) - (acc.obDr || 0)) : ((acc.obDr || 0) - (acc.obCr || 0));
          const bal = isLiab
            ? (ob + acc.credit - acc.debit)
            : (ob + acc.debit - acc.credit);
          accountRows.push({ sh, lg, dr: acc.debit, cr: acc.credit, ob, bal, count: acc.count });
        });
      });

      const filteredAccountRows = applySort(
        accountRows.filter((row) =>
          (row.sh + ' ' + row.lg).toLowerCase().includes(accountSearch.toLowerCase())
        ),
        'bal',
        false,
        ['dr', 'cr', 'ob', 'bal', 'count']
      );

      let csTotal = 0;
      if (category === 'Current Assets') {
        csTotal = (closingStock || []).reduce((acc, cs) => acc + (cs.val !== undefined ? cs.val : (cs.value || 0)), 0);
      }
      const totalAcctsBal = accountRows.reduce((sum, r) => sum + r.bal, 0);
      let netBalance = totalAcctsBal + csTotal;
      if (category === 'Revenue Income') netBalance = totalCr - totalDr;
      else if (category === 'Revenue Expenditure' || category === 'District Expenditure') netBalance = totalDr - totalCr;
      else if (category === 'Current Liabilities' || category === 'Capital Funds') netBalance = totalCr - totalDr;

      return (
        <div>
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Debit</div>
              <div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalDr)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Credit</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalCr)}</div>
            </div>
            {category === 'Current Assets' && csTotal > 0 && (
              <div className="dd-summary-card">
                <div className="dd-sum-label">Closing Stock</div>
                <div className="dd-sum-val dd-bal-positive">{fmtINR(csTotal)}</div>
              </div>
            )}
            <div className="dd-summary-card">
              <div className="dd-sum-label">Net Balance</div>
              <div className={`dd-sum-val ${netBalance >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(netBalance)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Transactions</div>
              <div className="dd-sum-val" style={{ color: '#475569' }}>{catData.length}</div>
            </div>
          </div>

          {renderExportToolbar(category, 'ddAccountTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search accounts..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-row-count">{filteredAccountRows.length} accounts found</div>

          <table className="dd-account-table" id="ddAccountTable">
            <thead>
              <tr>
                <th onClick={() => handleSort('sh')} className={getSortClass('sh')}>Sub Head</th>
                <th onClick={() => handleSort('lg')} className={getSortClass('lg')}>Ledger Account</th>
                <th onClick={() => handleSort('ob', false)} className={getSortClass('ob')} style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th onClick={() => handleSort('bal', false)} className={getSortClass('bal')} style={{ textAlign: 'right' }}>Balance (₹)</th>
                <th onClick={() => handleSort('count', false)} className={getSortClass('count')} style={{ textAlign: 'center' }}>Txns</th>
              </tr>
            </thead>
            <tbody>
              {filteredAccountRows.map((row, idx) => (
                <tr
                  key={idx}
                  onClick={() =>
                    pushState({
                      type: 'transactions',
                      category,
                      subHead: row.sh,
                      ledger: row.lg
                    })
                  }
                >
                  <td>{row.sh}</td>
                  <td className="acct-name">{row.lg} →</td>
                  <td style={{ textAlign: 'right' }} className={row.ob >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {fmtINR(row.ob || 0)}
                  </td>
                  <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                    {row.dr > 0 ? fmtINR(row.dr) : '-'}
                  </td>
                  <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>
                    {row.cr > 0 ? fmtINR(row.cr) : '-'}
                  </td>
                  <td style={{ textAlign: 'right' }} className={row.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {fmtINR(row.bal)}
                  </td>
                  <td style={{ textAlign: 'center' }}>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (type === 'transactions') {
      const rawTxns = data.filter((r) => r.cat === category && (r.sh === subHead || !subHead || subHead === 'General') && (r.lg === ledger || r.sh === ledger));
      const txns = applySort(rawTxns, 'd', true, ['dr', 'cr'], ['d']);

      const isLiab = category === 'Revenue Income' || category === 'Current Liabilities' || category === 'Capital Funds';
      let obAmount = 0;
      const effOBTxn = getEffectiveOB ? getEffectiveOB() : [];
      effOBTxn.forEach((ob) => {
        if (ob.cat === category && (ob.sh === subHead || !subHead || subHead === 'General') && (ob.lg === ledger || ob.sh === ledger)) {
          obAmount += isLiab ? ((ob.obCr || 0) - (ob.obDr || 0)) : ((ob.obDr || 0) - (ob.obCr || 0));
        }
      });

      let totalDr = 0, totalCr = 0;
      rawTxns.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      const closingBalance = isLiab ? (obAmount + totalCr - totalDr) : (obAmount + totalDr - totalCr);
      let runBal = obAmount;

      return (
        <div>
          <button
            className="dd-back-btn"
            onClick={() => {
              if (history.length > 0) {
                const prev = history[history.length - 1];
                setHistory(history.slice(0, -1));
                setCurrentView(prev);
              } else {
                setCurrentView({ type: 'category', category });
              }
            }}
          >
            ← Back to {category}
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Account</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>
                {ledger}
              </div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Opening Balance</div>
              <div className="dd-sum-val" style={{ color: '#6366f1' }}>
                {fmtINR(obAmount)}
              </div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Debit</div>
              <div className="dd-sum-val" style={{ color: '#dc2626' }}>
                {fmtINR(totalDr)}
              </div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Credit</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>
                {fmtINR(totalCr)}
              </div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Closing Balance</div>
              <div className={`dd-sum-val ${closingBalance >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                {fmtINR(closingBalance)}
              </div>
            </div>
          </div>

          <div className="dd-row-count">
            {txns.length} transactions {obAmount !== 0 ? `| Opening Balance: ${fmtINR(obAmount)}` : ''}
          </div>

          {renderExportToolbar(ledger + ' - Transactions', 'ddTxnTable')}

          <table className="dd-txn-table" id="ddTxnTable">
            <thead>
              <tr>
                <th onClick={() => handleSort('d')} className={getSortClass('d')}>Date</th>
                <th onClick={() => handleSort('u')} className={getSortClass('u')}>Unit</th>
                <th onClick={() => handleSort('as')} className={getSortClass('as')}>Asset</th>
                <th onClick={() => handleSort('mh')} className={getSortClass('mh')}>Main Head</th>
                <th onClick={() => handleSort('sh')} className={getSortClass('sh')}>Sub Head</th>
                <th onClick={() => handleSort('vt')} className={getSortClass('vt')}>Voucher Type</th>
                <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'right' }}>Running Bal (₹)</th>
              </tr>
            </thead>
            <tbody>
              {obAmount !== 0 && (
                <tr style={{ background: '#f0f0ff', fontWeight: 600 }}>
                  <td>-</td>
                  <td colSpan="4" style={{ color: '#6366f1' }}>Opening Balance</td>
                  <td>-</td>
                  <td style={{ textAlign: 'right' }}>{obAmount > 0 ? fmtINR(obAmount) : '-'}</td>
                  <td style={{ textAlign: 'right' }}>{obAmount < 0 ? fmtINR(Math.abs(obAmount)) : '-'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: runBal >= 0 ? '#059669' : '#dc2626' }}>
                    {fmtINR(runBal)}
                  </td>
                </tr>
              )}
              {txns.map((r, i) => {
                runBal += isLiab ? (r.cr - r.dr) : (r.dr - r.cr);
                return (
                  <tr key={i}>
                    <td>{formatDate(r.d)}</td>
                    <td>{r.u}</td>
                    <td>{r.as || '-'}</td>
                    <td>{r.mh}</td>
                    <td>{r.sh}</td>
                    <td>{r.vt}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                      {r.dr > 0 ? fmtINR(r.dr) : '-'}
                    </td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>
                      {r.cr > 0 ? fmtINR(r.cr) : '-'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: runBal >= 0 ? '#059669' : '#dc2626' }}>
                      {fmtINR(runBal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // -----------------------------------------------------------------------
    // VIEW 5: COMPLETE AUDIT MODULE SUITE (7 AUDIT SUITES)
    // -----------------------------------------------------------------------

    if (type === 'audit') {
      // Helper: extract UTR/ref numbers from text
      const extractUTR = (text) => {
        if (!text) return '';
        const s = String(text);
        let m = s.match(/UTR[:\s]*([A-Z0-9]{12,22})/i);
        if (m) return m[1];
        m = s.match(/(?:ref|reference|txn|trans)[:\s#]*([A-Z0-9]{8,22})/i);
        if (m) return m[1];
        m = s.match(/(?:IMPS|NEFT|RTGS)[\/\-\s]*([A-Z0-9]{10,22})/i);
        if (m) return m[1];
        m = s.match(/\b(\d{12,22})\b/);
        if (m) return m[1];
        return '';
      };

      // Helper: extract UPI ID from text
      const extractUPI = (text) => {
        if (!text) return '';
        const s = String(text);
        const m = s.match(/([a-zA-Z0-9._-]+@[a-zA-Z]{2,})/);
        return m ? m[1] : '';
      };

      const formatMonthLabel = (ym) => {
        if (!ym) return '';
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const parts = ym.split('-');
        if (parts.length < 2) return ym;
        return months[parseInt(parts[1]) - 1] + '-' + parts[0];
      };

      const parseMonthStr = (s) => {
        if (!s) return null;
        s = String(s).trim();
        const monthNames = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12', january: '01', february: '02', march: '03', april: '04', june: '06', july: '07', august: '08', september: '09', october: '10', november: '11', december: '12' };
        let m = s.match(/^(\d{4})-(\d{2})$/);
        if (m) return m[1] + '-' + m[2];
        m = s.match(/^(\d{2})[-\/](\d{4})$/);
        if (m) return m[2] + '-' + m[1];
        m = s.match(/^([a-zA-Z]+)[-\s](\d{4})$/);
        if (m) { const mn = monthNames[m[1].toLowerCase()]; if (mn) return m[2] + '-' + mn; }
        m = s.match(/^([a-zA-Z]+)[-\s](\d{2})$/);
        if (m) { const mn = monthNames[m[1].toLowerCase()]; if (mn) return '20' + m[2] + '-' + mn; }
        m = s.match(/^(\d{4})[-\s]([a-zA-Z]+)$/);
        if (m) { const mn = monthNames[m[2].toLowerCase()]; if (mn) return m[1] + '-' + mn; }
        return null;
      };

      const parseDateToYM = (d) => {
        if (!d) return null;
        if (d instanceof Date && !isNaN(d)) {
          return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        }
        const s = String(d).trim();
        let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return m[1] + '-' + m[2];
        m = s.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})/);
        if (m) return m[3] + '-' + m[2];
        m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
        if (m && parseInt(m[2]) <= 12) return m[3] + '-' + String(m[2]).padStart(2, '0');
        return null;
      };

      const downloadGSTR1Template = () => {
        const XLSX = window.XLSX;
        if (!XLSX) {
          alert("XLSX library not loaded yet.");
          return;
        }
        const wb = XLSX.utils.book_new();
        const summaryData = [
          ['Month', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess', 'Total Invoice Value'],
          ['Apr-2025', 350000, 18000, 9000, 9000, 0, 386000],
          ['May-2025', 420000, 21600, 10800, 10800, 0, 463200],
          ['Jun-2025', 380000, 19400, 9700, 9700, 0, 418800]
        ];
        const ws1 = XLSX.utils.aoa_to_sheet(summaryData);
        ws1['!cols'] = [{ wch: 14 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 18 }];
        XLSX.utils.book_append_sheet(wb, ws1, 'Monthly Summary');

        const invoiceData = [
          ['Invoice No', 'Invoice Date', 'Party Name', 'GSTIN', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess', 'Total'],
          ['INV-001', '05-04-2025', 'ABC Corp', '29ABCDE1234F1Z5', 50000, 2500, 2500, 0, 0, 55000],
          ['INV-002', '12-04-2025', 'XYZ Ltd', '36XYZAB5678G2H6', 75000, 3750, 3750, 0, 0, 82500],
          ['INV-003', '20-04-2025', 'PQR Traders', '37PQRST9012H3I7', 100000, 9000, 0, 0, 0, 109000]
        ];
        const ws2 = XLSX.utils.aoa_to_sheet(invoiceData);
        ws2['!cols'] = [{ wch: 12 }, { wch: 14 }, { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws2, 'Invoice Details');

        XLSX.writeFile(wb, 'GSTR1_Template.xlsx');
      };

      // Helper: handle file upload for Audit Module
      const handleFileUpload = (e, callback) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
          try {
            if (window.XLSX) {
              const dataBytes = new Uint8Array(evt.target.result);
              const wb = window.XLSX.read(dataBytes, { type: 'array', cellDates: true });
              const ws = wb.Sheets[wb.SheetNames[0]];
              const json = window.XLSX.utils.sheet_to_json(ws, { defval: '' });
              callback(json, file.name, Object.keys(json[0] || {}));
            } else {
              alert("XLSX library loading... please try again in a moment.");
            }
          } catch (err) {
            alert("Error reading file: " + err.message);
          }
        };
        reader.readAsArrayBuffer(file);
      };

      // 5A. Audit Main Dashboard (Card Selection Grid)
      if (!auditSubView) {
        const audits = [
          { id: 'bank', icon: '🏦', title: 'Bank Reconciliation', desc: 'Match bank statement entries with book transactions. Upload bank statement to auto-match.', tags: ['Statement Upload', 'Auto-Match'], color: '#3b82f6', bg: '#eff6ff' },
          { id: 'sales', icon: '📋', title: 'Sales vs GSTR-1', desc: 'Compare monthly sales values against GSTR-1 filed returns.', tags: ['Monthly', 'GST Match'], color: '#059669', bg: '#ecfdf5' },
          { id: 'purchase', icon: '🛒', title: 'Purchase Audit', desc: 'Verify party-wise purchase ledger on monthly basis.', tags: ['Party-wise', 'Monthly'], color: '#7c3aed', bg: '#f5f3ff' },
          { id: 'cash', icon: '💰', title: 'Cash Verification', desc: 'Verify physical cash counts against book balance daily/weekly.', tags: ['Daily Count', 'Shortage'], color: '#d97706', bg: '#fffbeb' },
          { id: 'tds', icon: '📊', title: 'TDS/TCS Compliance', desc: 'Check TDS deductions against payment entries and 26AS data.', tags: ['26AS Match', 'Quarterly'], color: '#dc2626', bg: '#fef2f2' },
          { id: 'stock', icon: '📦', title: 'Stock Audit', desc: 'Reconcile physical stock counts with book inventory values.', tags: ['Physical Count', 'Variance'], color: '#ec4899', bg: '#fdf2f8' },
          { id: 'distexp', icon: '🏛️', title: 'District Expenditure Audit', desc: 'Verify district expenditure by unit, party and month against approved budgets.', tags: ['Unit-wise', 'Party-wise', 'Budget'], color: '#0891b2', bg: '#ecfeff' }
        ];

        return (
          <div>
            {renderExportToolbar('Audit Module', 'ddAuditMainTable')}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '16px', marginBottom: '20px' }}>
              {audits.map((a) => (
                <div
                  key={a.id}
                  className="audit-card"
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '16px',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)'
                  }}
                  onClick={() => {
                    setAuditSubView(a.id);
                    setAuditUploadedData(null);
                    setAuditPartyView(null);
                    setAuditVerifyReportFilter(null);
                    setAuditFilter('all');
                  }}
                >
                  <div className="audit-card-icon" style={{ background: a.bg, width: '40px', height: '40px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '22px', marginBottom: '10px' }}>
                    {a.icon}
                  </div>
                  <div className="audit-card-title" style={{ fontSize: '15px', fontWeight: 700, color: a.color, marginBottom: '4px' }}>
                    {a.title}
                  </div>
                  <div className="audit-card-desc" style={{ fontSize: '12px', color: '#64748b', marginBottom: '10px', lineHeight: 1.4 }}>
                    {a.desc}
                  </div>
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {a.tags.map((t, idx) => (
                      <span key={idx} className="audit-tag" style={{ background: a.bg, color: a.color, fontSize: '10px', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }

      // 5B. Bank Reconciliation Suite (12-Month Overview & Smart 4-Pass Matching Engine)
      if (auditSubView === 'bank') {
        const bankLedgersList = ["Axis Bank", "Axis Bank(Rental Account)-5460", "SBI A/C 1230", ...(bankLedgers || [])];
        const bankTxns = data.filter((r) => {
          const isExp = r.cat === 'Revenue Expenditure' || r.cat === 'District Expenditure' || (r.lg || '').toLowerCase().includes('charge') || (r.lg || '').toLowerCase().includes('fee') || (r.lg || '').toLowerCase().includes('expense');
          if (isExp) return false;
          return bankLedgersList.includes(r.lg) || (r.sh && r.sh.toLowerCase().includes('bank')) || (r.mh && r.mh.toLowerCase() === 'bank accounts');
        });
        const bankAccts = [...new Set(bankTxns.map((r) => r.lg))].filter(Boolean).sort();

        const activeAcct = auditBankSelect || (bankAccts.length > 0 ? bankAccts[0] : '');
        const bookTxns = data.filter((r) => r.lg === activeAcct).sort((a, b) => (a.d || '').localeCompare(b.d || ''));

        let bookOB = 0;
        const effOB = getEffectiveOB ? getEffectiveOB() : [];
        effOB.forEach((ob) => { if (ob.lg === activeAcct) bookOB += (ob.obDr || 0) - (ob.obCr || 0); });

        // Month parsing helper
        const getMonthNumber = (dateVal) => {
          if (!dateVal) return null;
          if (dateVal instanceof Date && !isNaN(dateVal)) return dateVal.getMonth() + 1;
          if (typeof dateVal === 'number') {
            const d = new Date((dateVal - 25569) * 86400000);
            if (!isNaN(d)) return d.getMonth() + 1;
          }
          const s = String(dateVal).trim();
          let m = s.match(/^(\d{4})[-\/](\d{1,2})/);
          if (m) return parseInt(m[2], 10);
          m = s.match(/^\d{1,2}[-\/](\d{1,2})[-\/]\d{4}/);
          if (m) return parseInt(m[1], 10);
          const monthMap = {
            jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
            apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
            aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
            nov: 11, november: 11, dec: 12, december: 12
          };
          const low = s.toLowerCase();
          for (const k in monthMap) {
            if (low.startsWith(k) || low.includes(k)) return monthMap[k];
          }
          try {
            const d = new Date(s);
            if (!isNaN(d)) return d.getMonth() + 1;
          } catch (e) { }
          return null;
        };

        const YEAR_MONTHS = [
          { m: 4, name: 'April', short: 'Apr' },
          { m: 5, name: 'May', short: 'May' },
          { m: 6, name: 'June', short: 'Jun' },
          { m: 7, name: 'July', short: 'Jul' },
          { m: 8, name: 'August', short: 'Aug' },
          { m: 9, name: 'September', short: 'Sep' },
          { m: 10, name: 'October', short: 'Oct' },
          { m: 11, name: 'November', short: 'Nov' },
          { m: 12, name: 'December', short: 'Dec' },
          { m: 1, name: 'January', short: 'Jan' },
          { m: 2, name: 'February', short: 'Feb' },
          { m: 3, name: 'March', short: 'Mar' }
        ];

        // 12-Month Running Calculation (April to March)
        let runningBal = bookOB;
        const monthlyBreakdown = YEAR_MONTHS.map((mo) => {
          const mNum = mo.m;
          const mTxns = bookTxns.filter((r) => getMonthNumber(r.d) === mNum);
          const mCount = mTxns.length;
          const mDr = mTxns.reduce((s, r) => s + (r.dr || 0), 0);
          const mCr = mTxns.reduce((s, r) => s + (r.cr || 0), 0);
          const opBal = runningBal;
          const clBal = opBal + mDr - mCr;
          runningBal = clBal;

          const savedBankBalStr = monthlyBankBalances[`${activeAcct}_${mNum}`];
          const hasBankBal = savedBankBalStr !== undefined && savedBankBalStr !== '' && !isNaN(Number(savedBankBalStr));
          const bankBal = hasBankBal ? Number(savedBankBalStr) : null;
          const diff = bankBal !== null ? (bankBal - clBal) : null;

          return {
            monthNum: mNum,
            monthName: mo.name,
            monthShort: mo.short,
            txns: mTxns,
            count: mCount,
            dr: mDr,
            cr: mCr,
            openingBookBal: opBal,
            closingBookBal: clBal,
            bankBal: bankBal,
            diff: diff,
            isEntered: hasBankBal
          };
        });

        // Fixed 12-Month Breakdown (April to March)
        const totalYearCount = monthlyBreakdown.reduce((s, m) => s + m.count, 0);
        const totalYearDr = monthlyBreakdown.reduce((s, m) => s + m.dr, 0);
        const totalYearCr = monthlyBreakdown.reduce((s, m) => s + m.cr, 0);
        const finalClosingBookBal = runningBal;
        const enteredMonths = monthlyBreakdown.filter(m => m.bankBal !== null);
        const lastEnteredMonth = enteredMonths.length > 0 ? enteredMonths[enteredMonths.length - 1] : null;
        const totalBankBal = lastEnteredMonth ? lastEnteredMonth.bankBal : null;
        const totalDiff = totalBankBal !== null ? (totalBankBal - lastEnteredMonth.closingBookBal) : null;

        // Helper to download monthly template
        const downloadBankTemplate = () => {
          const XLSXLib = window.XLSX || XLSX;
          if (!XLSXLib) {
            alert("XLSX library not loaded yet.");
            return;
          }
          const wb = XLSXLib.utils.book_new();
          const templateData = [
            ['Month', 'Bank Statement Balance (₹)', 'Remarks'],
            ['April', '', ''],
            ['May', '', ''],
            ['June', '', ''],
            ['July', '', ''],
            ['August', '', ''],
            ['September', '', ''],
            ['October', '', ''],
            ['November', '', ''],
            ['December', '', ''],
            ['January', '', ''],
            ['February', '', ''],
            ['March', '', '']
          ];
          const ws = XLSXLib.utils.aoa_to_sheet(templateData);
          ws['!cols'] = [{ wch: 16 }, { wch: 28 }, { wch: 25 }];
          XLSXLib.utils.book_append_sheet(wb, ws, 'Monthly Bank Balance');
          XLSXLib.writeFile(wb, `Bank_Balance_Sheet_Template_${activeAcct || 'Bank'}.xlsx`);
        };

        // Smart upload parser for Statement / Monthly Sheet
        const handleBankFileUpload = (e) => {
          handleFileUpload(e, (json, fileName, headers) => {
            if (!json || json.length === 0) return;
            setAuditUploadedData({ rows: json, fileName, headers });

            const origHdrs = headers || Object.keys(json[0] || {});
            const hdrs = origHdrs.map(h => String(h).toLowerCase().trim());
            const findColIdx = (...names) => {
              for (let i = 0; i < hdrs.length; i++) {
                if (names.includes(hdrs[i])) return i;
              }
              for (let i = 0; i < hdrs.length; i++) {
                for (const n of names) {
                  if (hdrs[i].includes(n) || n.includes(hdrs[i])) return i;
                }
              }
              return -1;
            };

            const monthColIdx = findColIdx('month', 'period', 'month name', 'month / year', 'month-year');
            const balColIdx = findColIdx('bank balance', 'closing balance', 'statement balance', 'bank statement balance', 'balance', 'closing', 'bank statement', 'amount', 'balance sheet');

            if (monthColIdx !== -1 && balColIdx !== -1) {
              // Monthly Sheet Format
              const newMonthlyBals = { ...monthlyBankBalances };
              json.forEach(row => {
                const mRaw = String(row[origHdrs[monthColIdx]] || '').trim();
                const balRaw = String(row[origHdrs[balColIdx]] || '').replace(/[₹,\s]/g, '');
                const balNum = parseFloat(balRaw);
                const mNum = getMonthNumber(mRaw);
                if (mNum && !isNaN(balNum)) {
                  newMonthlyBals[`${activeAcct}_${mNum}`] = balNum;
                }
              });
              setMonthlyBankBalances(newMonthlyBals);
            } else {
              // Transaction Statement Format
              const dateColIdx = findColIdx('date', 'txn date', 'transaction date', 'value date', 'posting date');
              const balColIdxTxn = findColIdx('balance', 'closing balance', 'running balance', 'bal');
              if (dateColIdx !== -1 && balColIdxTxn !== -1) {
                const newMonthlyBals = { ...monthlyBankBalances };
                const rowsByMonth = {};
                json.forEach(row => {
                  const dVal = row[origHdrs[dateColIdx]];
                  const mNum = getMonthNumber(dVal);
                  if (mNum) {
                    if (!rowsByMonth[mNum]) rowsByMonth[mNum] = [];
                    rowsByMonth[mNum].push(row);
                  }
                });
                Object.entries(rowsByMonth).forEach(([mNum, mRows]) => {
                  const lastRow = mRows[mRows.length - 1];
                  const balVal = parseFloat(String(lastRow[origHdrs[balColIdxTxn]] || '0').replace(/[₹,\s]/g, ''));
                  if (!isNaN(balVal)) {
                    newMonthlyBals[`${activeAcct}_${mNum}`] = balVal;
                  }
                });
                setMonthlyBankBalances(newMonthlyBals);
              }
            }
          });
        };

        // =====================================================================
        // VIEW 1: 12-MONTH BANK AUDIT OVERVIEW (WHEN auditBankMonth === null)
        // =====================================================================
        if (auditBankMonth === null) {
          return (
            <div>
              <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
                ← Back to Audit
              </button>

              {renderExportToolbar(`12-Month Bank Audit - ${activeAcct}`, 'audit12MonthBankTable')}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', margin: '15px 0' }}>
                <div style={{ border: '2px dashed #6366f1', borderRadius: '12px', padding: '20px', textAlign: 'center', background: '#f5f3ff' }}>
                  <div style={{ fontSize: '28px', marginBottom: '6px' }}>📄</div>
                  <div style={{ fontWeight: 700, color: '#4f46e5', marginBottom: '4px', fontSize: '14px' }}>
                    Upload Bank Statement / Balance Sheet
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>
                    Drop Excel/CSV statement with transactions or 12-month closing balances
                  </div>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
                    <label style={{ background: '#6366f1', color: '#fff', padding: '7px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>
                      Browse File
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        style={{ display: 'none' }}
                        onChange={handleBankFileUpload}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={downloadBankTemplate}
                      style={{ background: '#fff', color: '#4f46e5', border: '1px solid #c7d2fe', padding: '7px 14px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
                      title="Download blank 12-month bank balance sheet template"
                    >
                      📥 Download 12-Month Template
                    </button>
                  </div>
                  {auditUploadedData && (
                    <div style={{ marginTop: '10px', fontSize: '12px', color: '#059669', fontWeight: 600 }}>
                      ✓ Loaded {auditUploadedData.rows.length} entries from {auditUploadedData.fileName}
                    </div>
                  )}
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', fontSize: '12px' }}>
                  <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '8px', fontSize: '13px' }}>🏦 12-Month Bank Audit Workflow</div>
                  <div style={{ color: '#475569', lineHeight: 1.6 }}>
                    <div><strong>1. 12 Months Breakdown:</strong> Fixed April to March order with voucher counts, debits, credits, and closing book balances.</div>
                    <div><strong>2. Upload Statement:</strong> Use the <strong>Upload</strong> buttons to import statement balances and auto-match vouchers.</div>
                    <div><strong>3. Difference & Variance:</strong> Real-time difference calculation (<span style={{ color: '#059669', fontWeight: 600 }}>✓ Matched</span> / <span style={{ color: '#dc2626', fontWeight: 600 }}>Variance</span>).</div>
                    <div><strong>4. Month Drill Down:</strong> Click on any <strong>Month Name</strong> (e.g. <em>April →</em>) to drill down into granular vouchers and 4-Pass Smart Matching.</div>
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: '6px' }}>
                  SELECT BANK ACCOUNT
                </label>
                <select
                  value={activeAcct}
                  onChange={(e) => setAuditBankSelect(e.target.value)}
                  style={{ padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', minWidth: '260px', fontWeight: 600, color: '#1e293b', background: '#fff' }}
                >
                  <option value="">-- Select Account --</option>
                  {bankAccts.map((a, i) => (
                    <option key={i} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              <div className="dd-summary">
                <div className="dd-summary-card"><div className="dd-sum-label">Opening Balance</div><div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(bookOB)}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Total Debit</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalYearDr)}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Total Credit</div><div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalYearCr)}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Closing Book Balance</div><div className={`dd-sum-val ${finalClosingBookBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(finalClosingBookBal)}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Statement Balance</div><div className="dd-sum-val" style={{ color: '#7c3aed' }}>{totalBankBal !== null ? fmtINR(totalBankBal) : '—'}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Total Difference</div><div className="dd-sum-val" style={{ color: totalDiff !== null ? (Math.abs(totalDiff) < 0.01 ? '#059669' : '#dc2626') : '#94a3b8' }}>{totalDiff !== null ? (Math.abs(totalDiff) < 0.01 ? '₹0.00' : fmtINR(totalDiff)) : '—'}</div></div>
              </div>

              <table className="dd-account-table" id="audit12MonthBankTable">
                <thead>
                  <tr>
                    <th style={{ width: '140px' }}>Month</th>
                    <th style={{ textAlign: 'center', width: '90px' }}>Count</th>
                    <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                    <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                    <th style={{ textAlign: 'right' }}>Closing Book Balance (₹)</th>
                    <th style={{ textAlign: 'right', minWidth: '240px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                        <span>Bank Statement Balance (₹)</span>
                        <label
                          style={{
                            background: '#7c3aed',
                            color: '#fff',
                            padding: '3px 9px',
                            borderRadius: '5px',
                            cursor: 'pointer',
                            fontSize: '11px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            boxShadow: '0 1px 3px rgba(124, 58, 237, 0.3)'
                          }}
                          title="Upload Bank Statement or Monthly Balance Sheet"
                          onClick={(e) => e.stopPropagation()}
                        >
                          📤 Upload
                          <input
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            style={{ display: 'none' }}
                            onChange={handleBankFileUpload}
                          />
                        </label>
                      </div>
                    </th>
                    <th style={{ textAlign: 'right', width: '140px' }}>Difference (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyBreakdown.map((row, i) => (
                    <tr
                      key={i}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setAuditBankMonth(row.monthNum)}
                      title={`Click ${row.monthName} to drill down into monthly reconciliation`}
                    >
                      <td style={{ fontWeight: 700 }}>
                        <span
                          style={{
                            color: '#4f46e5',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontWeight: 700
                          }}
                        >
                          <span>{row.monthName}</span>
                          <span style={{ fontSize: '13px', color: '#6366f1' }}>→</span>
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '12px', fontSize: '11.5px', fontWeight: 600 }}>
                          {row.count}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', color: row.dr > 0 ? '#dc2626' : '#94a3b8', fontWeight: 600 }}>
                        {row.dr > 0 ? fmtINR(row.dr) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', color: row.cr > 0 ? '#059669' : '#94a3b8', fontWeight: 600 }}>
                        {row.cr > 0 ? fmtINR(row.cr) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#1e293b' }}>
                        {fmtINR(row.closingBookBal)}
                      </td>
                      <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        {row.bankBal !== null ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontWeight: 700, color: '#7c3aed', fontSize: '12.5px' }}>
                              {fmtINR(row.bankBal)}
                            </span>
                            <label
                              style={{
                                background: '#f5f3ff',
                                color: '#7c3aed',
                                border: '1px solid #ddd6fe',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '10px',
                                fontWeight: 600,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '2px'
                              }}
                              title="Re-upload statement / balance sheet"
                            >
                              📤
                              <input
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                style={{ display: 'none' }}
                                onChange={handleBankFileUpload}
                              />
                            </label>
                          </div>
                        ) : (
                          <label
                            style={{
                              background: '#f5f3ff',
                              color: '#6366f1',
                              border: '1px dashed #c7d2fe',
                              padding: '3px 10px',
                              borderRadius: '5px',
                              cursor: 'pointer',
                              fontSize: '11px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              transition: 'all 0.15s'
                            }}
                            title="Upload statement / balance sheet for this month"
                          >
                            <span>📤</span>
                            <span>Upload</span>
                            <input
                              type="file"
                              accept=".xlsx,.xls,.csv"
                              style={{ display: 'none' }}
                              onChange={handleBankFileUpload}
                            />
                          </label>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>
                        {row.diff === null ? (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        ) : Math.abs(row.diff) < 0.01 ? (
                          <span className="audit-tag" style={{ background: '#dcfce7', color: '#166534', fontSize: '11px', padding: '3px 8px', borderRadius: '4px' }}>
                            ✓ Matched
                          </span>
                        ) : row.diff > 0 ? (
                          <span className="audit-tag" style={{ background: '#fef3c7', color: '#92400e', fontSize: '11px', padding: '3px 8px', borderRadius: '4px' }}>
                            +{fmtINR(row.diff)}
                          </span>
                        ) : (
                          <span className="audit-tag" style={{ background: '#fee2e2', color: '#991b1b', fontSize: '11px', padding: '3px 8px', borderRadius: '4px' }}>
                            {fmtINR(row.diff)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1', fontWeight: 700 }}>
                    <td style={{ fontWeight: 800, color: '#0f172a' }}>TOTAL (12 Months)</td>
                    <td style={{ textAlign: 'center', color: '#0f172a' }}>{totalYearCount}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626' }}>{fmtINR(totalYearDr)}</td>
                    <td style={{ textAlign: 'right', color: '#059669' }}>{fmtINR(totalYearCr)}</td>
                    <td style={{ textAlign: 'right', color: '#0f172a' }}>{fmtINR(finalClosingBookBal)}</td>
                    <td style={{ textAlign: 'right', color: '#7c3aed' }}>{totalBankBal !== null ? fmtINR(totalBankBal) : '—'}</td>
                    <td style={{ textAlign: 'right', color: totalDiff !== null ? (Math.abs(totalDiff) < 0.01 ? '#059669' : '#dc2626') : '#94a3b8' }}>
                      {totalDiff !== null ? (Math.abs(totalDiff) < 0.01 ? '₹0.00' : fmtINR(totalDiff)) : '—'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        }

        // =====================================================================
        // VIEW 2: POST DRILL DOWN — MONTH LEVEL RECONCILIATION & TRANSACTIONS
        // =====================================================================
        const selectedMonthObj = YEAR_MONTHS.find(m => m.m === auditBankMonth) || { m: auditBankMonth, name: `Month ${auditBankMonth}`, short: `M${auditBankMonth}` };
        const selectedMonthData = monthlyBreakdown.find(m => m.monthNum === auditBankMonth) || {
          count: 0, dr: 0, cr: 0, openingBookBal: bookOB, closingBookBal: bookOB, bankBal: null, diff: null
        };

        const monthBookTxns = bookTxns.filter((r) => getMonthNumber(r.d) === auditBankMonth);
        const monthBookOB = selectedMonthData.openingBookBal;
        const monthBookBalance = selectedMonthData.closingBookBal;

        // Perform 4-pass reconciliation if file uploaded
        let matched = [], unmatchedBook = [], unmatchedStmt = [];
        let methodCounts = {};

        if (auditUploadedData && auditUploadedData.rows) {
          const hdrs = auditUploadedData.headers || Object.keys(auditUploadedData.rows[0] || {});
          const findCol = (...names) => {
            for (const n of names) {
              const f = hdrs.find(h => h.toLowerCase().trim() === n.toLowerCase());
              if (f) return f;
            }
            for (const n of names) {
              const f = hdrs.find(h => h.toLowerCase().includes(n.toLowerCase()));
              if (f) return f;
            }
            return null;
          };

          const colDate = findCol('Date', 'Txn Date', 'Transaction Date', 'Value Date', 'Posting Date');
          const colDesc = findCol('Description', 'Narration', 'Particulars', 'Details', 'Remarks');
          const colDebit = findCol('Debit', 'Withdrawal', 'Withdrawals', 'Dr');
          const colCredit = findCol('Credit', 'Deposit', 'Deposits', 'Cr');
          const colAmount = findCol('Amount', 'Txn Amount', 'Transaction Amount');
          const colUTR = findCol('UTR', 'UTR No', 'UTR Number', 'Reference No', 'Ref No', 'Cheque No', 'Chq No');
          const colUPI = findCol('UPI ID', 'UPI', 'Remitter UPI', 'Beneficiary UPI', 'VPA');

          const stmtEntries = [];
          auditUploadedData.rows.forEach((row, idx) => {
            const dateVal = row[colDate];
            let dateStr = '';
            if (dateVal instanceof Date) dateStr = dateVal.toISOString().slice(0, 10);
            else if (typeof dateVal === 'number') { const d = new Date((dateVal - 25569) * 86400000); dateStr = d.toISOString().slice(0, 10); }
            else if (typeof dateVal === 'string') {
              const s = dateVal.trim();
              const dm = s.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})/);
              if (dm) dateStr = dm[3] + '-' + dm[2] + '-' + dm[1];
              else { try { const d = new Date(s); if (!isNaN(d)) dateStr = d.toISOString().slice(0, 10); } catch (e) { } }
            }
            if (!dateStr) return;

            // Filter statement entries to selected month if date matches
            const sMonth = getMonthNumber(dateStr);
            if (sMonth && sMonth !== auditBankMonth) return;

            let dr = 0, cr = 0;
            if (colDebit && colCredit) {
              dr = parseFloat(String(row[colDebit] || '0').replace(/[₹,\s]/g, '')) || 0;
              cr = parseFloat(String(row[colCredit] || '0').replace(/[₹,\s]/g, '')) || 0;
            } else if (colAmount) {
              const amt = parseFloat(String(row[colAmount] || '0').replace(/[₹,\s]/g, '')) || 0;
              if (amt > 0) cr = amt; else dr = Math.abs(amt);
            }
            const desc = colDesc ? String(row[colDesc] || '').trim() : '';
            const utr = colUTR ? String(row[colUTR] || '').trim() : extractUTR(desc);
            const upi = colUPI ? String(row[colUPI] || '').trim() : extractUPI(desc);

            stmtEntries.push({ idx, d: dateStr, desc, utr, upi, dr, cr, matched: false });
          });

          const bookMatched = monthBookTxns.map((r, i) => {
            const bookDesc = [r.vn || '', r.di || '', r.lg || '', r.sh || ''].join(' ');
            return {
              ...r, idx: i, matched: false,
              utr: extractUTR(bookDesc),
              upi: extractUPI(bookDesc),
              bookDesc: bookDesc
            };
          });

          // ===================================================================
          // SMART 4-PASS MATCHING ENGINE (Rules from Image 4)
          // ===================================================================

          // PASS 1: UTR / Ref No — exact reference match
          bookMatched.forEach((bk) => {
            if (bk.matched || !bk.utr) return;
            for (let s of stmtEntries) {
              if (s.matched || !s.utr) continue;
              if (bk.utr.toLowerCase() === s.utr.toLowerCase() || s.desc.toLowerCase().includes(bk.utr.toLowerCase()) || bk.bookDesc.toLowerCase().includes(s.utr.toLowerCase())) {
                bk.matched = true; s.matched = true;
                matched.push({ book: bk, stmt: s, method: 'PASS 1: UTR / Ref No' });
                break;
              }
            }
          });

          // PASS 2: UPI ID + amount match
          bookMatched.forEach((bk) => {
            if (bk.matched || !bk.upi) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            for (let s of stmtEntries) {
              if (s.matched || !s.upi) continue;
              if (bk.upi.toLowerCase() === s.upi.toLowerCase() || s.desc.toLowerCase().includes(bk.upi.toLowerCase())) {
                const sAmt = s.dr > 0 ? s.dr : s.cr;
                if (Math.abs(amt - sAmt) < 0.01) {
                  bk.matched = true; s.matched = true;
                  matched.push({ book: bk, stmt: s, method: 'PASS 2: UPI ID' });
                  break;
                }
              }
            }
          });

          // PASS 3: Amount + Date (exact & ±3 days)
          // 3A: Exact Date + Amount match
          bookMatched.forEach((bk) => {
            if (bk.matched) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            for (let s of stmtEntries) {
              if (s.matched) continue;
              const sAmt = s.dr > 0 ? s.dr : s.cr;
              if (Math.abs(amt - sAmt) < 0.01 && bk.d === s.d) {
                bk.matched = true; s.matched = true;
                matched.push({ book: bk, stmt: s, method: 'PASS 3: Amount + Date' });
                break;
              }
            }
          });

          // 3B: Amount match within ±3 days
          bookMatched.forEach((bk) => {
            if (bk.matched) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            for (let s of stmtEntries) {
              if (s.matched) continue;
              const sAmt = s.dr > 0 ? s.dr : s.cr;
              if (Math.abs(amt - sAmt) < 0.01) {
                const dayDiff = Math.abs(new Date(bk.d) - new Date(s.d)) / 86400000;
                if (dayDiff <= 3) {
                  bk.matched = true; s.matched = true;
                  matched.push({ book: bk, stmt: s, method: 'PASS 3: Amount + Date (±3d)' });
                  break;
                }
              }
            }
          });

          // PASS 4: Description similarity + amount
          bookMatched.forEach((bk) => {
            if (bk.matched) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            const stopWords = ['paid', 'being', 'charges', 'charge', 'bank', 'from', 'to', 'for', 'and', 'the', 'account', 'a/c', 'transfer', 'towards', 'amount', 'with', 'rtgs', 'neft', 'imps', 'chq', 'cheque'];
            const bkWords = bk.bookDesc.toLowerCase().split(/[\s,\.\-\/\(\)]+/).filter(w => w.length >= 3 && !stopWords.includes(w));
            if (bkWords.length === 0) return;

            let bestMatch = null, bestScore = 0;
            for (let s of stmtEntries) {
              if (s.matched) continue;
              const sAmt = s.dr > 0 ? s.dr : s.cr;
              if (Math.abs(amt - sAmt) >= 0.01) continue;

              const dayDiff = Math.abs(new Date(bk.d) - new Date(s.d)) / 86400000;
              if (dayDiff > 7) continue;

              const sWords = s.desc.toLowerCase().split(/[\s,\.\-\/\(\)]+/).filter(w => w.length >= 3 && !stopWords.includes(w));
              let score = 0;
              bkWords.forEach(w => {
                if (sWords.some(sw => sw.includes(w) || w.includes(sw))) score += 2;
              });
              if (score > bestScore) {
                bestScore = score;
                bestMatch = s;
              }
            }
            if (bestMatch && bestScore >= 2) {
              bk.matched = true;
              bestMatch.matched = true;
              matched.push({ book: bk, stmt: bestMatch, method: 'PASS 4: Description' });
            }
          });

          bookMatched.filter(b => !b.matched).forEach(b => unmatchedBook.push(b));
          stmtEntries.filter(s => !s.matched).forEach(s => unmatchedStmt.push(s));
          matched.forEach(m => { methodCounts[m.method] = (methodCounts[m.method] || 0) + 1; });
        }

        return (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <button className="dd-back-btn" onClick={() => setAuditBankMonth(null)} style={{ margin: 0 }}>
                ← Back to 12-Month Overview
              </button>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#4f46e5' }}>
                Reconciling: {activeAcct} — {selectedMonthObj.name}
              </div>
            </div>

            {renderExportToolbar(`Bank Reconciliation - ${activeAcct} - ${selectedMonthObj.name}`, 'auditBankRecTable')}

            <div style={{ marginBottom: '16px', marginTop: '12px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: '6px' }}>
                SELECT BANK ACCOUNT
              </label>
              <select
                value={activeAcct}
                onChange={(e) => setAuditBankSelect(e.target.value)}
                style={{ padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', minWidth: '260px' }}
              >
                <option value="">-- Select Account --</option>
                {bankAccts.map((a, i) => (
                  <option key={i} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <div className="dd-summary">
              <div className="dd-summary-card"><div className="dd-sum-label">Month Opening Bal</div><div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(monthBookOB)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Month Debit</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(selectedMonthData.dr)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Month Credit</div><div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(selectedMonthData.cr)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Closing Book Balance</div><div className={`dd-sum-val ${monthBookBalance >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(monthBookBalance)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Statement Balance</div><div className="dd-sum-val" style={{ color: '#7c3aed' }}>{selectedMonthData.bankBal !== null ? fmtINR(selectedMonthData.bankBal) : '—'}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Month Difference</div><div className="dd-sum-val" style={{ color: selectedMonthData.diff !== null ? (Math.abs(selectedMonthData.diff) < 0.01 ? '#059669' : '#dc2626') : '#94a3b8' }}>{selectedMonthData.diff !== null ? (Math.abs(selectedMonthData.diff) < 0.01 ? '₹0.00' : fmtINR(selectedMonthData.diff)) : '—'}</div></div>
            </div>

            {/* 4-Pass Smart Matching Rules Display */}
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '12px 16px',
              margin: '16px 0'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
                <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>⚡ 4-Pass Smart Matching Rules</span>
                  <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>(Auto-reconciliation engine)</span>
                </div>
                {auditUploadedData && (
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#059669', background: '#dcfce7', padding: '2px 8px', borderRadius: '4px' }}>
                    {matched.length} Matched / {monthBookTxns.length + (auditUploadedData.rows || []).length} Total
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                <div style={{ background: '#fff', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '10px 12px', borderLeft: '4px solid #16a34a' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                    <span style={{ fontWeight: 700, fontSize: '11.5px', color: '#15803d' }}>PASS 1: UTR / Ref No</span>
                    {auditUploadedData && (
                      <span style={{ background: '#dcfce7', color: '#166534', fontSize: '10.5px', fontWeight: 700, padding: '1px 6px', borderRadius: '10px' }}>
                        {matched.filter(m => m.method.includes('PASS 1')).length}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '11px', color: '#475569', lineHeight: 1.3 }}>
                    Exact reference, Cheque No, or UTR/IMPS/NEFT match
                  </div>
                </div>

                <div style={{ background: '#fff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '10px 12px', borderLeft: '4px solid #2563eb' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                    <span style={{ fontWeight: 700, fontSize: '11.5px', color: '#1d4ed8' }}>PASS 2: UPI ID</span>
                    {auditUploadedData && (
                      <span style={{ background: '#dbeafe', color: '#1e40af', fontSize: '10.5px', fontWeight: 700, padding: '1px 6px', borderRadius: '10px' }}>
                        {matched.filter(m => m.method.includes('PASS 2')).length}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '11px', color: '#475569', lineHeight: 1.3 }}>
                    VPA / UPI handle match + exact transaction amount
                  </div>
                </div>

                <div style={{ background: '#fff', border: '1px solid #fed7aa', borderRadius: '8px', padding: '10px 12px', borderLeft: '4px solid #ea580c' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                    <span style={{ fontWeight: 700, fontSize: '11.5px', color: '#c2410c' }}>PASS 3: Amount + Date</span>
                    {auditUploadedData && (
                      <span style={{ background: '#ffedd5', color: '#9a3412', fontSize: '10.5px', fontWeight: 700, padding: '1px 6px', borderRadius: '10px' }}>
                        {matched.filter(m => m.method.includes('PASS 3')).length}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '11px', color: '#475569', lineHeight: 1.3 }}>
                    Exact amount match within ±3 days clearing window
                  </div>
                </div>

                <div style={{ background: '#fff', border: '1px solid #e9d5ff', borderRadius: '8px', padding: '10px 12px', borderLeft: '4px solid #9333ea' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                    <span style={{ fontWeight: 700, fontSize: '11.5px', color: '#7e22ce' }}>PASS 4: Description</span>
                    {auditUploadedData && (
                      <span style={{ background: '#f3e8ff', color: '#6b21a8', fontSize: '10.5px', fontWeight: 700, padding: '1px 6px', borderRadius: '10px' }}>
                        {matched.filter(m => m.method.includes('PASS 4')).length}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '11px', color: '#475569', lineHeight: 1.3 }}>
                    Party narration & keyword overlap + amount match
                  </div>
                </div>
              </div>
            </div>

            {/* 5 Dedicated Interactive Options: Matched, Unmatched, Missed in Tally, Missed in Bank Statement, Difference */}
            <div style={{ display: 'flex', gap: '8px', margin: '20px 0 16px 0', borderBottom: '2px solid #e2e8f0', paddingBottom: '14px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className={`audit-filter-btn ${bankDetailTab === 'matched' ? 'active' : ''}`}
                onClick={() => setBankDetailTab('matched')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: bankDetailTab === 'matched' ? '2px solid #059669' : '1px solid #cbd5e1',
                  background: bankDetailTab === 'matched' ? '#ecfdf5' : '#fff',
                  color: bankDetailTab === 'matched' ? '#065f46' : '#475569',
                  boxShadow: bankDetailTab === 'matched' ? '0 2px 6px rgba(5, 150, 105, 0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>✅ Matched</span>
                <span style={{
                  background: bankDetailTab === 'matched' ? '#059669' : '#e2e8f0',
                  color: bankDetailTab === 'matched' ? '#fff' : '#475569',
                  padding: '2px 7px',
                  borderRadius: '12px',
                  fontSize: '10.5px',
                  fontWeight: 700
                }}>
                  {matched.length}
                </span>
              </button>

              <button
                type="button"
                className={`audit-filter-btn ${bankDetailTab === 'unmatched' ? 'active' : ''}`}
                onClick={() => setBankDetailTab('unmatched')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: bankDetailTab === 'unmatched' ? '2px solid #f59e0b' : '1px solid #cbd5e1',
                  background: bankDetailTab === 'unmatched' ? '#fffbeb' : '#fff',
                  color: bankDetailTab === 'unmatched' ? '#92400e' : '#475569',
                  boxShadow: bankDetailTab === 'unmatched' ? '0 2px 6px rgba(245, 158, 11, 0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>⚠️ Unmatched</span>
                <span style={{
                  background: bankDetailTab === 'unmatched' ? '#f59e0b' : '#e2e8f0',
                  color: bankDetailTab === 'unmatched' ? '#fff' : '#475569',
                  padding: '2px 7px',
                  borderRadius: '12px',
                  fontSize: '10.5px',
                  fontWeight: 700
                }}>
                  {auditUploadedData ? (unmatchedBook.length + unmatchedStmt.length) : monthBookTxns.length}
                </span>
              </button>

              <button
                type="button"
                className={`audit-filter-btn ${bankDetailTab === 'missed_tally' ? 'active' : ''}`}
                onClick={() => setBankDetailTab('missed_tally')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: bankDetailTab === 'missed_tally' ? '2px solid #d97706' : '1px solid #cbd5e1',
                  background: bankDetailTab === 'missed_tally' ? '#fef3c7' : '#fff',
                  color: bankDetailTab === 'missed_tally' ? '#92400e' : '#475569',
                  boxShadow: bankDetailTab === 'missed_tally' ? '0 2px 6px rgba(217, 119, 6, 0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>📥 Missed in Tally</span>
                <span style={{
                  background: bankDetailTab === 'missed_tally' ? '#d97706' : '#e2e8f0',
                  color: bankDetailTab === 'missed_tally' ? '#fff' : '#475569',
                  padding: '2px 7px',
                  borderRadius: '12px',
                  fontSize: '10.5px',
                  fontWeight: 700
                }}>
                  {unmatchedStmt.length}
                </span>
              </button>

              <button
                type="button"
                className={`audit-filter-btn ${bankDetailTab === 'missed_bank' ? 'active' : ''}`}
                onClick={() => setBankDetailTab('missed_bank')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: bankDetailTab === 'missed_bank' ? '2px solid #dc2626' : '1px solid #cbd5e1',
                  background: bankDetailTab === 'missed_bank' ? '#fef2f2' : '#fff',
                  color: bankDetailTab === 'missed_bank' ? '#991b1b' : '#475569',
                  boxShadow: bankDetailTab === 'missed_bank' ? '0 2px 6px rgba(220, 38, 38, 0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>❌ Missed in Bank Statement</span>
                <span style={{
                  background: bankDetailTab === 'missed_bank' ? '#dc2626' : '#e2e8f0',
                  color: bankDetailTab === 'missed_bank' ? '#fff' : '#475569',
                  padding: '2px 7px',
                  borderRadius: '12px',
                  fontSize: '10.5px',
                  fontWeight: 700
                }}>
                  {unmatchedBook.length}
                </span>
              </button>

              <button
                type="button"
                className={`audit-filter-btn ${bankDetailTab === 'difference' ? 'active' : ''}`}
                onClick={() => setBankDetailTab('difference')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  border: bankDetailTab === 'difference' ? '2px solid #7c3aed' : '1px solid #cbd5e1',
                  background: bankDetailTab === 'difference' ? '#f5f3ff' : '#fff',
                  color: bankDetailTab === 'difference' ? '#5b21b6' : '#475569',
                  boxShadow: bankDetailTab === 'difference' ? '0 2px 6px rgba(124, 58, 237, 0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>⚖️ Difference</span>
                <span style={{
                  background: selectedMonthData.diff !== null && Math.abs(selectedMonthData.diff) < 0.01 ? '#059669' : selectedMonthData.diff !== null ? '#dc2626' : '#94a3b8',
                  color: '#fff',
                  padding: '2px 7px',
                  borderRadius: '12px',
                  fontSize: '10.5px',
                  fontWeight: 700
                }}>
                  {selectedMonthData.diff !== null ? (Math.abs(selectedMonthData.diff) < 0.01 ? '₹0.00' : fmtINR(selectedMonthData.diff)) : '—'}
                </span>
              </button>
            </div>

            {/* TAB 1: MATCHED TRANSACTIONS */}
            {bankDetailTab === 'matched' && (
              <div>
                {matched.length > 0 ? (
                  <div>
                    <div style={{ fontSize: '13px', color: '#065f46', background: '#ecfdf5', padding: '8px 14px', borderRadius: '6px', marginBottom: '12px', fontWeight: 600, border: '1px solid #a7f3d0' }}>
                      ✓ {matched.length} transactions automatically matched between Tally Books and Bank Statement using 4-Pass Smart Matching.
                    </div>
                    <table className="dd-account-table" id="auditBankRecTable">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Book Description</th>
                          <th>Bank Narration</th>
                          <th>UTR / Ref</th>
                          <th>UPI ID</th>
                          <th style={{ textAlign: 'right' }}>Book Amt (₹)</th>
                          <th style={{ textAlign: 'right' }}>Bank Amt (₹)</th>
                          <th style={{ textAlign: 'center' }}>Match Rule</th>
                          <th style={{ textAlign: 'center' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {matched.map((m, i) => {
                          const bookAmt = m.book.dr > 0 ? m.book.dr : m.book.cr;
                          const stmtAmt = m.stmt.dr > 0 ? m.stmt.dr : m.stmt.cr;
                          const passColor = m.method.includes('PASS 1') ? '#166534' : m.method.includes('PASS 2') ? '#1e40af' : m.method.includes('PASS 3') ? '#92400e' : '#6b21a8';
                          const passBg = m.method.includes('PASS 1') ? '#dcfce7' : m.method.includes('PASS 2') ? '#dbeafe' : m.method.includes('PASS 3') ? '#fef3c7' : '#f3e8ff';
                          return (
                            <tr key={`m_${i}`}>
                              <td>{formatDate(m.book.d)}</td>
                              <td className="acct-name">{m.book.lg}</td>
                              <td style={{ fontSize: '11px' }}>{m.stmt.desc}</td>
                              <td style={{ fontSize: '11px', color: '#6366f1' }}>{m.book.utr || m.stmt.utr || '-'}</td>
                              <td style={{ fontSize: '11px', color: '#0891b2' }}>{m.book.upi || m.stmt.upi || '-'}</td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(bookAmt)}</td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(stmtAmt)}</td>
                              <td style={{ textAlign: 'center' }}>
                                <span className="audit-tag" style={{ background: passBg, color: passColor, fontSize: '10.5px', padding: '2px 7px', borderRadius: '4px', fontWeight: 600 }}>
                                  {m.method}
                                </span>
                              </td>
                              <td style={{ textAlign: 'center' }}><span className="audit-tag audit-status-matched">✓ Matched</span></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '40px 20px', background: '#f8fafc', borderRadius: '10px', border: '1px dashed #cbd5e1' }}>
                    <div style={{ fontSize: '32px', marginBottom: '8px' }}>🔍</div>
                    <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '15px', marginBottom: '4px' }}>
                      {auditUploadedData ? 'No Matched Transactions Found' : 'Bank Statement Not Uploaded Yet'}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#64748b', maxWidth: '460px', margin: '0 auto 16px auto', lineHeight: 1.5 }}>
                      {auditUploadedData
                        ? `None of the Tally transactions in ${selectedMonthObj.name} matched the uploaded bank statement entries. Check the Unmatched tab for discrepancies.`
                        : `Upload your bank statement for ${selectedMonthObj.name} to run the 4-Pass Smart Matching Engine (UTR, UPI, Amount ±3d, Description).`}
                    </div>
                    <label style={{ background: '#6366f1', color: '#fff', padding: '8px 18px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      📤 Upload Bank Statement
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        style={{ display: 'none' }}
                        onChange={handleBankFileUpload}
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: ALL UNMATCHED TRANSACTIONS */}
            {bankDetailTab === 'unmatched' && (
              <div>
                {auditUploadedData ? (
                  <div>
                    <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                      <button
                        className={`audit-filter-btn ${unmatchedSubTab === 'all' ? 'active' : ''}`}
                        onClick={() => setUnmatchedSubTab('all')}
                      >
                        All Unmatched ({unmatchedBook.length + unmatchedStmt.length})
                      </button>
                      <button
                        className={`audit-filter-btn ${unmatchedSubTab === 'book' ? 'active' : ''}`}
                        onClick={() => setUnmatchedSubTab('book')}
                      >
                        ❌ Missed in Bank Statement ({unmatchedBook.length})
                      </button>
                      <button
                        className={`audit-filter-btn ${unmatchedSubTab === 'stmt' ? 'active' : ''}`}
                        onClick={() => setUnmatchedSubTab('stmt')}
                      >
                        📥 Missed in Tally ({unmatchedStmt.length})
                      </button>
                    </div>

                    <table className="dd-account-table" id="auditBankRecTable">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Source</th>
                          <th>Particulars / Narration</th>
                          <th>UTR / Ref</th>
                          <th>UPI ID</th>
                          <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                          <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                          <th style={{ textAlign: 'center' }}>Reason / Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(unmatchedSubTab === 'all' || unmatchedSubTab === 'book') && unmatchedBook.map((b, i) => (
                          <tr key={`ub_${i}`} style={{ background: '#fef2f2' }}>
                            <td>{formatDate(b.d)}</td>
                            <td><span style={{ fontSize: '11px', fontWeight: 600, color: '#4f46e5' }}>📚 Books</span></td>
                            <td className="acct-name">{b.di || b.lg}</td>
                            <td style={{ fontSize: '11px', color: '#6366f1' }}>{b.utr || '-'}</td>
                            <td style={{ fontSize: '11px', color: '#0891b2' }}>{b.upi || '-'}</td>
                            <td style={{ textAlign: 'right', color: b.dr > 0 ? '#dc2626' : '#94a3b8', fontWeight: 600 }}>{b.dr > 0 ? fmtINR(b.dr) : '-'}</td>
                            <td style={{ textAlign: 'right', color: b.cr > 0 ? '#059669' : '#94a3b8', fontWeight: 600 }}>{b.cr > 0 ? fmtINR(b.cr) : '-'}</td>
                            <td style={{ textAlign: 'center' }}><span className="audit-tag audit-status-unmatched">Missed in Bank</span></td>
                          </tr>
                        ))}

                        {(unmatchedSubTab === 'all' || unmatchedSubTab === 'stmt') && unmatchedStmt.map((s, i) => (
                          <tr key={`us_${i}`} style={{ background: '#fffbeb' }}>
                            <td>{formatDate(s.d)}</td>
                            <td><span style={{ fontSize: '11px', fontWeight: 600, color: '#7c3aed' }}>🏦 Bank Stmt</span></td>
                            <td style={{ fontSize: '11.5px' }}>{s.desc}</td>
                            <td style={{ fontSize: '11px', color: '#6366f1' }}>{s.utr || '-'}</td>
                            <td style={{ fontSize: '11px', color: '#0891b2' }}>{s.upi || '-'}</td>
                            <td style={{ textAlign: 'right', color: s.dr > 0 ? '#dc2626' : '#94a3b8', fontWeight: 600 }}>{s.dr > 0 ? fmtINR(s.dr) : '-'}</td>
                            <td style={{ textAlign: 'right', color: s.cr > 0 ? '#059669' : '#94a3b8', fontWeight: 600 }}>{s.cr > 0 ? fmtINR(s.cr) : '-'}</td>
                            <td style={{ textAlign: 'center' }}><span className="audit-tag" style={{ background: '#fef3c7', color: '#92400e' }}>Missed in Tally</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: '13px', color: '#64748b', margin: '6px 0 12px 0' }}>
                      📋 Showing all <strong>{monthBookTxns.length}</strong> book transactions for <strong>{activeAcct}</strong> ({selectedMonthObj.name}). Upload bank statement to cross-verify.
                    </div>
                    <table className="dd-account-table" id="auditBankRecTable">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Description</th>
                          <th>Vch No</th>
                          <th>Vch Type</th>
                          <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                          <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                          <th style={{ textAlign: 'right' }}>Running Bal</th>
                          <th style={{ textAlign: 'center' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthBookTxns.length === 0 ? (
                          <tr>
                            <td colSpan="8" style={{ textAlign: 'center', color: '#94a3b8', padding: '24px 0' }}>
                              No transactions found for {activeAcct} in {selectedMonthObj.name}.
                            </td>
                          </tr>
                        ) : (
                          monthBookTxns.map((r, i) => (
                            <tr key={i}>
                              <td>{formatDate(r.d)}</td>
                              <td className="acct-name">{r.di || r.lg}</td>
                              <td style={{ fontSize: '11px', color: '#6366f1' }}>{r.vn || '-'}</td>
                              <td>{r.vt}</td>
                              <td style={{ textAlign: 'right', color: '#dc2626' }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                              <td style={{ textAlign: 'right', color: '#059669' }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(monthBookOB + monthBookTxns.slice(0, i + 1).reduce((s, x) => s + x.dr - x.cr, 0))}</td>
                              <td style={{ textAlign: 'center' }}><span className="audit-tag" style={{ background: '#f1f5f9', color: '#475569' }}>Unverified</span></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: MISSED IN TALLY (Bank entries missing from books) */}
            {bankDetailTab === 'missed_tally' && (
              <div>
                {auditUploadedData ? (
                  <div>
                    <div style={{ fontSize: '12.5px', color: '#92400e', background: '#fef3c7', padding: '8px 14px', borderRadius: '6px', marginBottom: '12px', fontWeight: 600, border: '1px solid #fde68a' }}>
                      📥 {unmatchedStmt.length} transactions appeared in the Bank Statement but were not found in Tally Books. (e.g. Bank charges, interest credits, direct customer UPIs).
                    </div>
                    {unmatchedStmt.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '32px', background: '#f8fafc', borderRadius: '8px', color: '#059669', fontWeight: 600 }}>
                        ✓ No missing entries in Tally! All bank statement transactions are recorded.
                      </div>
                    ) : (
                      <table className="dd-account-table" id="auditBankRecTable">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Bank Narration</th>
                            <th>UTR / Ref</th>
                            <th>UPI ID</th>
                            <th style={{ textAlign: 'right' }}>Withdrawal / Debit (₹)</th>
                            <th style={{ textAlign: 'right' }}>Deposit / Credit (₹)</th>
                            <th style={{ textAlign: 'center' }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {unmatchedStmt.map((s, i) => (
                            <tr key={`mt_${i}`} style={{ background: '#fffbeb' }}>
                              <td>{formatDate(s.d)}</td>
                              <td style={{ fontSize: '11.5px' }}>{s.desc}</td>
                              <td style={{ fontSize: '11px', color: '#6366f1' }}>{s.utr || '-'}</td>
                              <td style={{ fontSize: '11px', color: '#0891b2' }}>{s.upi || '-'}</td>
                              <td style={{ textAlign: 'right', color: s.dr > 0 ? '#dc2626' : '#94a3b8', fontWeight: 600 }}>{s.dr > 0 ? fmtINR(s.dr) : '-'}</td>
                              <td style={{ textAlign: 'right', color: s.cr > 0 ? '#059669' : '#94a3b8', fontWeight: 600 }}>{s.cr > 0 ? fmtINR(s.cr) : '-'}</td>
                              <td style={{ textAlign: 'center' }}><span className="audit-tag" style={{ background: '#fef3c7', color: '#92400e' }}>Missed in Tally</span></td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr style={{ background: '#fef3c7', fontWeight: 700 }}>
                            <td colSpan="4">TOTAL MISSED IN TALLY ({unmatchedStmt.length} items)</td>
                            <td style={{ textAlign: 'right', color: '#dc2626' }}>{fmtINR(unmatchedStmt.reduce((s, x) => s + (x.dr || 0), 0))}</td>
                            <td style={{ textAlign: 'right', color: '#059669' }}>{fmtINR(unmatchedStmt.reduce((s, x) => s + (x.cr || 0), 0))}</td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    )}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '36px 20px', background: '#f8fafc', borderRadius: '10px', border: '1px dashed #cbd5e1' }}>
                    <div style={{ fontSize: '30px', marginBottom: '6px' }}>📥</div>
                    <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '14px', marginBottom: '4px' }}>Upload Statement to Detect Entries Missed in Tally</div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>Upload your bank statement to identify unrecorded bank charges, interest, or direct transfers.</div>
                    <label style={{ background: '#d97706', color: '#fff', padding: '7px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>
                      📤 Upload Bank Statement
                      <input type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleBankFileUpload} />
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: MISSED IN BANK STATEMENT (Book entries missing from statement) */}
            {bankDetailTab === 'missed_bank' && (
              <div>
                {auditUploadedData ? (
                  <div>
                    <div style={{ fontSize: '12.5px', color: '#991b1b', background: '#fef2f2', padding: '8px 14px', borderRadius: '6px', marginBottom: '12px', fontWeight: 600, border: '1px solid #fecaca' }}>
                      ❌ {unmatchedBook.length} transactions recorded in Tally did not appear in the Bank Statement. (e.g. Unpresented cheques, uncleared deposits, timing delays).
                    </div>
                    {unmatchedBook.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '32px', background: '#f8fafc', borderRadius: '8px', color: '#059669', fontWeight: 600 }}>
                        ✓ All Tally transactions for this month have cleared in the Bank Statement!
                      </div>
                    ) : (
                      <table className="dd-account-table" id="auditBankRecTable">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Particulars / Ledger</th>
                            <th>Vch No</th>
                            <th>Vch Type</th>
                            <th>UTR / Ref</th>
                            <th>UPI ID</th>
                            <th style={{ textAlign: 'right' }}>Debit / Receipt (₹)</th>
                            <th style={{ textAlign: 'right' }}>Credit / Payment (₹)</th>
                            <th style={{ textAlign: 'center' }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {unmatchedBook.map((b, i) => (
                            <tr key={`mb_${i}`} style={{ background: '#fef2f2' }}>
                              <td>{formatDate(b.d)}</td>
                              <td className="acct-name">{b.di || b.lg}</td>
                              <td style={{ fontSize: '11px', color: '#6366f1' }}>{b.vn || '-'}</td>
                              <td>{b.vt}</td>
                              <td style={{ fontSize: '11px', color: '#6366f1' }}>{b.utr || '-'}</td>
                              <td style={{ fontSize: '11px', color: '#0891b2' }}>{b.upi || '-'}</td>
                              <td style={{ textAlign: 'right', color: b.dr > 0 ? '#dc2626' : '#94a3b8', fontWeight: 600 }}>{b.dr > 0 ? fmtINR(b.dr) : '-'}</td>
                              <td style={{ textAlign: 'right', color: b.cr > 0 ? '#059669' : '#94a3b8', fontWeight: 600 }}>{b.cr > 0 ? fmtINR(b.cr) : '-'}</td>
                              <td style={{ textAlign: 'center' }}><span className="audit-tag audit-status-unmatched">Missed in Bank</span></td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr style={{ background: '#fee2e2', fontWeight: 700 }}>
                            <td colSpan="6">TOTAL MISSED IN BANK ({unmatchedBook.length} items)</td>
                            <td style={{ textAlign: 'right', color: '#dc2626' }}>{fmtINR(unmatchedBook.reduce((s, x) => s + (x.dr || 0), 0))}</td>
                            <td style={{ textAlign: 'right', color: '#059669' }}>{fmtINR(unmatchedBook.reduce((s, x) => s + (x.cr || 0), 0))}</td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    )}
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: '13px', color: '#64748b', margin: '6px 0 12px 0' }}>
                      📋 Showing all <strong>{monthBookTxns.length}</strong> book transactions for <strong>{activeAcct}</strong> ({selectedMonthObj.name}). Upload bank statement to cross-check cleared entries.
                    </div>
                    <table className="dd-account-table" id="auditBankRecTable">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Description</th>
                          <th>Vch No</th>
                          <th>Vch Type</th>
                          <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                          <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                          <th style={{ textAlign: 'right' }}>Running Bal</th>
                          <th style={{ textAlign: 'center' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthBookTxns.map((r, i) => (
                          <tr key={i}>
                            <td>{formatDate(r.d)}</td>
                            <td className="acct-name">{r.di || r.lg}</td>
                            <td style={{ fontSize: '11px', color: '#6366f1' }}>{r.vn || '-'}</td>
                            <td>{r.vt}</td>
                            <td style={{ textAlign: 'right', color: '#dc2626' }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                            <td style={{ textAlign: 'right', color: '#059669' }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(monthBookOB + monthBookTxns.slice(0, i + 1).reduce((s, x) => s + x.dr - x.cr, 0))}</td>
                            <td style={{ textAlign: 'center' }}><span className="audit-tag" style={{ background: '#f1f5f9', color: '#475569' }}>Unverified</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: DIFFERENCE / BRS ANALYSIS */}
            {bankDetailTab === 'difference' && (
              <div>
                <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden', marginBottom: '20px' }}>
                  <div style={{ background: '#f8fafc', padding: '12px 16px', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '13.5px', color: '#1e293b' }}>
                    📊 Bank Reconciliation Statement (BRS) — {activeAcct} ({selectedMonthObj.name})
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '10px 16px', fontWeight: 600 }}>Balance as per Company Books (Tally)</td>
                        <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: '#1e293b' }}>{fmtINR(monthBookBalance)}</td>
                      </tr>
                      {auditUploadedData && (
                        <>
                          <tr style={{ borderBottom: '1px solid #f1f5f9', color: '#059669' }}>
                            <td style={{ padding: '8px 16px', paddingLeft: '32px' }}>
                              (+) Direct Deposits / Credits in Bank Statement not in Books ({unmatchedStmt.filter(s => s.cr > 0).length} items)
                            </td>
                            <td style={{ padding: '8px 16px', textAlign: 'right', fontWeight: 600 }}>
                              +{fmtINR(unmatchedStmt.filter(s => s.cr > 0).reduce((s, x) => s + x.cr, 0))}
                            </td>
                          </tr>
                          <tr style={{ borderBottom: '1px solid #f1f5f9', color: '#dc2626' }}>
                            <td style={{ padding: '8px 16px', paddingLeft: '32px' }}>
                              (-) Bank Charges / Debits in Bank Statement not in Books ({unmatchedStmt.filter(s => s.dr > 0).length} items)
                            </td>
                            <td style={{ padding: '8px 16px', textAlign: 'right', fontWeight: 600 }}>
                              -{fmtINR(unmatchedStmt.filter(s => s.dr > 0).reduce((s, x) => s + x.dr, 0))}
                            </td>
                          </tr>
                          <tr style={{ borderBottom: '1px solid #f1f5f9', color: '#059669' }}>
                            <td style={{ padding: '8px 16px', paddingLeft: '32px' }}>
                              (+) Cheques / Payments issued in Books not yet presented ({unmatchedBook.filter(b => b.cr > 0).length} items)
                            </td>
                            <td style={{ padding: '8px 16px', textAlign: 'right', fontWeight: 600 }}>
                              +{fmtINR(unmatchedBook.filter(b => b.cr > 0).reduce((s, x) => s + x.cr, 0))}
                            </td>
                          </tr>
                          <tr style={{ borderBottom: '1px solid #f1f5f9', color: '#dc2626' }}>
                            <td style={{ padding: '8px 16px', paddingLeft: '32px' }}>
                              (-) Deposits recorded in Books not yet credited by Bank ({unmatchedBook.filter(b => b.dr > 0).length} items)
                            </td>
                            <td style={{ padding: '8px 16px', textAlign: 'right', fontWeight: 600 }}>
                              -{fmtINR(unmatchedBook.filter(b => b.dr > 0).reduce((s, x) => s + x.dr, 0))}
                            </td>
                          </tr>
                        </>
                      )}
                      <tr style={{ borderBottom: '1px solid #f1f5f9', background: '#f8fafc' }}>
                        <td style={{ padding: '10px 16px', fontWeight: 600 }}>Bank Statement Balance</td>
                        <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 700, color: '#7c3aed' }}>
                          {selectedMonthData.bankBal !== null ? fmtINR(selectedMonthData.bankBal) : '—'}
                        </td>
                      </tr>
                      <tr style={{ background: selectedMonthData.diff !== null && Math.abs(selectedMonthData.diff) < 0.01 ? '#ecfdf5' : '#fef2f2' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: selectedMonthData.diff !== null && Math.abs(selectedMonthData.diff) < 0.01 ? '#065f46' : '#991b1b' }}>
                          Net Month Variance / Difference
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 800, fontSize: '14px', color: selectedMonthData.diff !== null && Math.abs(selectedMonthData.diff) < 0.01 ? '#059669' : '#dc2626' }}>
                          {selectedMonthData.diff !== null ? (Math.abs(selectedMonthData.diff) < 0.01 ? '✓ ₹0.00 (Fully Reconciled)' : fmtINR(selectedMonthData.diff)) : '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {auditUploadedData && (unmatchedBook.length > 0 || unmatchedStmt.length > 0) && (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#1e293b', marginBottom: '8px' }}>
                      📋 Itemized Discrepancy Breakdown
                    </div>
                    <table className="dd-account-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Type</th>
                          <th>Description</th>
                          <th style={{ textAlign: 'right' }}>Amount (₹)</th>
                          <th style={{ textAlign: 'center' }}>Impact on Variance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {unmatchedStmt.map((s, i) => {
                          const amt = s.dr > 0 ? s.dr : s.cr;
                          const isAdd = s.cr > 0;
                          return (
                            <tr key={`diff_s_${i}`}>
                              <td>{formatDate(s.d)}</td>
                              <td><span style={{ fontSize: '11px', color: '#7c3aed', fontWeight: 600 }}>Bank Entry</span></td>
                              <td>{s.desc}</td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(amt)}</td>
                              <td style={{ textAlign: 'center' }}>
                                <span className="audit-tag" style={{ background: isAdd ? '#dcfce7' : '#fee2e2', color: isAdd ? '#166534' : '#991b1b', fontWeight: 600 }}>
                                  {isAdd ? `+${fmtINR(amt)} (Bank Credit)` : `-${fmtINR(amt)} (Bank Debit)`}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                        {unmatchedBook.map((b, i) => {
                          const amt = b.dr > 0 ? b.dr : b.cr;
                          const isAdd = b.cr > 0;
                          return (
                            <tr key={`diff_b_${i}`}>
                              <td>{formatDate(b.d)}</td>
                              <td><span style={{ fontSize: '11px', color: '#4f46e5', fontWeight: 600 }}>Book Entry</span></td>
                              <td className="acct-name">{b.di || b.lg}</td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(amt)}</td>
                              <td style={{ textAlign: 'center' }}>
                                <span className="audit-tag" style={{ background: isAdd ? '#dcfce7' : '#fee2e2', color: isAdd ? '#166534' : '#991b1b', fontWeight: 600 }}>
                                  {isAdd ? `+${fmtINR(amt)} (Uncleared Payment)` : `-${fmtINR(amt)} (Uncleared Deposit)`}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      }

      // 5C. Sales vs GSTR-1 Audit
      if (auditSubView === 'sales') {
        const salesTxns = data.filter((r) => r.cat === 'Revenue Income');
        const monthMap = {};
        salesTxns.forEach((r) => {
          const m = (r.d || '').substring(0, 7);
          if (!monthMap[m]) monthMap[m] = { bookSales: 0, count: 0 };
          monthMap[m].bookSales += r.cr;
          monthMap[m].count++;
        });

        const totalSales = Object.values(monthMap).reduce((s, v) => s + v.bookSales, 0);

        // GSTR-1 comparison logic if file uploaded
        let gstr1Monthly = {};
        if (auditUploadedData && auditUploadedData.rows) {
          const rows = auditUploadedData.rows;
          const hdrs = (auditUploadedData.headers || Object.keys(rows[0] || {})).map(h => h.toLowerCase().trim());
          const findCol = (...names) => {
            for (let i = 0; i < hdrs.length; i++) {
              if (names.includes(hdrs[i])) return i;
            }
            for (let i = 0; i < hdrs.length; i++) {
              for (const n of names) {
                if (hdrs[i].includes(n) || n.includes(hdrs[i])) return i;
              }
            }
            return null;
          };

          const isMonthly = hdrs.some(h => ['month', 'period', 'return period', 'tax period'].includes(h));
          const origHeaders = auditUploadedData.headers || Object.keys(rows[0] || {});

          if (isMonthly) {
            const monthCol = findCol('month', 'period', 'return period', 'tax period');
            const amtCol = findCol('total', 'total value', 'invoice value', 'total invoice value', 'taxable value');
            if (monthCol !== null && amtCol !== null) {
              rows.forEach(r => {
                const mRaw = String(r[origHeaders[monthCol]] || '').trim();
                const amt = parseFloat(String(r[origHeaders[amtCol]] || '0').replace(/[₹,\s]/g, '')) || 0;
                const ym = parseMonthStr(mRaw);
                if (ym && amt) gstr1Monthly[ym] = (gstr1Monthly[ym] || 0) + amt;
              });
            }
          } else {
            const dateCol = findCol('date', 'invoice date', 'inv date', 'document date');
            const amtCol = findCol('total', 'total value', 'invoice value', 'taxable value');
            if (dateCol !== null && amtCol !== null) {
              rows.forEach(r => {
                const dRaw = r[origHeaders[dateCol]];
                const amt = parseFloat(String(r[origHeaders[amtCol]] || '0').replace(/[₹,\s]/g, '')) || 0;
                const ym = parseDateToYM(dRaw);
                if (ym && amt) gstr1Monthly[ym] = (gstr1Monthly[ym] || 0) + amt;
              });
            }
          }
        }

        const allMonths = [...new Set([...Object.keys(monthMap), ...Object.keys(gstr1Monthly)])].sort();

        let totalBook = 0, totalGSTR1 = 0;
        let matchCount = 0, mismatchCount = 0, missingCount = 0;
        allMonths.forEach((m) => {
          const book = monthMap[m] ? monthMap[m].bookSales : 0;
          const gst = gstr1Monthly[m] || 0;
          const diff = book - gst;
          totalBook += book;
          totalGSTR1 += gst;
          const tolerance = Math.max(book, gst) * 0.001;
          if (!monthMap[m] || !gstr1Monthly[m]) missingCount++;
          else if (Math.abs(diff) <= tolerance) matchCount++;
          else mismatchCount++;
        });
        const hasGstData = auditUploadedData && auditUploadedData.rows && auditUploadedData.rows.length > 0;

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit
            </button>

            {renderExportToolbar('Sales vs GSTR-1 Audit', 'auditSalesTable')}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', margin: '15px 0' }}>
              <div style={{ border: '2px dashed #059669', borderRadius: '12px', padding: '24px', textAlign: 'center', background: '#ecfdf5' }}>
                <div style={{ fontSize: '28px', marginBottom: '8px' }}>📋</div>
                <div style={{ fontWeight: 600, color: '#059669', marginBottom: '4px' }}>Upload GSTR-1 Report</div>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>Excel/CSV — drag & drop or click</div>
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                  <label style={{ background: '#059669', color: '#fff', padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>
                    Upload GSTR-1
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      style={{ display: 'none' }}
                      onChange={(e) => handleFileUpload(e, (json, name, headers) => setAuditUploadedData({ rows: json, fileName: name, headers }))}
                    />
                  </label>
                  <button
                    onClick={downloadGSTR1Template}
                    style={{ background: '#fff', color: '#059669', border: '1px solid #059669', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
                  >
                    ⬇ Download Sample Template
                  </button>
                </div>
                {auditUploadedData && (
                  <div style={{ marginTop: '10px', fontSize: '12px', color: '#059669', fontWeight: 600 }}>
                    ✓ Loaded GSTR-1 Data from {auditUploadedData.fileName}
                  </div>
                )}
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', fontSize: '12px' }}>
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '8px', fontSize: '13px' }}>📝 Accepted Formats</div>
                <div style={{ color: '#475569', lineHeight: 1.6 }}>
                  <div style={{ fontWeight: 600, color: '#059669', marginBottom: '2px' }}>Option 1: Monthly Summary (Recommended)</div>
                  <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', fontFamily: 'monospace', marginBottom: '6px' }}>
                    Month | Taxable Value | IGST | CGST | SGST | Total
                  </div>
                  <div style={{ fontWeight: 600, color: '#3b82f6', marginBottom: '2px' }}>Option 2: Invoice-wise Detail</div>
                  <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', fontFamily: 'monospace', marginBottom: '6px' }}>
                    Invoice No | Date | Party | Taxable | Total
                  </div>
                  <div style={{ color: '#64748b', fontSize: '11px' }}>Also accepts: GST Portal downloads, Tally GSTR-1 export, ClearTax export</div>
                </div>
              </div>
            </div>

            {hasGstData ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', margin: '15px 0' }}>
                <div className="audit-summary-card" style={{ borderLeft: '3px solid #059669' }}><div className="label">✅ Matched</div><div className="value" style={{ color: '#059669', fontSize: '18px' }}>{matchCount}</div></div>
                <div className="audit-summary-card" style={{ borderLeft: '3px solid #dc2626' }}><div className="label">✗ Mismatch</div><div className="value" style={{ color: '#dc2626', fontSize: '18px' }}>{mismatchCount}</div></div>
                <div className="audit-summary-card" style={{ borderLeft: '3px solid #94a3b8' }}><div className="label">⚠ Missing</div><div className="value" style={{ color: '#64748b', fontSize: '18px' }}>{missingCount}</div></div>
                <div className="audit-summary-card" style={{ borderLeft: '3px solid #7c3aed' }}><div className="label">Net Difference</div><div className="value" style={{ color: Math.abs(totalBook - totalGSTR1) <= totalBook * 0.001 ? '#059669' : '#dc2626', fontSize: '16px' }}>{fmtINR(totalBook - totalGSTR1)}</div></div>
              </div>
            ) : (
              <div className="dd-summary">
                <div className="dd-summary-card"><div className="dd-sum-label">Total Book Sales</div><div className="dd-sum-val dd-bal-positive">{fmtINR(totalSales)}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Months</div><div className="dd-sum-val" style={{ color: '#3b82f6' }}>{allMonths.length}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Total Transactions</div><div className="dd-sum-val" style={{ color: '#64748b' }}>{salesTxns.length}</div></div>
              </div>
            )}

            <div style={{ fontSize: '13px', color: '#64748b', margin: '10px 0' }}>📋 Monthly book sales summary. Upload GSTR-1 data to compare.</div>

            <table className="dd-account-table" id="auditSalesTable">
              <thead>
                <tr>
                  <th>Month</th>
                  <th style={{ textAlign: 'right' }}>Book Sales (₹)</th>
                  <th style={{ textAlign: 'right' }}>GSTR-1 (₹)</th>
                  <th style={{ textAlign: 'right' }}>Difference (₹)</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {allMonths.map((m, i) => {
                  const book = monthMap[m] ? monthMap[m].bookSales : 0;
                  const gst = gstr1Monthly[m] || 0;
                  const diff = book - gst;
                  const hasGst = gstr1Monthly[m] !== undefined;
                  const tolerance = Math.max(book, gst) * 0.001;

                  let statusText = 'Awaiting GSTR-1';
                  let statusBg = '#f1f5f9';
                  let statusColor = '#64748b';

                  if (hasGst) {
                    if (!monthMap[m]) {
                      statusText = 'Not in Books'; statusBg = '#fee2e2'; statusColor = '#991b1b';
                    } else if (Math.abs(diff) <= tolerance) {
                      statusText = '✓ Matched'; statusBg = '#dcfce7'; statusColor = '#166534';
                    } else {
                      statusText = '✗ Mismatch'; statusBg = '#fee2e2'; statusColor = '#991b1b';
                    }
                  }

                  return (
                    <tr key={i}>
                      <td style={{ fontWeight: 600 }}>{formatMonthLabel(m)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(book)}</td>
                      <td style={{ textAlign: 'right', color: hasGst ? '#3b82f6' : '#94a3b8', fontWeight: 600 }}>{hasGst ? fmtINR(gst) : '—'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: hasGst ? (Math.abs(diff) <= tolerance ? '#059669' : '#dc2626') : '#94a3b8' }}>{hasGst ? fmtINR(diff) : '—'}</td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="audit-tag" style={{ background: statusBg, color: statusColor }}>{statusText}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }

      // 5D. Purchase & District Expenditure Verification Suite
      if (auditSubView === 'purchase' || auditSubView === 'distexp') {
        const isDistExp = auditSubView === 'distexp';
        const verifyStore = isDistExp ? distExpVerifyData : purchaseVerifyData;

        const purchaseTxns = isDistExp
          ? data.filter(isDistrictExpenseRecord)
          : data.filter((r) => r.cat === 'Revenue Expenditure' || isDistrictExpenseRecord(r));

        const partyMap = {};
        purchaseTxns.forEach((r) => {
          const party = r.lg || r.sh || 'General Ledger';
          if (!partyMap[party]) partyMap[party] = { dr: 0, cr: 0, count: 0 };
          partyMap[party].dr += r.dr;
          partyMap[party].cr += r.cr;
          partyMap[party].count++;
        });

        const totalPurchase = Object.values(partyMap).reduce((s, v) => s + v.dr, 0);

        // Verification status counters
        let vCount = 0, oCount = 0, nCount = 0, pCount = 0;
        Object.entries(partyMap).forEach(([partyName, info]) => {
          const pStore = verifyStore[partyName] || {};
          const txnCount = info.count;
          let vC = 0, oC = 0, nC = 0;
          Object.values(pStore).forEach(v => {
            if (v.status === 'verified') vC++;
            else if (v.status === 'observation') oC++;
            else if (v.status === 'nongenuine') nC++;
          });
          vCount += vC; oCount += oC; nCount += nC;
          pCount += (txnCount - vC - oC - nC);
        });

        // Verification Status Report Sub-View
        if (auditVerifyReportFilter && auditVerifyReportFilter.auditType === auditSubView) {
          const filterSt = auditVerifyReportFilter.filterStatus;
          const statusLabels = { verified: '✅ Verified', observation: '🔍 Observation', nongenuine: '❌ Non Genuine', pending: '⏳ Pending' };

          const matchedRows = [];
          Object.entries(partyMap).forEach(([party, info]) => {
            const pTxns = purchaseTxns.filter(r => (r.lg || r.sh || 'General Ledger') === party);
            pTxns.forEach((r, idx) => {
              const vData = (verifyStore[party] && verifyStore[party][idx]) || {};
              const st = vData.status || '';
              const rem = vData.remark || '';
              if (filterSt === 'pending' && !st) {
                matchedRows.push({ party, r, remark: rem });
              } else if (filterSt !== 'pending' && st === filterSt) {
                matchedRows.push({ party, r, remark: rem });
              }
            });
          });

          return (
            <div>
              <button className="dd-back-btn" onClick={() => setAuditVerifyReportFilter(null)}>
                ← Back to {isDistExp ? 'District Expenditure Audit' : 'Purchase Audit'}
              </button>

              <div className="dd-summary">
                <div className="dd-summary-card"><div className="dd-sum-label">Report Filter</div><div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{statusLabels[filterSt]}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Total Amount</div><div className="dd-sum-val" style={{ color: '#7c3aed' }}>{fmtINR(matchedRows.reduce((s, m) => s + m.r.dr, 0))}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Transactions</div><div className="dd-sum-val" style={{ color: '#3b82f6' }}>{matchedRows.length}</div></div>
              </div>

              {renderExportToolbar(`${statusLabels[filterSt]} Report`, 'auditVerifyReportTable')}

              {matchedRows.length === 0 ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '10px', margin: '15px 0' }}>
                  <div style={{ fontSize: '28px', marginBottom: '8px' }}>📭</div>
                  <div style={{ fontSize: '14px' }}>No transactions with <strong>{statusLabels[filterSt]}</strong> status found.</div>
                </div>
              ) : (
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', margin: '15px 0 8px 0' }}>Party Summary</div>
                  <table className="dd-account-table" id="auditVerifyReportPartyTable">
                    <thead>
                      <tr>
                        <th>Party / Ledger</th>
                        <th style={{ textAlign: 'right' }}>Txns</th>
                        <th style={{ textAlign: 'right' }}>Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(
                        matchedRows.reduce((acc, m) => {
                          if (!acc[m.party]) acc[m.party] = { count: 0, total: 0 };
                          acc[m.party].count++;
                          acc[m.party].total += m.r.dr;
                          return acc;
                        }, {})
                      ).sort((a, b) => b[1].total - a[1].total).map(([pn, ps], i) => (
                        <tr key={i}>
                          <td className="acct-name">{pn}</td>
                          <td style={{ textAlign: 'right' }}>{ps.count}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600, color: '#7c3aed' }}>{fmtINR(ps.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', margin: '15px 0 8px 0' }}>Transaction Details</div>
                  <table className="dd-account-table" id="auditVerifyReportTable">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Party / Ledger</th>
                        <th>Description</th>
                        <th>Vch Type</th>
                        <th>Vch No</th>
                        <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                        <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                        {filterSt !== 'pending' && <th>Remark</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {matchedRows.map((m, i) => (
                        <tr key={i}>
                          <td>{formatDate(m.r.d)}</td>
                          <td className="acct-name">{m.party}</td>
                          <td>{m.r.di || m.r.sh || ''}</td>
                          <td>{m.r.vt}</td>
                          <td style={{ fontSize: '11px', color: '#6366f1' }}>{m.r.vn || '-'}</td>
                          <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{m.r.dr > 0 ? fmtINR(m.r.dr) : '-'}</td>
                          <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{m.r.cr > 0 ? fmtINR(m.r.cr) : '-'}</td>
                          {filterSt !== 'pending' && <td style={{ fontSize: '12px', color: '#64748b' }}>{m.remark || '—'}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        }

        // Party Drilldown View
        if (auditPartyView && auditPartyView.auditType === auditSubView) {
          const partyName = auditPartyView.partyName;
          const pTxns = purchaseTxns.filter((r) => (r.lg || r.sh || 'General Ledger') === partyName).sort((a, b) => a.d.localeCompare(b.d));
          const pStore = verifyStore[partyName] || {};

          const handleStatusChange = (idx, statusVal) => {
            const next = { ...verifyStore };
            if (!next[partyName]) next[partyName] = {};
            if (!statusVal) {
              delete next[partyName][idx];
            } else {
              next[partyName][idx] = { ...(next[partyName][idx] || {}), status: statusVal };
            }
            if (isDistExp) setDistExpVerifyData(next); else setPurchaseVerifyData(next);
          };

          const handleRemarkChange = (idx, remarkVal) => {
            const next = { ...verifyStore };
            if (!next[partyName]) next[partyName] = {};
            next[partyName][idx] = { ...(next[partyName][idx] || {}), remark: remarkVal };
            if (isDistExp) setDistExpVerifyData(next); else setPurchaseVerifyData(next);
          };

          const handleBulkVerify = (statusVal) => {
            const next = { ...verifyStore };
            if (!next[partyName]) next[partyName] = {};
            pTxns.forEach((_, idx) => {
              if (!statusVal) {
                delete next[partyName][idx];
              } else {
                next[partyName][idx] = { ...(next[partyName][idx] || {}), status: statusVal };
              }
            });
            if (isDistExp) setDistExpVerifyData(next); else setPurchaseVerifyData(next);
          };

          const parentLabel = isDistExp ? 'District Expenditure' : 'Purchase Audit';

          return (
            <div>
              <button className="dd-back-btn" onClick={() => setAuditPartyView(null)}>
                ← Back to {parentLabel}
              </button>

              <div className="dd-summary">
                <div className="dd-summary-card"><div className="dd-sum-label">Total Amount</div><div className="dd-sum-val" style={{ color: isDistExp ? '#0891b2' : '#7c3aed' }}>{fmtINR(pTxns.reduce((s, r) => s + r.dr, 0))}</div></div>
                <div className="dd-summary-card" style={{ borderLeft: '3px solid #059669' }}><div className="dd-sum-label">✅ Verified</div><div className="dd-sum-val" style={{ color: '#059669' }}>{Object.values(pStore).filter(x => x.status === 'verified').length}</div></div>
                <div className="dd-summary-card" style={{ borderLeft: '3px solid #d97706' }}><div className="dd-sum-label">🔍 Observation</div><div className="dd-sum-val" style={{ color: '#d97706' }}>{Object.values(pStore).filter(x => x.status === 'observation').length}</div></div>
                <div className="dd-summary-card" style={{ borderLeft: '3px solid #dc2626' }}><div className="dd-sum-label">❌ Non Genuine</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{Object.values(pStore).filter(x => x.status === 'nongenuine').length}</div></div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>Bulk:</span>
                <button onClick={() => handleBulkVerify('verified')} style={{ padding: '4px 10px', background: '#059669', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}>
                  ✅ Mark All Verified
                </button>
                <button onClick={() => handleBulkVerify('observation')} style={{ padding: '4px 10px', background: '#d97706', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}>
                  🔍 Mark All Observation
                </button>
                <button onClick={() => handleBulkVerify('')} style={{ padding: '4px 10px', background: '#64748b', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}>
                  ↺ Unmark All
                </button>
              </div>

              {renderExportToolbar(`${partyName} - Transactions`, 'auditPartyTxnTable')}

              <table className="dd-account-table" id="auditPartyTxnTable">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Description</th>
                    <th>Vch Type</th>
                    <th>Vch No</th>
                    <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                    <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                    <th style={{ textAlign: 'center' }}>Verify</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {pTxns.map((r, idx) => {
                    const st = pStore[idx]?.status || '';
                    const rem = pStore[idx]?.remark || '';
                    return (
                      <tr key={idx}>
                        <td>{formatDate(r.d)}</td>
                        <td>{r.di || r.sh || ''}</td>
                        <td style={{ fontSize: '12px' }}>{r.vt}</td>
                        <td style={{ fontSize: '11px', color: '#6366f1' }}>{r.vn || '-'}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                        <td style={{ textAlign: 'center' }}>
                          <select
                            value={st}
                            onChange={(e) => handleStatusChange(idx, e.target.value)}
                            style={{
                              padding: '3px 6px',
                              fontSize: '11px',
                              borderRadius: '4px',
                              fontWeight: 600,
                              background: st === 'verified' ? '#dcfce7' : st === 'observation' ? '#fef3c7' : st === 'nongenuine' ? '#fee2e2' : '#fff',
                              color: st === 'verified' ? '#166534' : st === 'observation' ? '#92400e' : st === 'nongenuine' ? '#991b1b' : '#334155'
                            }}
                          >
                            <option value="">-- Select --</option>
                            <option value="verified">✅ Verified</option>
                            <option value="observation">🔍 Observation</option>
                            <option value="nongenuine">❌ Non Genuine</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="text"
                            value={rem}
                            placeholder="Add remark..."
                            onChange={(e) => handleRemarkChange(idx, e.target.value)}
                            style={{ padding: '3px 6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', width: '140px' }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }

        const parties = Object.entries(partyMap).sort((a, b) => b[1].dr - a[1].dr);
        const totalTxnCount = purchaseTxns.length;
        const partyCount = parties.length;

        // Monthly breakdown map for Dist Exp
        const monthMap = {};
        if (isDistExp) {
          purchaseTxns.forEach((r) => {
            const m = (r.d || '').substring(0, 7);
            if (!monthMap[m]) monthMap[m] = { dr: 0, count: 0 };
            monthMap[m].dr += r.dr;
            monthMap[m].count++;
          });
        }

        const unitMap = {};
        if (isDistExp) {
          purchaseTxns.forEach((r) => {
            if (!unitMap[r.u]) unitMap[r.u] = true;
          });
        }

        return (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
              <button
                className="dd-back-btn"
                onClick={() => setAuditSubView(null)}
                style={{
                  background: '#3b82f6',
                  color: '#ffffff',
                  border: 'none',
                  padding: '8px 18px',
                  borderRadius: '6px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  margin: 0
                }}
              >
                ← Back to Audit
              </button>
            </div>

            {renderExportToolbar(isDistExp ? 'District Expenditure Audit' : 'Purchase Audit - Party Wise', 'auditPartySummaryTable')}

            {/* Summary KPI Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
              <div className="audit-summary-card">
                <div className="label">{isDistExp ? 'Total Dist. Expenditure' : 'Total Purchases'}</div>
                <div className="value" style={{ color: isDistExp ? '#0891b2' : '#7c3aed' }}>{fmtINR(totalPurchase)}</div>
              </div>
              {isDistExp && (
                <div className="audit-summary-card">
                  <div className="label">Units</div>
                  <div className="value" style={{ color: '#3b82f6' }}>{Object.keys(unitMap).length}</div>
                </div>
              )}
              <div className="audit-summary-card">
                <div className="label">Parties</div>
                <div className="value" style={{ color: isDistExp ? '#7c3aed' : '#3b82f6' }}>{partyCount}</div>
              </div>
              <div className="audit-summary-card">
                <div className="label">Transactions</div>
                <div className="value" style={{ color: '#64748b' }}>{totalTxnCount}</div>
              </div>
            </div>

            {/* Verification Status Filter Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
              <div
                className="audit-summary-card"
                style={{ borderLeft: '3px solid #059669', cursor: 'pointer' }}
                onClick={() => setAuditVerifyReportFilter({ auditType: auditSubView, filterStatus: 'verified' })}
              >
                <div className="label">✅ Verified</div>
                <div className="value" style={{ color: '#059669', fontSize: '18px' }}>{vCount}</div>
              </div>

              <div
                className="audit-summary-card"
                style={{ borderLeft: '3px solid #d97706', cursor: 'pointer' }}
                onClick={() => setAuditVerifyReportFilter({ auditType: auditSubView, filterStatus: 'observation' })}
              >
                <div className="label">🔍 Observation</div>
                <div className="value" style={{ color: '#d97706', fontSize: '18px' }}>{oCount}</div>
              </div>

              <div
                className="audit-summary-card"
                style={{ borderLeft: '3px solid #dc2626', cursor: 'pointer' }}
                onClick={() => setAuditVerifyReportFilter({ auditType: auditSubView, filterStatus: 'nongenuine' })}
              >
                <div className="label">❌ Non Genuine</div>
                <div className="value" style={{ color: '#dc2626', fontSize: '18px' }}>{nCount}</div>
              </div>

              <div
                className="audit-summary-card"
                style={{ borderLeft: '3px solid #94a3b8', cursor: 'pointer' }}
                onClick={() => setAuditVerifyReportFilter({ auditType: auditSubView, filterStatus: 'pending' })}
              >
                <div className="label">⏳ Pending</div>
                <div className="value" style={{ color: '#64748b', fontSize: '18px' }}>{pCount}</div>
              </div>
            </div>

            {isDistExp && (
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', margin: '15px 0 8px 0' }}>Monthly Breakdown</div>
                <table className="dd-account-table" id="auditDistExpMonthlyTable">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th style={{ textAlign: 'right' }}>Expenditure (₹)</th>
                      <th style={{ textAlign: 'right' }}>Txns</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(monthMap).sort().map((m, i) => (
                      <tr key={i}>
                        <td>{formatMonthLabel(m)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600, color: '#0891b2' }}>{fmtINR(monthMap[m].dr)}</td>
                        <td style={{ textAlign: 'right' }}>{monthMap[m].count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b', margin: '15px 0 8px 0' }}>
              {isDistExp ? 'Party Wise Expenditure — click to verify transactions' : '🔎 Click on any party to see all transactions and verify each one individually.'}
            </div>

            <div className="dd-table-container">
              <table className="dd-account-table" id="auditPartySummaryTable">
                <thead>
                  <tr>
                    <th>Party / Ledger</th>
                    <th style={{ textAlign: 'right' }}>{isDistExp ? 'Total (₹)' : 'Total Purchase (₹)'}</th>
                    <th style={{ textAlign: 'right' }}>Txns</th>
                    <th style={{ textAlign: 'right' }}>% Share</th>
                    <th style={{ textAlign: 'center' }}>{isDistExp ? 'Status' : 'Verification'}</th>
                  </tr>
                </thead>
                <tbody>
                  {parties.map(([pName, v], idx) => {
                    const pct = totalPurchase > 0 ? ((v.dr / totalPurchase) * 100).toFixed(1) : '0';
                    const pd = verifyStore[pName] || {};
                    const pdVals = Object.values(pd);
                    let pSt = '';
                    if (pdVals.length === 0) {
                      pSt = 'Pending';
                    } else if (pdVals.length === v.count && pdVals.every(x => x.status === 'verified')) {
                      pSt = '✓ All Verified';
                    } else {
                      pSt = `${pdVals.length}/${v.count} checked`;
                    }

                    const cleanPartyName = (pName || '').replace(/&#13;&#10;/g, ' ').replace(/_x000D_/g, '').replace(/[\r\n]+/g, ' ').trim();

                    return (
                      <tr key={idx} style={{ cursor: 'pointer' }} onClick={() => setAuditPartyView({ auditType: auditSubView, partyName: pName })}>
                        <td className="acct-name">{cleanPartyName}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600, color: isDistExp ? '#0891b2' : 'inherit' }}>{fmtINR(v.dr)}</td>
                        <td style={{ textAlign: 'right' }}>{v.count}</td>
                        <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>{pct}%</td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="audit-tag" style={{ background: pSt === 'Pending' ? '#f1f5f9' : pSt.includes('All') ? '#dcfce7' : '#fef3c7', color: pSt === 'Pending' ? '#64748b' : pSt.includes('All') ? '#166534' : '#92400e' }}>
                            {pSt}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      // 5E. Cash Daily Count Verification Suite
      if (auditSubView === 'cash') {
        const cashSubHeads = ["Cash-in-Hand", "Gnt Cash in Hand"];
        const cashTxns = data.filter((r) => {
          const isExp = r.cat === 'Revenue Expenditure' || r.cat === 'District Expenditure' || (r.lg || '').toLowerCase().includes('charge') || (r.lg || '').toLowerCase().includes('fee') || (r.lg || '').toLowerCase().includes('expense');
          if (isExp) return false;
          return cashSubHeads.includes(r.sh) || (r.mh && r.mh.toLowerCase() === 'cash-in-hand');
        }).sort((a, b) => a.d.localeCompare(b.d));

        let cashOB = 0;
        const effOB = getEffectiveOB ? getEffectiveOB() : [];
        effOB.filter((ob) => {
          const isExp = ob.cat === 'Revenue Expenditure' || ob.cat === 'District Expenditure' || (ob.lg || '').toLowerCase().includes('charge') || (ob.lg || '').toLowerCase().includes('fee') || (ob.lg || '').toLowerCase().includes('expense');
          if (isExp) return false;
          return cashSubHeads.includes(ob.sh);
        }).forEach((ob) => { cashOB += (ob.obDr || 0) - (ob.obCr || 0); });

        const dayMap = {};
        let runBal = cashOB;
        cashTxns.forEach((r) => {
          if (!dayMap[r.d]) dayMap[r.d] = { dr: 0, cr: 0, closeBal: 0 };
          dayMap[r.d].dr += r.dr;
          dayMap[r.d].cr += r.cr;
        });

        const days = Object.keys(dayMap).sort();
        days.forEach((d) => {
          runBal += dayMap[d].dr - dayMap[d].cr;
          dayMap[d].closeBal = runBal;
        });

        let verifiedCount = 0, discrepancyCount = 0, pendingCount = 0;
        days.forEach(d => {
          if (cashVerificationData[d]) {
            if (cashVerificationData[d].status === 'verified') verifiedCount++;
            else discrepancyCount++;
          } else pendingCount++;
        });

        const saveCashVerify = (dStr, bookB) => {
          const pVal = parseFloat(cashInputVal);
          if (isNaN(pVal)) return;
          const diff = pVal - bookB;
          const status = Math.abs(diff) <= 0.5 ? 'verified' : 'discrepancy';
          setCashVerificationData((prev) => ({
            ...prev,
            [dStr]: { physicalCash: pVal, status, diff }
          }));
          setCashEditingDate(null);
          setCashInputVal('');
        };

        const filteredDays = days.filter(d => {
          const ver = cashVerificationData[d];
          if (auditFilter === 'verified') return ver && ver.status === 'verified';
          if (auditFilter === 'discrepancy') return ver && ver.status === 'discrepancy';
          if (auditFilter === 'pending') return !ver;
          return true;
        });

        const totalDays = days.length;

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit
            </button>

            {renderExportToolbar('Cash Verification', 'auditCashTable')}

            <div className="dd-summary">
              <div className="dd-summary-card"><div className="dd-sum-label">Opening Balance</div><div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(cashOB)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Total Receipts</div><div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(cashTxns.reduce((s, r) => s + r.dr, 0))}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Total Payments</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(cashTxns.reduce((s, r) => s + r.cr, 0))}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Closing Balance</div><div className={`dd-sum-val ${runBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(runBal)}</div></div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', margin: '0 0 12px 0' }}>
              <div
                className={`audit-summary-card clickable ${auditFilter === 'verified' ? 'active-verified' : ''}`}
                style={{
                  borderLeft: '4px solid #059669',
                  background: auditFilter === 'verified' ? '#f0fdf4' : '#fff',
                  border: auditFilter === 'verified' ? '1.5px solid #059669' : '1px solid #e2e8f0',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  cursor: 'pointer'
                }}
                onClick={() => setAuditFilter(prev => prev === 'verified' ? 'all' : 'verified')}
                title="Click to view Verified days (click again to show all)"
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="label" style={{ color: '#047857', fontWeight: 700 }}>✅ VERIFIED</div>
                  {auditFilter === 'verified' && (
                    <span style={{ fontSize: '10px', background: '#059669', color: '#fff', padding: '1px 6px', borderRadius: '10px', fontWeight: 600 }}>Active</span>
                  )}
                </div>
                <div className="value" style={{ color: '#059669', fontSize: '20px', fontWeight: 800 }}>
                  {verifiedCount} <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>/ {totalDays} days</span>
                </div>
              </div>

              <div
                className={`audit-summary-card clickable ${auditFilter === 'discrepancy' ? 'active-discrepancy' : ''}`}
                style={{
                  borderLeft: '4px solid #dc2626',
                  background: auditFilter === 'discrepancy' ? '#fef2f2' : '#fff',
                  border: auditFilter === 'discrepancy' ? '1.5px solid #dc2626' : '1px solid #e2e8f0',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  cursor: 'pointer'
                }}
                onClick={() => setAuditFilter(prev => prev === 'discrepancy' ? 'all' : 'discrepancy')}
                title="Click to view Discrepancy days (click again to show all)"
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="label" style={{ color: '#b91c1c', fontWeight: 700 }}>⚠️ DISCREPANCY</div>
                  {auditFilter === 'discrepancy' && (
                    <span style={{ fontSize: '10px', background: '#dc2626', color: '#fff', padding: '1px 6px', borderRadius: '10px', fontWeight: 600 }}>Active</span>
                  )}
                </div>
                <div className="value" style={{ color: '#dc2626', fontSize: '20px', fontWeight: 800 }}>
                  {discrepancyCount} <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>/ {totalDays} days</span>
                </div>
              </div>

              <div
                className={`audit-summary-card clickable ${auditFilter === 'pending' ? 'active-pending' : ''}`}
                style={{
                  borderLeft: '4px solid #64748b',
                  background: auditFilter === 'pending' ? '#f8fafc' : '#fff',
                  border: auditFilter === 'pending' ? '1.5px solid #64748b' : '1px solid #e2e8f0',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  cursor: 'pointer'
                }}
                onClick={() => setAuditFilter(prev => prev === 'pending' ? 'all' : 'pending')}
                title="Click to view Pending days (click again to show all)"
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="label" style={{ color: '#475569', fontWeight: 700 }}>⏳ PENDING</div>
                  {auditFilter === 'pending' && (
                    <span style={{ fontSize: '10px', background: '#64748b', color: '#fff', padding: '1px 6px', borderRadius: '10px', fontWeight: 600 }}>Active</span>
                  )}
                </div>
                <div className="value" style={{ color: '#64748b', fontSize: '20px', fontWeight: 800 }}>
                  {pendingCount} <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>/ {totalDays} days</span>
                </div>
              </div>
            </div>

            <div style={{ fontSize: '13px', color: '#64748b', margin: '0 0 10px 0' }}>
              💰 Click <strong>Verify</strong> to enter the physical cash count for each day. The system will compare it with book balance automatically.
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', margin: '0 0 12px 0' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className={`audit-filter-btn ${auditFilter === 'all' ? 'active' : ''}`} onClick={() => setAuditFilter('all')}>All ({totalDays})</button>
                <button className={`audit-filter-btn ${auditFilter === 'pending' ? 'active' : ''}`} onClick={() => setAuditFilter('pending')}>Pending ({pendingCount})</button>
                <button className={`audit-filter-btn ${auditFilter === 'verified' ? 'active' : ''}`} onClick={() => setAuditFilter('verified')}>Verified ({verifiedCount})</button>
                <button className={`audit-filter-btn ${auditFilter === 'discrepancy' ? 'active' : ''}`} onClick={() => setAuditFilter('discrepancy')}>Discrepancy ({discrepancyCount})</button>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => {
                    if (window.confirm(`Auto-verify all ${pendingCount} pending days where physical cash matches the closing book balance?`)) {
                      setCashVerificationData(prev => {
                        const next = { ...prev };
                        days.forEach(d => {
                          if (!next[d]) {
                            const cb = dayMap[d]?.closeBal || 0;
                            next[d] = { physicalCash: cb, status: 'verified', diff: 0 };
                          }
                        });
                        return next;
                      });
                    }
                  }}
                  style={{ padding: '5px 12px', background: '#059669', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontSize: '11.5px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  title="Mark all pending days as verified matching closing book balance"
                >
                  ⚡ Auto-Verify Matching ({pendingCount})
                </button>
                {verifiedCount + discrepancyCount > 0 && (
                  <button
                    onClick={() => {
                      if (window.confirm('Reset all cash verifications back to unverified / pending?')) {
                        setCashVerificationData({});
                      }
                    }}
                    style={{ padding: '5px 12px', background: '#fff', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: '5px', cursor: 'pointer', fontSize: '11.5px', fontWeight: 600 }}
                  >
                    🔄 Reset All
                  </button>
                )}
              </div>
            </div>

            <table className="dd-account-table" id="auditCashTable">
              <thead>
                <tr>
                  <th>Date</th>
                  <th style={{ textAlign: 'right' }}>Receipts (₹)</th>
                  <th style={{ textAlign: 'right' }}>Payments (₹)</th>
                  <th style={{ textAlign: 'right' }}>Book Balance (₹)</th>
                  <th style={{ textAlign: 'right' }}>Physical Cash (₹)</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredDays.map((d, idx) => {
                  const item = dayMap[d];
                  const ver = cashVerificationData[d];
                  const isEditing = cashEditingDate === d;
                  const isExpanded = cashExpandedDate === d;
                  const dayTxns = cashTxns.filter(t => t.d === d);

                  // Build per-date unit list
                  const dateUnits = [...new Set(dayTxns.map(t => (t.u || t.c || 'General').trim()))].filter(Boolean).sort();

                  // Match status helpers
                  const dayMatchMap = cashAssetMatchData[d] || {};
                  const getMatchStatus = (val) => typeof val === 'object' && val !== null ? val.status : val;
                  const allAssets = dateUnits.flatMap(u => {
                    const uTxns = dayTxns.filter(t => (t.u || t.c || 'General').trim() === u);
                    return [...new Set(uTxns.map(t => (t.as || t.sh || 'General').trim()))];
                  });
                  const resolvedAssets = allAssets.filter(a => {
                    return dateUnits.some(u => (dayMatchMap[u] || {})[a]);
                  });
                  const matchedAssets = resolvedAssets.filter(a =>
                    dateUnits.some(u => getMatchStatus((dayMatchMap[u] || {})[a]) === 'matched')
                  );
                  const unmatchedAssets = resolvedAssets.filter(a =>
                    dateUnits.some(u => getMatchStatus((dayMatchMap[u] || {})[a]) === 'not_matched')
                  );
                  const hasMatchResults = resolvedAssets.length > 0;

                  // Currently drilled unit / asset for this date
                  const activeDrillUnit = isExpanded ? cashDrillUnit : null;
                  const activeDrillAsset = isExpanded && cashDrillUnit ? cashDrillAsset : null;

                  return (
                    <React.Fragment key={d || idx}>
                      <tr>
                        <td
                          style={{ cursor: 'pointer', userSelect: 'none' }}
                          onClick={() => {
                            const opening = cashExpandedDate === d;
                            setCashExpandedDate(opening ? null : d);
                            if (!opening) { setCashDrillUnit(null); setCashDrillAsset(null); }
                          }}
                          title="Click to drill down: Units → Assets → Vouchers"
                        >
                          <span style={{ display: 'inline-block', width: '14px', color: '#6366f1', fontSize: '10px', transform: isExpanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s ease', marginRight: '4px' }}>
                            ▶
                          </span>
                          <span style={{ fontWeight: 600 }}>{formatDate(d)}</span>
                        </td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.dr)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.cr)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: item.closeBal >= 0 ? '#059669' : '#dc2626' }}>
                          {fmtINR(item.closeBal)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {isEditing ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <input
                                type="number"
                                value={cashInputVal}
                                placeholder="Enter count"
                                onChange={(e) => setCashInputVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveCashVerify(d, item.closeBal);
                                  if (e.key === 'Escape') {
                                    e.stopPropagation();
                                    setCashEditingDate(null);
                                  }
                                }}
                                style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid #3b82f6', width: '105px', textAlign: 'right', fontSize: '12px' }}
                                autoFocus
                              />
                              <button
                                onClick={() => setCashInputVal(String(item.closeBal))}
                                style={{ padding: '2px 5px', fontSize: '10px', background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: '3px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                title="Pre-fill book balance"
                              >
                                Book
                              </button>
                            </div>
                          ) : (
                            ver ? (
                              <div>
                                <span style={{ fontWeight: 600, color: ver.status === 'verified' ? '#059669' : '#dc2626' }}>{fmtINR(ver.physicalCash)}</span>
                                {ver.status === 'discrepancy' && <div style={{ fontSize: '10px', color: '#dc2626' }}>Diff: {fmtINR(ver.diff)}</div>}
                              </div>
                            ) : '—'
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                            {/* Physical verify buttons */}
                            {isEditing ? (
                              <div style={{ display: 'inline-flex', gap: '4px' }}>
                                <button onClick={() => saveCashVerify(d, item.closeBal)} style={{ padding: '3px 8px', background: '#059669', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}>
                                  Save
                                </button>
                                <button onClick={() => setCashEditingDate(null)} style={{ padding: '3px 6px', background: '#e2e8f0', color: '#475569', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}>
                                  ✕
                                </button>
                              </div>
                            ) : ver ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <span
                                  onClick={() => { setCashEditingDate(d); setCashInputVal(String(ver.physicalCash)); }}
                                  className={`audit-tag ${ver.status === 'verified' ? 'audit-status-matched' : 'audit-status-unmatched'}`}
                                  style={{ cursor: 'pointer' }}
                                  title="Click to edit physical cash count"
                                >
                                  {ver.status === 'verified' ? '✓ Verified' : `✗ ${fmtINR(Math.abs(ver.diff))} diff`}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCashVerificationData(prev => {
                                      const copy = { ...prev };
                                      delete copy[d];
                                      return copy;
                                    });
                                  }}
                                  style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '12px', padding: '0 2px' }}
                                  title="Reset this day back to pending"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : !hasMatchResults ? (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            ) : null}
                            {/* Asset-level match summary badges */}
                            {hasMatchResults && (
                              <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '2px' }}>
                                {matchedAssets.length > 0 && (
                                  <span style={{ fontSize: '10px', background: '#dcfce7', color: '#166534', padding: '1px 6px', borderRadius: '10px', fontWeight: 700 }}>
                                    ✓ {matchedAssets.length} Matched
                                  </span>
                                )}
                                {unmatchedAssets.length > 0 && (
                                  <span style={{ fontSize: '10px', background: '#fee2e2', color: '#991b1b', padding: '1px 6px', borderRadius: '10px', fontWeight: 700 }}>
                                    ✗ {unmatchedAssets.length} Not Matched
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* ── EXPANDED DRILL-DOWN: Date → Units → Assets → Vouchers ── */}
                      {isExpanded && (
                        <tr style={{ background: '#f0f4ff' }}>
                          <td colSpan={6} style={{ padding: '0' }}>
                            <div style={{ padding: '12px 16px', borderTop: '2px solid #6366f1' }}>

                              {/* Breadcrumb */}
                              <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span
                                  style={{ color: '#6366f1', fontWeight: 700, cursor: activeDrillUnit ? 'pointer' : 'default', textDecoration: activeDrillUnit ? 'underline' : 'none' }}
                                  onClick={() => { if (activeDrillUnit) { setCashDrillUnit(null); setCashDrillAsset(null); } }}
                                >
                                  📅 {formatDate(d)}
                                </span>
                                {activeDrillUnit && <>
                                  <span>›</span>
                                  <span
                                    style={{ color: '#7c3aed', fontWeight: 700, cursor: activeDrillAsset ? 'pointer' : 'default', textDecoration: activeDrillAsset ? 'underline' : 'none' }}
                                    onClick={() => { if (activeDrillAsset) setCashDrillAsset(null); }}
                                  >
                                    🏢 {activeDrillUnit}
                                  </span>
                                </>}
                                {activeDrillAsset && <>
                                  <span>›</span>
                                  <span style={{ color: '#0369a1', fontWeight: 700 }}>📂 {activeDrillAsset}</span>
                                </>}
                              </div>

                              {/* LEVEL 1 — Units list */}
                              {!activeDrillUnit && (
                                <div>
                                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                                    🏢 Units with cash transactions on {formatDate(d)} ({dateUnits.length})
                                  </div>
                                  {dateUnits.length === 0 ? (
                                    <div style={{ fontSize: '12px', color: '#94a3b8', fontStyle: 'italic' }}>No unit data for this date.</div>
                                  ) : (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px' }}>
                                      {dateUnits.map((u) => {
                                        const uTxns = dayTxns.filter(t => (t.u || t.c || 'General').trim() === u);
                                        const uDr = uTxns.reduce((s, t) => s + (t.dr || 0), 0);
                                        const uCr = uTxns.reduce((s, t) => s + (t.cr || 0), 0);
                                        const uMatchMap = dayMatchMap[u] || {};
                                        const uAssets = [...new Set(uTxns.map(t => (t.as || t.sh || 'General').trim()))];
                                        const uMatched = uAssets.filter(a => getMatchStatus(uMatchMap[a]) === 'matched').length;
                                        const uUnmatched = uAssets.filter(a => getMatchStatus(uMatchMap[a]) === 'not_matched').length;
                                        return (
                                          <div
                                            key={u}
                                            onClick={() => { setCashDrillUnit(u); setCashDrillAsset(null); }}
                                            style={{
                                              background: '#fff', border: '1.5px solid #c7d2fe', borderRadius: '8px',
                                              padding: '10px 12px', cursor: 'pointer', transition: 'all 0.15s',
                                              borderLeft: '4px solid #6366f1'
                                            }}
                                            onMouseEnter={e => e.currentTarget.style.background = '#eef2ff'}
                                            onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                                            title={`Click to view assets for ${u}`}
                                          >
                                            <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '13px', marginBottom: '4px' }}>{u} →</div>
                                            <div style={{ fontSize: '11px', color: '#64748b', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                              <span style={{ color: '#059669' }}>Receipts: {fmtINR(uDr)}</span>
                                              <span style={{ color: '#dc2626' }}>Payments: {fmtINR(uCr)}</span>
                                              <span>{uTxns.length} txns</span>
                                            </div>
                                            {(uMatched + uUnmatched) > 0 && (
                                              <div style={{ marginTop: '4px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                                {uMatched > 0 && <span style={{ fontSize: '10px', background: '#dcfce7', color: '#166534', padding: '1px 6px', borderRadius: '10px', fontWeight: 700 }}>✓ {uMatched} Matched</span>}
                                                {uUnmatched > 0 && <span style={{ fontSize: '10px', background: '#fee2e2', color: '#991b1b', padding: '1px 6px', borderRadius: '10px', fontWeight: 700 }}>✗ {uUnmatched} Not Matched</span>}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* LEVEL 2 — Assets list for selected unit */}
                              {activeDrillUnit && !activeDrillAsset && (() => {
                                const uTxns = dayTxns.filter(t => (t.u || t.c || 'General').trim() === activeDrillUnit);
                                const uAssets = [...new Set(uTxns.map(t => (t.as || t.sh || 'General').trim()))].sort();
                                const uMatchMap = dayMatchMap[activeDrillUnit] || {};
                                return (
                                  <div>
                                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                                      📂 Assets / Sub-Heads for <strong>{activeDrillUnit}</strong> ({uAssets.length})
                                    </div>
                                    {uAssets.length === 0 ? (
                                      <div style={{ fontSize: '12px', color: '#94a3b8', fontStyle: 'italic' }}>No assets found.</div>
                                    ) : (
                                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '8px' }}>
                                        {uAssets.map((a) => {
                                          const aTxns = uTxns.filter(t => (t.as || t.sh || 'General').trim() === a);
                                          const aDr = aTxns.reduce((s, t) => s + (t.dr || 0), 0);
                                          const aCr = aTxns.reduce((s, t) => s + (t.cr || 0), 0);
                                          const matchRaw = uMatchMap[a];
                                          const matchStatus = getMatchStatus(matchRaw);
                                          const matchRecord = typeof matchRaw === 'object' && matchRaw !== null ? matchRaw : { status: matchStatus };
                                          const matchBorderColor = matchStatus === 'matched' ? '#16a34a' : matchStatus === 'not_matched' ? '#dc2626' : '#7c3aed';
                                          const matchBg = matchStatus === 'matched' ? '#f0fdf4' : matchStatus === 'not_matched' ? '#fef2f2' : '#f5f3ff';
                                          return (
                                            <div
                                              key={a}
                                              onClick={() => setCashDrillAsset(a)}
                                              style={{
                                                background: matchBg, border: `1.5px solid ${matchBorderColor}22`,
                                                borderLeft: `4px solid ${matchBorderColor}`,
                                                borderRadius: '8px', padding: '10px 12px',
                                                cursor: 'pointer', transition: 'all 0.15s'
                                              }}
                                              onMouseEnter={e => e.currentTarget.style.opacity = '0.85'}
                                              onMouseLeave={e => e.currentTarget.style.opacity = '1'}
                                              title={`Click to view vouchers for ${a}`}
                                            >
                                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
                                                <span style={{ fontWeight: 700, color: '#1e293b', fontSize: '12.5px' }}>{a} →</span>
                                                {matchStatus && (
                                                  <span style={{
                                                    fontSize: '10px', fontWeight: 700, padding: '1px 6px', borderRadius: '10px',
                                                    background: matchStatus === 'matched' ? '#dcfce7' : '#fee2e2',
                                                    color: matchStatus === 'matched' ? '#166534' : '#991b1b'
                                                  }}>
                                                    {matchStatus === 'matched' ? '✓ Matched' : '✗ Not Matched'}
                                                  </span>
                                                )}
                                              </div>
                                              <div style={{ fontSize: '11px', color: '#64748b', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                                <span style={{ color: '#059669' }}>Receipt: {fmtINR(aDr)}</span>
                                                <span style={{ color: '#dc2626' }}>Payment: {fmtINR(aCr)}</span>
                                                <span>{aTxns.length} voucher{aTxns.length !== 1 ? 's' : ''}</span>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* LEVEL 3 — Vouchers for selected asset + Entry-level manual amount entry & match */}
                              {activeDrillUnit && activeDrillAsset && (() => {
                                const uTxns = dayTxns.filter(t => (t.u || t.c || 'General').trim() === activeDrillUnit);
                                const aTxns = uTxns.filter(t => (t.as || t.sh || 'General').trim() === activeDrillAsset);
                                const uMatchMap = (cashAssetMatchData[d] || {})[activeDrillUnit] || {};
                                const currentMatchRaw = uMatchMap[activeDrillAsset];
                                const currentMatchRecord = typeof currentMatchRaw === 'object' && currentMatchRaw !== null
                                  ? currentMatchRaw
                                  : { status: currentMatchRaw || null, manualAmount: '', diff: 0 };
                                const currentMatchStatus = currentMatchRecord.status;

                                const aDr = aTxns.reduce((s, t) => s + (t.dr || 0), 0);
                                const aCr = aTxns.reduce((s, t) => s + (t.cr || 0), 0);
                                const defaultExpectedTarget = (aDr > 0 && aCr === 0) ? aDr : (aCr > 0 && aDr === 0) ? aCr : Math.max(aDr, aCr);

                                // Row-level verification handler
                                const handleRowVerify = (vKey, expectedAmt) => {
                                  const rawStr = (voucherManualAmounts[vKey] !== undefined ? voucherManualAmounts[vKey] : '').trim();
                                  if (!rawStr) {
                                    alert('Please enter an amount to verify for this entry.');
                                    return;
                                  }
                                  const enteredNum = parseFloat(rawStr.replace(/,/g, ''));
                                  if (isNaN(enteredNum)) {
                                    alert('Please enter a valid numeric amount.');
                                    return;
                                  }
                                  const isMatched = Math.abs(enteredNum - expectedAmt) < 0.01;
                                  const diff = isMatched ? 0 : (enteredNum - expectedAmt);
                                  const newStatus = isMatched ? 'matched' : 'not_matched';

                                  setVoucherMatchData(prev => {
                                    const updated = {
                                      ...prev,
                                      [vKey]: {
                                        status: newStatus,
                                        manualAmount: enteredNum,
                                        expectedAmount: expectedAmt,
                                        diff: diff,
                                        verifiedAt: new Date().toISOString()
                                      }
                                    };
                                    // Check if all rows are now matched
                                    const allMatched = aTxns.every((t, i) => {
                                      const k = `${d}__${activeDrillUnit}__${activeDrillAsset}__${t.vn || i}__${i}`;
                                      const st = k === vKey ? newStatus : (updated[k]?.status);
                                      return st === 'matched';
                                    });
                                    if (allMatched) {
                                      setCashAssetMatchData(prevD => ({
                                        ...prevD,
                                        [d]: {
                                          ...(prevD[d] || {}),
                                          [activeDrillUnit]: {
                                            ...((prevD[d] || {})[activeDrillUnit] || {}),
                                            [activeDrillAsset]: {
                                              status: 'matched',
                                              manualAmount: defaultExpectedTarget,
                                              expectedAmount: defaultExpectedTarget,
                                              diff: 0,
                                              verifiedAt: new Date().toISOString()
                                            }
                                          }
                                        }
                                      }));
                                    } else {
                                      setCashAssetMatchData(prevD => ({
                                        ...prevD,
                                        [d]: {
                                          ...(prevD[d] || {}),
                                          [activeDrillUnit]: {
                                            ...((prevD[d] || {})[activeDrillUnit] || {}),
                                            [activeDrillAsset]: {
                                              status: 'not_matched',
                                              diff: diff,
                                              verifiedAt: new Date().toISOString()
                                            }
                                          }
                                        }
                                      }));
                                    }
                                    return updated;
                                  });
                                };

                                // Row-level match handler
                                const handleRowMatch = (vKey, expectedAmt) => {
                                  let targetAmount = expectedAmt;
                                  const rawStr = (voucherManualAmounts[vKey] !== undefined ? voucherManualAmounts[vKey] : '').trim();
                                  if (rawStr) {
                                    const enteredNum = parseFloat(rawStr.replace(/,/g, ''));
                                    if (!isNaN(enteredNum)) targetAmount = enteredNum;
                                  } else {
                                    setVoucherManualAmounts(prev => ({ ...prev, [vKey]: String(expectedAmt) }));
                                  }

                                  setVoucherMatchData(prev => {
                                    const updated = {
                                      ...prev,
                                      [vKey]: {
                                        status: 'matched',
                                        manualAmount: targetAmount,
                                        expectedAmount: expectedAmt,
                                        diff: 0,
                                        verifiedAt: new Date().toISOString()
                                      }
                                    };
                                    const allMatched = aTxns.every((t, i) => {
                                      const k = `${d}__${activeDrillUnit}__${activeDrillAsset}__${t.vn || i}__${i}`;
                                      const st = k === vKey ? 'matched' : (updated[k]?.status);
                                      return st === 'matched';
                                    });
                                    if (allMatched) {
                                      setCashAssetMatchData(prevD => ({
                                        ...prevD,
                                        [d]: {
                                          ...(prevD[d] || {}),
                                          [activeDrillUnit]: {
                                            ...((prevD[d] || {})[activeDrillUnit] || {}),
                                            [activeDrillAsset]: {
                                              status: 'matched',
                                              manualAmount: defaultExpectedTarget,
                                              expectedAmount: defaultExpectedTarget,
                                              diff: 0,
                                              verifiedAt: new Date().toISOString()
                                            }
                                          }
                                        }
                                      }));
                                    }
                                    return updated;
                                  });
                                };

                                // Row-level clear handler
                                const handleRowClear = (vKey) => {
                                  setVoucherManualAmounts(prev => {
                                    const copy = { ...prev };
                                    delete copy[vKey];
                                    return copy;
                                  });
                                  setVoucherMatchData(prev => {
                                    const copy = { ...prev };
                                    delete copy[vKey];
                                    return copy;
                                  });
                                };

                                // Bulk match all rows
                                const handleMatchAll = () => {
                                  const matchUpdates = {};
                                  const amtUpdates = {};
                                  aTxns.forEach((t, i) => {
                                    const k = `${d}__${activeDrillUnit}__${activeDrillAsset}__${t.vn || i}__${i}`;
                                    const amt = t.dr > 0 ? t.dr : (t.cr > 0 ? t.cr : 0);
                                    matchUpdates[k] = {
                                      status: 'matched',
                                      manualAmount: amt,
                                      expectedAmount: amt,
                                      diff: 0,
                                      verifiedAt: new Date().toISOString()
                                    };
                                    amtUpdates[k] = String(amt);
                                  });
                                  setVoucherMatchData(prev => ({ ...prev, ...matchUpdates }));
                                  setVoucherManualAmounts(prev => ({ ...prev, ...amtUpdates }));
                                  setCashAssetMatchData(prevD => ({
                                    ...prevD,
                                    [d]: {
                                      ...(prevD[d] || {}),
                                      [activeDrillUnit]: {
                                        ...((prevD[d] || {})[activeDrillUnit] || {}),
                                        [activeDrillAsset]: {
                                          status: 'matched',
                                          manualAmount: defaultExpectedTarget,
                                          expectedAmount: defaultExpectedTarget,
                                          diff: 0,
                                          verifiedAt: new Date().toISOString()
                                        }
                                      }
                                    }
                                  }));
                                };

                                // Bulk fill book amounts into all inputs
                                const handleBookAll = () => {
                                  const amtUpdates = {};
                                  aTxns.forEach((t, i) => {
                                    const k = `${d}__${activeDrillUnit}__${activeDrillAsset}__${t.vn || i}__${i}`;
                                    const amt = t.dr > 0 ? t.dr : (t.cr > 0 ? t.cr : 0);
                                    amtUpdates[k] = String(amt);
                                  });
                                  setVoucherManualAmounts(prev => ({ ...prev, ...amtUpdates }));
                                };

                                // Bulk clear all entries for this asset
                                const handleClearAll = () => {
                                  const keysToRemove = new Set(aTxns.map((t, i) => `${d}__${activeDrillUnit}__${activeDrillAsset}__${t.vn || i}__${i}`));
                                  setVoucherManualAmounts(prev => {
                                    const copy = { ...prev };
                                    keysToRemove.forEach(k => delete copy[k]);
                                    return copy;
                                  });
                                  setVoucherMatchData(prev => {
                                    const copy = { ...prev };
                                    keysToRemove.forEach(k => delete copy[k]);
                                    return copy;
                                  });
                                  setCashAssetMatchData(prevD => {
                                    const copyD = { ...(prevD[d] || {}) };
                                    const copyU = { ...(copyD[activeDrillUnit] || {}) };
                                    delete copyU[activeDrillAsset];
                                    copyD[activeDrillUnit] = copyU;
                                    return { ...prevD, [d]: copyD };
                                  });
                                };

                                // Summary counts
                                const rowStatuses = aTxns.map((t, i) => {
                                  const k = `${d}__${activeDrillUnit}__${activeDrillAsset}__${t.vn || i}__${i}`;
                                  return (voucherMatchData[k]?.status) || (currentMatchStatus === 'matched' ? 'matched' : null);
                                });
                                const matchedCount = rowStatuses.filter(s => s === 'matched').length;
                                const unmatchedCount = rowStatuses.filter(s => s === 'not_matched').length;
                                const pendingCount = aTxns.length - matchedCount - unmatchedCount;
                                const allMatched = aTxns.length > 0 && matchedCount === aTxns.length;

                                return (
                                  <div>
                                    {/* Asset header */}
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                                      <div>
                                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                                          📄 Vouchers — <span style={{ color: '#7c3aed' }}>{activeDrillAsset}</span> ({aTxns.length} {aTxns.length === 1 ? 'entry' : 'entries'})
                                        </div>
                                        <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px', display: 'flex', gap: '12px' }}>
                                          <span style={{ color: '#059669', fontWeight: 600 }}>Total Receipts: {fmtINR(aDr)}</span>
                                          <span style={{ color: '#dc2626', fontWeight: 600 }}>Total Payments: {fmtINR(aCr)}</span>
                                        </div>
                                      </div>

                                      {/* Match Summary Indicator */}
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        {allMatched ? (
                                          <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: '#dcfce7', color: '#166534', border: '1px solid #86efac' }}>
                                            ✓ All {aTxns.length} Entries Matched
                                          </span>
                                        ) : unmatchedCount > 0 ? (
                                          <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5' }}>
                                            ✗ {unmatchedCount} Mismatched / {aTxns.length}
                                          </span>
                                        ) : matchedCount > 0 ? (
                                          <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd' }}>
                                            ⏳ {matchedCount}/{aTxns.length} Matched
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>

                                    {/* Voucher table with MATCH column placed in between RECEIPT (₹) and PAYMENT (₹) */}
                                    {aTxns.length === 0 ? (
                                      <div style={{ fontSize: '11.5px', color: '#94a3b8', fontStyle: 'italic' }}>No voucher movements found.</div>
                                    ) : (
                                      <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                                        <table style={{ width: '100%', fontSize: '11.5px', borderCollapse: 'collapse', background: '#fff', overflow: 'hidden' }}>
                                          <thead>
                                            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #cbd5e1', textAlign: 'left' }}>
                                              <th style={{ padding: '9px 10px', fontWeight: 700, fontSize: '11px', color: '#64748b', textTransform: 'uppercase', background: '#f8fafc', borderBottom: '2px solid #cbd5e1', width: '36px' }}>#</th>
                                              <th style={{ padding: '9px 10px', fontWeight: 700, fontSize: '11px', color: '#475569', textTransform: 'uppercase', background: '#f8fafc', borderBottom: '2px solid #cbd5e1' }}>VOUCHER NO</th>
                                              <th style={{ padding: '9px 10px', fontWeight: 700, fontSize: '11px', color: '#475569', textTransform: 'uppercase', background: '#f8fafc', borderBottom: '2px solid #cbd5e1' }}>VOUCHER TYPE</th>
                                              <th style={{ padding: '9px 10px', fontWeight: 700, fontSize: '11px', color: '#475569', textTransform: 'uppercase', background: '#f8fafc', borderBottom: '2px solid #cbd5e1' }}>PARTICULARS / LEDGER</th>
                                              <th style={{ padding: '9px 10px', fontWeight: 700, fontSize: '11px', color: '#475569', textTransform: 'uppercase', background: '#f8fafc', borderBottom: '2px solid #cbd5e1' }}>SUB-HEAD</th>
                                              <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800, fontSize: '11px', color: '#047857', textTransform: 'uppercase', background: '#f8fafc', borderBottom: '2px solid #cbd5e1' }}>RECEIPT (₹)</th>

                                              {/* Clean, neatly styled MATCH Header (between RECEIPT and PAYMENT) */}
                                              <th style={{ padding: '8px 12px', textAlign: 'center', background: '#f8fafc', borderBottom: '2px solid #cbd5e1', minWidth: '350px' }}>
                                                <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                                  <span style={{ fontSize: '11px', textTransform: 'uppercase', color: '#1e3a8a', fontWeight: 800, letterSpacing: '0.5px' }}>
                                                    MATCH
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={handleMatchAll}
                                                    style={{
                                                      display: 'inline-flex',
                                                      alignItems: 'center',
                                                      gap: '3px',
                                                      padding: '3px 9px',
                                                      fontSize: '10.5px',
                                                      background: '#16a34a',
                                                      color: '#ffffff',
                                                      border: 'none',
                                                      borderRadius: '4px',
                                                      cursor: 'pointer',
                                                      fontWeight: 700,
                                                      boxShadow: '0 1px 2px rgba(22, 163, 74, 0.2)',
                                                      whiteSpace: 'nowrap'
                                                    }}
                                                    title="Validate and match all entries"
                                                  >
                                                    <span>✓</span> Match All
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={handleBookAll}
                                                    style={{
                                                      display: 'inline-flex',
                                                      alignItems: 'center',
                                                      gap: '3px',
                                                      padding: '3px 9px',
                                                      fontSize: '10.5px',
                                                      background: '#2563eb',
                                                      color: '#ffffff',
                                                      border: 'none',
                                                      borderRadius: '4px',
                                                      cursor: 'pointer',
                                                      fontWeight: 700,
                                                      boxShadow: '0 1px 2px rgba(37, 99, 235, 0.2)',
                                                      whiteSpace: 'nowrap'
                                                    }}
                                                    title="Pre-fill voucher amounts into all manual inputs"
                                                  >
                                                    Book All
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={handleClearAll}
                                                    style={{
                                                      display: 'inline-flex',
                                                      alignItems: 'center',
                                                      padding: '3px 8px',
                                                      fontSize: '10.5px',
                                                      background: '#ffffff',
                                                      color: '#64748b',
                                                      border: '1px solid #cbd5e1',
                                                      borderRadius: '4px',
                                                      cursor: 'pointer',
                                                      fontWeight: 600,
                                                      whiteSpace: 'nowrap'
                                                    }}
                                                    title="Clear all manual inputs and match statuses"
                                                  >
                                                    Clear All
                                                  </button>
                                                </div>
                                              </th>

                                              <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800, fontSize: '11px', color: '#b91c1c', textTransform: 'uppercase', background: '#f8fafc', borderBottom: '2px solid #cbd5e1' }}>PAYMENT (₹)</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {aTxns.map((t, tIdx) => {
                                              const expectedRowAmt = t.dr > 0 ? t.dr : (t.cr > 0 ? t.cr : 0);
                                              const vKey = `${d}__${activeDrillUnit}__${activeDrillAsset}__${t.vn || tIdx}__${tIdx}`;
                                              const rowRecord = voucherMatchData[vKey] || {};
                                              const rowInput = voucherManualAmounts[vKey] !== undefined
                                                ? voucherManualAmounts[vKey]
                                                : (rowRecord.manualAmount !== undefined && rowRecord.manualAmount !== '' ? String(rowRecord.manualAmount) : '');
                                              const rowStatus = rowRecord.status || (currentMatchStatus === 'matched' ? 'matched' : null);
                                              const rowDiff = rowRecord.diff !== undefined ? rowRecord.diff : 0;

                                              return (
                                                <tr
                                                  key={tIdx}
                                                  style={{
                                                    borderBottom: '1px solid #f1f5f9',
                                                    background: rowStatus === 'matched' ? '#f0fdf4' : rowStatus === 'not_matched' ? '#fff5f5' : tIdx % 2 === 0 ? '#fff' : '#f8fafc'
                                                  }}
                                                >
                                                  <td style={{ padding: '6px 10px', color: '#94a3b8', fontWeight: 500 }}>{tIdx + 1}</td>
                                                  <td style={{ padding: '6px 10px', color: '#6366f1', fontWeight: 700 }}>{t.vn || '-'}</td>
                                                  <td style={{ padding: '6px 10px' }}>
                                                    <span style={{ background: '#f1f5f9', color: '#475569', padding: '1px 6px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 600 }}>
                                                      {t.vt || 'Voucher'}
                                                    </span>
                                                  </td>
                                                  <td style={{ padding: '6px 10px', color: '#1e293b', fontWeight: 600 }}>
                                                    {t.lg || '-'}
                                                    {t.di && <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 400, marginTop: '1px' }}>{t.di}</div>}
                                                  </td>
                                                  <td style={{ padding: '6px 10px', color: '#64748b', fontSize: '11px' }}>{t.sh || t.mh || '-'}</td>
                                                  <td style={{ padding: '6px 10px', textAlign: 'right', color: '#059669', fontWeight: 700 }}>{t.dr > 0 ? fmtINR(t.dr) : '-'}</td>

                                                  {/* Entry-level Manual Input, Verify/Match buttons & result in MATCH column */}
                                                  <td style={{ padding: '6px 8px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', justifyContent: 'center' }}>
                                                      {/* Manual Amount Input for this entry */}
                                                      <div style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        background: '#fff',
                                                        border: `1.5px solid ${rowStatus === 'matched' ? '#86efac' : rowStatus === 'not_matched' ? '#fca5a5' : '#cbd5e1'}`,
                                                        borderRadius: '5px',
                                                        padding: '2px 5px',
                                                        gap: '3px'
                                                      }}>
                                                        <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 700 }}>₹</span>
                                                        <input
                                                          type="number"
                                                          step="any"
                                                          placeholder="Enter amount"
                                                          value={rowInput}
                                                          onChange={(e) => {
                                                            const val = e.target.value;
                                                            setVoucherManualAmounts(prev => ({ ...prev, [vKey]: val }));
                                                          }}
                                                          onKeyDown={(e) => {
                                                            if (e.key === 'Enter') handleRowVerify(vKey, expectedRowAmt);
                                                            if (e.key === 'Escape') handleRowClear(vKey);
                                                          }}
                                                          style={{
                                                            width: '85px',
                                                            border: 'none',
                                                            outline: 'none',
                                                            fontSize: '11px',
                                                            fontWeight: 600,
                                                            color: '#1e293b',
                                                            textAlign: 'right'
                                                          }}
                                                          title="Manually enter physical or statement amount for this entry"
                                                        />
                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setVoucherManualAmounts(prev => ({ ...prev, [vKey]: String(expectedRowAmt) }));
                                                          }}
                                                          style={{
                                                            padding: '1px 5px',
                                                            fontSize: '10px',
                                                            background: '#eff6ff',
                                                            color: '#2563eb',
                                                            border: '1px solid #bfdbfe',
                                                            borderRadius: '3px',
                                                            cursor: 'pointer',
                                                            fontWeight: 600,
                                                            whiteSpace: 'nowrap'
                                                          }}
                                                          title={`Pre-fill voucher amount (${fmtINR(expectedRowAmt)})`}
                                                        >
                                                          Book
                                                        </button>
                                                      </div>

                                                      {/* Verify Button for this entry */}
                                                      <button
                                                        type="button"
                                                        onClick={() => handleRowVerify(vKey, expectedRowAmt)}
                                                        style={{
                                                          padding: '3px 8px',
                                                          borderRadius: '4px',
                                                          cursor: 'pointer',
                                                          fontSize: '10.5px',
                                                          fontWeight: 700,
                                                          background: '#3b82f6',
                                                          color: '#fff',
                                                          border: '1px solid #2563eb',
                                                          display: 'inline-flex',
                                                          alignItems: 'center',
                                                          gap: '2px',
                                                          whiteSpace: 'nowrap'
                                                        }}
                                                        title="Verify entered amount against voucher"
                                                      >
                                                        🔍 Verify
                                                      </button>

                                                      {/* Match Button for this entry */}
                                                      <button
                                                        type="button"
                                                        onClick={() => handleRowMatch(vKey, expectedRowAmt)}
                                                        style={{
                                                          padding: '3px 8px',
                                                          borderRadius: '4px',
                                                          cursor: 'pointer',
                                                          fontSize: '10.5px',
                                                          fontWeight: 700,
                                                          background: rowStatus === 'matched' ? '#16a34a' : '#dcfce7',
                                                          color: rowStatus === 'matched' ? '#fff' : '#166534',
                                                          border: `1.5px solid ${rowStatus === 'matched' ? '#16a34a' : '#86efac'}`,
                                                          display: 'inline-flex',
                                                          alignItems: 'center',
                                                          gap: '2px',
                                                          whiteSpace: 'nowrap'
                                                        }}
                                                        title="Mark this entry as Matched"
                                                      >
                                                        ✓ Match
                                                      </button>

                                                      {/* Match status badge for this entry */}
                                                      {rowStatus === 'matched' ? (
                                                        <span style={{ fontSize: '10px', background: '#dcfce7', color: '#166534', padding: '2px 6px', borderRadius: '8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                                          ✓ Matched
                                                        </span>
                                                      ) : rowStatus === 'not_matched' ? (
                                                        <span style={{ fontSize: '10px', background: '#fee2e2', color: '#991b1b', padding: '2px 6px', borderRadius: '8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                                          ✗ {rowDiff !== 0 ? `Diff: ${fmtINR(rowDiff)}` : 'Mismatch'}
                                                        </span>
                                                      ) : null}

                                                      {(rowStatus || rowInput) && (
                                                        <button
                                                          type="button"
                                                          onClick={() => handleRowClear(vKey)}
                                                          style={{
                                                            padding: '2px 5px',
                                                            background: 'transparent',
                                                            border: '1px solid #cbd5e1',
                                                            borderRadius: '3px',
                                                            cursor: 'pointer',
                                                            fontSize: '10px',
                                                            color: '#94a3b8',
                                                            whiteSpace: 'nowrap'
                                                          }}
                                                          title="Clear this entry"
                                                        >
                                                          ✕
                                                        </button>
                                                      )}
                                                    </div>
                                                  </td>

                                                  <td style={{ padding: '6px 10px', textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>{t.cr > 0 ? fmtINR(t.cr) : '-'}</td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                          <tfoot>
                                            <tr style={{ background: '#f1f5f9', fontWeight: 700, borderTop: '2px solid #cbd5e1' }}>
                                              <td colSpan={5} style={{ padding: '6px 10px', color: '#1e293b' }}>Total ({aTxns.length} vouchers)</td>
                                              <td style={{ padding: '6px 10px', textAlign: 'right', color: '#059669' }}>{fmtINR(aDr)}</td>

                                              {/* Match summary result in MATCH column footer */}
                                              <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                                                {allMatched ? (
                                                  <span style={{ fontSize: '11px', background: '#16a34a', color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>
                                                    ✓ All {aTxns.length} Matched
                                                  </span>
                                                ) : unmatchedCount > 0 ? (
                                                  <span style={{ fontSize: '11px', background: '#dc2626', color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>
                                                    ✗ {unmatchedCount} Mismatched / {aTxns.length}
                                                  </span>
                                                ) : matchedCount > 0 ? (
                                                  <span style={{ fontSize: '11px', background: '#0284c7', color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>
                                                    {matchedCount}/{aTxns.length} Matched
                                                  </span>
                                                ) : (
                                                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>Pending ({aTxns.length})</span>
                                                )}
                                              </td>

                                              <td style={{ padding: '6px 10px', textAlign: 'right', color: '#dc2626' }}>{fmtINR(aCr)}</td>
                                            </tr>
                                          </tfoot>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }

      // 5F. TDS / TCS Compliance Suite
      if (auditSubView === 'tds') {
        const tdsTxns = data.filter((r) => {
          const combined = (r.sh + ' ' + r.lg + ' ' + r.mh).toLowerCase();
          return combined.includes('tds') || combined.includes('tcs') || combined.includes('tax deducted') || combined.includes('tax collected');
        });

        const totalTDS = tdsTxns.reduce((s, r) => s + r.dr + r.cr, 0);

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit
            </button>

            {renderExportToolbar('TDS/TCS Compliance', 'auditTDSTable')}

            <div style={{ border: '2px dashed #dc2626', borderRadius: '12px', padding: '24px', textAlign: 'center', background: '#fef2f2', margin: '15px 0' }}>
              <div style={{ fontSize: '28px', marginBottom: '8px' }}>📊</div>
              <div style={{ fontWeight: 600, color: '#dc2626', marginBottom: '4px' }}>Upload 26AS / TDS Certificate</div>
              <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>Excel/CSV with TDS/TCS details from TRACES</div>
              <label style={{ background: '#dc2626', color: '#fff', padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>
                Upload 26AS
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFileUpload(e, (json, name) => setAuditUploadedData({ rows: json, fileName: name }))}
                />
              </label>
              {auditUploadedData && (
                <div style={{ marginTop: '10px', fontSize: '12px', color: '#059669', fontWeight: 600 }}>
                  ✓ Loaded 26AS Data from {auditUploadedData.fileName} ({auditUploadedData.rows.length} entries)
                </div>
              )}
            </div>

            {tdsTxns.length > 0 ? (
              <div>
                <div className="dd-summary">
                  <div className="dd-summary-card"><div className="dd-sum-label">TDS/TCS Entries Found</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{tdsTxns.length}</div></div>
                  <div className="dd-summary-card"><div className="dd-sum-label">Total Amount</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalTDS)}</div></div>
                </div>

                <table className="dd-account-table" id="auditTDSTable">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Sub Head</th>
                      <th>Ledger</th>
                      <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                      <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tdsTxns.map((r, i) => (
                      <tr key={i}>
                        <td>{formatDate(r.d)}</td>
                        <td>{r.sh}</td>
                        <td className="acct-name">{r.lg}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ padding: '30px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '8px', margin: '15px 0' }}>
                <div style={{ fontSize: '24px', marginBottom: '8px' }}>📭</div>
                <div>No TDS/TCS transactions found in current data. Upload 26AS data to check compliance.</div>
              </div>
            )}
          </div>
        );
      }

      // 5G. Stock Audit Suite (Interactive Stock In / Stock Out Management)
      if (auditSubView === 'stock') {
        const stockTxns = data.filter((r) => {
          const mh = (r.mh || '').toLowerCase(), sh = (r.sh || '').toLowerCase();
          return mh.includes('stock') || sh.includes('stock') || sh.includes('inventory') || mh.includes('inventory');
        });

        // Fetch opening stock from Tally only (closingStock opVal/opQty and effOB stock records)
        let stockOB = 0;
        let stockOBQty = 0;
        const itemOpeningMap = {}; // item-wise opening stock from Tally

        // Build map of Tally closing stock items
        const tallyCSMap = {};
        (closingStock || []).forEach(cs => {
          const itemName = cs.itemName || cs.as || cs.at || cs.lg || cs.item || 'Stock Item';
          const val = cs.val !== undefined ? Number(cs.val) : ((Number(cs.qty) || 0) * (Number(cs.rate) || 0));
          const qty = Number(cs.qty) || 0;
          const rate = Number(cs.rate) || 0;
          const uom = cs.uom || '';
          if (!tallyCSMap[itemName]) {
            tallyCSMap[itemName] = { val: 0, qty: 0, rate, uom, count: 0 };
          }
          tallyCSMap[itemName].val += val;
          tallyCSMap[itemName].qty += qty;
          if (rate > 0) tallyCSMap[itemName].rate = rate;
          if (uom) tallyCSMap[itemName].uom = uom;
          tallyCSMap[itemName].count += 1;
        });

        // 1. From Tally closingStock / opening stock records
        (closingStock || []).forEach(cs => {
          const opV = cs.opVal !== undefined ? Number(cs.opVal) : ((Number(cs.opQty) || 0) * (Number(cs.opRate) || 0));
          const opQ = Number(cs.opQty) || 0;
          if (opV > 0 || opQ > 0) {
            stockOB += opV;
            stockOBQty += opQ;
            const itemName = cs.itemName || cs.as || cs.at || cs.lg || cs.item || 'Stock Item';
            if (!itemOpeningMap[itemName]) itemOpeningMap[itemName] = { opVal: 0, opQty: 0 };
            itemOpeningMap[itemName].opVal += opV;
            itemOpeningMap[itemName].opQty += opQ;
          }
        });

        // 2. If stockOB is 0 or additionally from Tally Opening Balances (effOB)
        const effOB = getEffectiveOB ? getEffectiveOB() : (openingBalances || []);
        const stockOBRecords = filterBalanceOB(effOB, 'stock');
        stockOBRecords.forEach((ob) => {
          const opV = (Number(ob.obDr) || 0) - (Number(ob.obCr) || 0);
          const opQ = Number(ob.opQty) || 0;
          if (stockOB === 0) {
            stockOB += opV;
            stockOBQty += opQ;
          }
          const itemName = ob.lg || ob.sh || ob.as || 'Stock Item';
          if (!itemOpeningMap[itemName]) {
            itemOpeningMap[itemName] = { opVal: opV, opQty: opQ };
          }
        });

        // Tally stock transactions mapped to standard format
        const tallyInTxns = stockTxns.filter(r => r.dr > 0).map((r, i) => ({
          id: `tally_in_${i}`,
          isTally: true,
          date: r.d || '',
          partyName: r.lg || r.sh || 'Tally Inward',
          gstNo: r.gst || r.gstin || '—',
          invoiceNo: r.vn || 'Tally Entry',
          itemName: r.as || r.sh || 'Stock Item',
          qty: r.qty || 0,
          rate: r.rate || (r.qty > 0 ? Math.round((r.dr / r.qty) * 100) / 100 : 0),
          val: r.dr || 0
        }));

        const tallyOutTxns = stockTxns.filter(r => r.cr > 0).map((r, i) => ({
          id: `tally_out_${i}`,
          isTally: true,
          date: r.d || '',
          partyName: r.lg || r.sh || 'Tally Outward',
          gstNo: r.gst || r.gstin || '—',
          invoiceNo: r.vn || 'Tally Entry',
          itemName: r.as || r.sh || 'Stock Item',
          qty: r.qty || 0,
          rate: r.rate || (r.qty > 0 ? Math.round((r.cr / r.qty) * 100) / 100 : 0),
          val: r.cr || 0
        }));

        const allStockIn = [...stockInEntries, ...tallyInTxns];
        const allStockOut = [...stockOutEntries, ...tallyOutTxns];

        const totalStockInVal = allStockIn.reduce((sum, item) => sum + (Number(item.val) || 0), 0);
        const totalStockInQty = allStockIn.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

        const totalStockOutVal = allStockOut.reduce((sum, item) => sum + (Number(item.val) || 0), 0);
        const totalStockOutQty = allStockOut.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

        // Core Stock Audit Formula: Opening Value + In Value - Out Value = Closing Value
        const openingValue = stockOB;
        const inValue = totalStockInVal;
        const outValue = totalStockOutVal;
        const closingValue = openingValue + inValue - outValue;
        const closingQty = stockOBQty + totalStockInQty - totalStockOutQty;

        // Aggregate accounts/parties for Stock In & Stock Out side-by-side card tables
        const stockInAccountMap = {};
        allStockIn.forEach((r) => {
          const acctName = (r.partyName && r.partyName !== '—' && r.partyName !== 'Tally Inward')
            ? r.partyName
            : (r.itemName && r.itemName !== 'Stock Item' ? r.itemName : (r.partyName || r.itemName || 'Stock Inward Entry'));
          if (!stockInAccountMap[acctName]) {
            stockInAccountMap[acctName] = { name: acctName, val: 0, qty: 0, count: 0, raw: r };
          }
          stockInAccountMap[acctName].val += Number(r.val) || 0;
          stockInAccountMap[acctName].qty += Number(r.qty) || 0;
          stockInAccountMap[acctName].count += 1;
        });
        const stockInAccountRows = Object.values(stockInAccountMap).sort((a, b) => b.val - a.val);

        const stockOutAccountMap = {};
        allStockOut.forEach((r) => {
          const acctName = (r.partyName && r.partyName !== '—' && r.partyName !== 'Tally Outward')
            ? r.partyName
            : (r.itemName && r.itemName !== 'Stock Item' ? r.itemName : (r.partyName || r.itemName || 'Stock Outward Entry'));
          if (!stockOutAccountMap[acctName]) {
            stockOutAccountMap[acctName] = { name: acctName, val: 0, qty: 0, count: 0, raw: r };
          }
          stockOutAccountMap[acctName].val += Number(r.val) || 0;
          stockOutAccountMap[acctName].qty += Number(r.qty) || 0;
          stockOutAccountMap[acctName].count += 1;
        });
        const stockOutAccountRows = Object.values(stockOutAccountMap).sort((a, b) => b.val - a.val);

        // Build comprehensive stock audit rows across all items
        const allStockItemNames = Array.from(new Set([
          ...Object.keys(itemOpeningMap),
          ...allStockIn.map(x => x.itemName),
          ...allStockOut.map(x => x.itemName),
          ...Object.keys(tallyCSMap)
        ])).filter(Boolean);

        const stockAuditRows = allStockItemNames.map(name => {
          const opV = itemOpeningMap[name]?.opVal || 0;
          const opQ = itemOpeningMap[name]?.opQty || 0;
          const inItems = allStockIn.filter(x => x.itemName === name);
          const outItems = allStockOut.filter(x => x.itemName === name);
          const inV = inItems.reduce((s, x) => s + (Number(x.val) || 0), 0);
          const inQ = inItems.reduce((s, x) => s + (Number(x.qty) || 0), 0);
          const outV = outItems.reduce((s, x) => s + (Number(x.val) || 0), 0);
          const outQ = outItems.reduce((s, x) => s + (Number(x.qty) || 0), 0);
          const itemClosingVal = opV + inV - outV;
          const itemClosingQty = opQ + inQ - outQ;
          const avgRate = (itemClosingQty !== 0 && itemClosingVal !== 0)
            ? Math.abs(itemClosingVal / itemClosingQty)
            : (inQ > 0 ? (inV / inQ) : (opQ > 0 ? (opV / opQ) : (tallyCSMap[name]?.rate || 0)));

          const tallyCS = tallyCSMap[name] || null;
          const userVer = stockVerificationData[name];

          let ver = null;
          if (userVer) {
            const diffVal = userVer.diffVal !== undefined ? userVer.diffVal : (Number(userVer.physicalVal || 0) - itemClosingVal);
            const diffQty = userVer.diffQty !== undefined ? userVer.diffQty : (Number(userVer.physicalQty || 0) - itemClosingQty);
            const isMatch = Math.abs(diffVal) <= 1 && Math.abs(diffQty) <= 0.01;
            ver = {
              ...userVer,
              diffVal,
              diffQty,
              status: isMatch ? 'verified' : 'discrepancy'
            };
          }

          return {
            name,
            opV,
            opQ,
            inV,
            inQ,
            outV,
            outQ,
            itemClosingVal,
            itemClosingQty,
            avgRate,
            tallyCS,
            ver,
            uom: tallyCS?.uom || ''
          };
        });

        let stockVerifiedCount = 0, stockDiscrepancyCount = 0, stockPendingCount = 0;
        stockAuditRows.forEach(r => {
          if (r.ver) {
            if (r.ver.status === 'verified') stockVerifiedCount++;
            else stockDiscrepancyCount++;
          } else {
            stockPendingCount++;
          }
        });
        const totalStockItems = stockAuditRows.length;

        // Auto-calculate Value when Qty or Rate changes in Stock In Form
        const handleStockInChange = (field, value) => {
          setStockInForm(prev => {
            const updated = { ...prev, [field]: value };
            if (field === 'qty' || field === 'rate') {
              const q = parseFloat(field === 'qty' ? value : prev.qty) || 0;
              const r = parseFloat(field === 'rate' ? value : prev.rate) || 0;
              if (q > 0 && r > 0) {
                updated.val = String(Math.round(q * r * 100) / 100);
              }
            }
            return updated;
          });
        };

        // Auto-calculate Value when Qty or Rate changes in Stock Out Form
        const handleStockOutChange = (field, value) => {
          setStockOutForm(prev => {
            const updated = { ...prev, [field]: value };
            if (field === 'qty' || field === 'rate') {
              const q = parseFloat(field === 'qty' ? value : prev.qty) || 0;
              const r = parseFloat(field === 'rate' ? value : prev.rate) || 0;
              if (q > 0 && r > 0) {
                updated.val = String(Math.round(q * r * 100) / 100);
              }
            }
            return updated;
          });
        };

        const handleAddStockIn = (e) => {
          if (e) e.preventDefault();
          const q = parseFloat(stockInForm.qty) || 0;
          const r = parseFloat(stockInForm.rate) || 0;
          let v = parseFloat(stockInForm.val);
          if (isNaN(v) || v === 0) v = q * r;

          if (!stockInForm.partyName && !stockInForm.invoiceNo && v === 0 && q === 0) {
            alert('Please enter party name or invoice number and quantity/value.');
            return;
          }

          const newEntry = {
            id: 'in_' + Date.now(),
            date: stockInForm.date || new Date().toISOString().slice(0, 10),
            partyName: stockInForm.partyName || 'Supplier',
            gstNo: stockInForm.gstNo || '—',
            invoiceNo: stockInForm.invoiceNo || 'INV-' + (stockInEntries.length + 1),
            itemName: stockInForm.itemName || 'Petrol (MS)',
            qty: q,
            rate: r,
            val: v,
            createdAt: new Date().toISOString()
          };

          setStockInEntries([newEntry, ...stockInEntries]);
          setStockInForm({
            date: new Date().toISOString().slice(0, 10),
            partyName: '',
            gstNo: '',
            invoiceNo: '',
            itemName: 'Petrol (MS)',
            qty: '',
            rate: '',
            val: ''
          });
        };

        const handleAddStockOut = (e) => {
          if (e) e.preventDefault();
          const q = parseFloat(stockOutForm.qty) || 0;
          const r = parseFloat(stockOutForm.rate) || 0;
          let v = parseFloat(stockOutForm.val);
          if (isNaN(v) || v === 0) v = q * r;

          if (!stockOutForm.partyName && !stockOutForm.invoiceNo && v === 0 && q === 0) {
            alert('Please enter party name or invoice number and quantity/value.');
            return;
          }

          const newEntry = {
            id: 'out_' + Date.now(),
            date: stockOutForm.date || new Date().toISOString().slice(0, 10),
            partyName: stockOutForm.partyName || 'Counter / Customer',
            gstNo: stockOutForm.gstNo || '—',
            invoiceNo: stockOutForm.invoiceNo || 'BILL-' + (stockOutEntries.length + 1),
            itemName: stockOutForm.itemName || 'Petrol (MS)',
            qty: q,
            rate: r,
            val: v,
            createdAt: new Date().toISOString()
          };

          setStockOutEntries([newEntry, ...stockOutEntries]);
          setStockOutForm({
            date: new Date().toISOString().slice(0, 10),
            partyName: '',
            gstNo: '',
            invoiceNo: '',
            itemName: 'Petrol (MS)',
            qty: '',
            rate: '',
            val: ''
          });
        };

        const handleDeleteStockIn = (id) => {
          if (window.confirm('Are you sure you want to remove this Stock In entry?')) {
            setStockInEntries(prev => prev.filter(item => item.id !== id));
          }
        };

        const handleDeleteStockOut = (id) => {
          if (window.confirm('Are you sure you want to remove this Stock Out entry?')) {
            setStockOutEntries(prev => prev.filter(item => item.id !== id));
          }
        };

        const handleSaveStockVerify = (name, bookVal, bookQty, avgR) => {
          const pQ = parseFloat(stockInputQty);
          let pV = parseFloat(stockInputVal);
          if (isNaN(pQ) && isNaN(pV)) {
            alert('Please enter physical count quantity or value.');
            return;
          }
          const actualQ = !isNaN(pQ) ? pQ : (avgR > 0 ? (pV / avgR) : 0);
          if (isNaN(pV)) {
            pV = Math.round(actualQ * (avgR || 1) * 100) / 100;
          }
          const diffVal = Math.round((pV - bookVal) * 100) / 100;
          const diffQty = Math.round((actualQ - bookQty) * 100) / 100;
          const status = (Math.abs(diffVal) <= 1 && Math.abs(diffQty) <= 0.01) ? 'verified' : 'discrepancy';
          setStockVerificationData(prev => ({
            ...prev,
            [name]: {
              physicalQty: actualQ,
              physicalVal: pV,
              status,
              diffVal,
              diffQty,
              source: 'manual',
              verifiedAt: new Date().toISOString()
            }
          }));
          setStockEditingItem(null);
          setStockInputQty('');
          setStockInputVal('');
        };

        const handleQuickPass = (name, bookVal, bookQty) => {
          setStockVerificationData(prev => ({
            ...prev,
            [name]: {
              physicalQty: bookQty,
              physicalVal: bookVal,
              status: 'verified',
              diffVal: 0,
              diffQty: 0,
              source: 'quick_pass',
              verifiedAt: new Date().toISOString()
            }
          }));
          setStockEditingItem(null);
        };

        const handleAutoValidateAll = () => {
          const newVer = { ...stockVerificationData };
          stockAuditRows.forEach(r => {
            if (r.tallyCS) {
              const diffV = Math.round((r.tallyCS.val - r.itemClosingVal) * 100) / 100;
              const diffQ = Math.round((r.tallyCS.qty - r.itemClosingQty) * 100) / 100;
              const isMatch = Math.abs(diffV) <= 1 && Math.abs(diffQ) <= 0.01;
              newVer[r.name] = {
                physicalQty: r.tallyCS.qty,
                physicalVal: r.tallyCS.val,
                status: isMatch ? 'verified' : 'discrepancy',
                diffVal: diffV,
                diffQty: diffQ,
                source: 'tally_auto',
                verifiedAt: new Date().toISOString()
              };
            } else {
              newVer[r.name] = {
                physicalQty: r.itemClosingQty,
                physicalVal: r.itemClosingVal,
                status: 'verified',
                diffVal: 0,
                diffQty: 0,
                source: 'auto_pass',
                verifiedAt: new Date().toISOString()
              };
            }
          });
          setStockVerificationData(newVer);
        };

        const handleResetStockVerifications = () => {
          if (window.confirm('Reset all stock item verifications back to unverified?')) {
            setStockVerificationData({});
            setStockEditingItem(null);
          }
        };

        const sLower = (stockSearchText || '').toLowerCase();
        const filteredInRows = allStockIn.filter(r =>
          !sLower ||
          (r.date && r.date.toLowerCase().includes(sLower)) ||
          (r.partyName && r.partyName.toLowerCase().includes(sLower)) ||
          (r.gstNo && r.gstNo.toLowerCase().includes(sLower)) ||
          (r.invoiceNo && String(r.invoiceNo).toLowerCase().includes(sLower)) ||
          (r.itemName && r.itemName.toLowerCase().includes(sLower))
        );

        const filteredOutRows = allStockOut.filter(r =>
          !sLower ||
          (r.date && r.date.toLowerCase().includes(sLower)) ||
          (r.partyName && r.partyName.toLowerCase().includes(sLower)) ||
          (r.gstNo && r.gstNo.toLowerCase().includes(sLower)) ||
          (r.invoiceNo && String(r.invoiceNo).toLowerCase().includes(sLower)) ||
          (r.itemName && r.itemName.toLowerCase().includes(sLower))
        );

        const filteredStockAuditRows = stockAuditRows.filter(r => {
          const matchesSearch = !sLower || r.name.toLowerCase().includes(sLower);
          if (!matchesSearch) return false;
          if (stockAuditFilter === 'verified') return r.ver && r.ver.status === 'verified';
          if (stockAuditFilter === 'discrepancy') return r.ver && r.ver.status === 'discrepancy';
          if (stockAuditFilter === 'pending') return !r.ver;
          return true;
        });

        return (
          <div>
            {/* Header Navigation & Back */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
              <button className="dd-back-btn" onClick={() => setAuditSubView(null)} style={{ margin: 0 }}>
                ← Back to Audit
              </button>

              {/* View Switcher Tabs */}
              <div style={{ display: 'flex', background: '#f1f5f9', padding: '4px', borderRadius: '10px', gap: '4px' }}>
                <button
                  type="button"
                  onClick={() => setStockActiveTab('all')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: stockActiveTab === 'all' ? '#1e293b' : 'transparent',
                    color: stockActiveTab === 'all' ? '#fff' : '#64748b',
                    boxShadow: stockActiveTab === 'all' ? '0 2px 6px rgba(0,0,0,0.15)' : 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  📊 All Overview & Physical Audit
                </button>
                <button
                  type="button"
                  onClick={() => setStockActiveTab('in')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: stockActiveTab === 'in' ? 'linear-gradient(135deg, #059669, #047857)' : 'transparent',
                    color: stockActiveTab === 'in' ? '#fff' : '#047857',
                    boxShadow: stockActiveTab === 'in' ? '0 2px 6px rgba(5,150,105,0.3)' : 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  📥 Stock In ({allStockIn.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockActiveTab('out')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: stockActiveTab === 'out' ? 'linear-gradient(135deg, #dc2626, #b91c1c)' : 'transparent',
                    color: stockActiveTab === 'out' ? '#fff' : '#b91c1c',
                    boxShadow: stockActiveTab === 'out' ? '0 2px 6px rgba(220,38,38,0.3)' : 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  📤 Stock Out ({allStockOut.length})
                </button>
              </div>
            </div>

            {/* INTERACTIVE BUTTON SUMMARY CARDS (Formula: Opening + In - Out = Closing) */}
            <div className="dd-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '18px' }}>

              {/* Card 1: OPENING VALUE (Fetched from Tally only) */}
              <div className="dd-summary-card" style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px' }}>
                <div className="dd-sum-label" style={{ fontSize: '11px', color: '#4338ca', fontWeight: 700, textTransform: 'uppercase' }}>OPENING STOCK</div>
                <div className="dd-sum-val" style={{ color: '#6366f1', fontSize: '20px', fontWeight: 800, marginTop: '4px' }}>
                  {fmtINR(openingValue)}
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                  Qty: {stockOBQty.toLocaleString()} units (From Tally)
                </div>
              </div>

              {/* Card 2: IN VALUE (STOCK IN BUTTON) */}
              <div
                onClick={() => setStockActiveTab('in')}
                title="Click to add Stock In entries and view Inward Table"
                style={{
                  background: stockActiveTab === 'in' ? '#ecfdf5' : '#ffffff',
                  border: stockActiveTab === 'in' ? '2px solid #10b981' : '1px solid #d1fae5',
                  borderRadius: '12px',
                  padding: '14px 16px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: stockActiveTab === 'in' ? '0 4px 14px rgba(16, 185, 129, 0.25)' : '0 2px 6px rgba(0,0,0,0.04)',
                  position: 'relative',
                  transform: stockActiveTab === 'in' ? 'translateY(-2px)' : 'none'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="dd-sum-label" style={{ fontSize: '11px', color: '#047857', fontWeight: 800, textTransform: 'uppercase' }}>
                    IN VALUE (STOCK IN)
                  </div>
                  <span style={{ fontSize: '10px', fontWeight: 800, background: '#d1fae5', color: '#065f46', padding: '2px 8px', borderRadius: '12px' }}>
                    {stockActiveTab === 'in' ? '● Active' : '📥 Click to View'}
                  </span>
                </div>
                <div className="dd-sum-val" style={{ color: '#059669', fontSize: '22px', fontWeight: 900, marginTop: '4px' }}>
                  {fmtINR(inValue)}
                </div>
                <div style={{ fontSize: '11px', color: '#047857', marginTop: '2px', fontWeight: 600 }}>
                  Qty: {totalStockInQty.toLocaleString()} units | {allStockIn.length} entries
                </div>
              </div>

              {/* Card 3: OUT VALUE (STOCK OUT BUTTON) */}
              <div
                onClick={() => setStockActiveTab('out')}
                title="Click to add Stock Out entries and view Outward Table"
                style={{
                  background: stockActiveTab === 'out' ? '#fff1f2' : '#ffffff',
                  border: stockActiveTab === 'out' ? '2px solid #ef4444' : '1px solid #fee2e2',
                  borderRadius: '12px',
                  padding: '14px 16px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: stockActiveTab === 'out' ? '0 4px 14px rgba(239, 68, 68, 0.25)' : '0 2px 6px rgba(0,0,0,0.04)',
                  position: 'relative',
                  transform: stockActiveTab === 'out' ? 'translateY(-2px)' : 'none'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="dd-sum-label" style={{ fontSize: '11px', color: '#b91c1c', fontWeight: 800, textTransform: 'uppercase' }}>
                    OUT VALUE (STOCK OUT)
                  </div>
                  <span style={{ fontSize: '10px', fontWeight: 800, background: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '12px' }}>
                    {stockActiveTab === 'out' ? '● Active' : '📤 Click to View'}
                  </span>
                </div>
                <div className="dd-sum-val" style={{ color: '#dc2626', fontSize: '22px', fontWeight: 900, marginTop: '4px' }}>
                  {fmtINR(outValue)}
                </div>
                <div style={{ fontSize: '11px', color: '#b91c1c', marginTop: '2px', fontWeight: 600 }}>
                  Qty: {totalStockOutQty.toLocaleString()} units | {allStockOut.length} entries
                </div>
              </div>

              {/* Card 4: CLOSING VALUE (Opening + In - Out) */}
              <div className="dd-summary-card" style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px' }}>
                <div className="dd-sum-label" style={{ fontSize: '11px', color: '#334155', fontWeight: 700, textTransform: 'uppercase' }}>BOOK CLOSING VALUE</div>
                <div className={`dd-sum-val ${closingValue >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '20px', fontWeight: 800, marginTop: '4px' }}>
                  {fmtINR(closingValue)}
                </div>
                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                  Opening + In - Out {closingQty !== 0 ? `(Net: ${closingQty.toLocaleString()} units)` : ''}
                </div>
              </div>

            </div>

            {/* Datalist for stock item auto-suggestions */}
            <datalist id="stockItemOptions">
              <option value="Petrol (MS)" />
              <option value="Speed / Premium Petrol" />
              <option value="Diesel (HSD)" />
              <option value="CNG" />
              <option value="Engine Oil" />
              <option value="Lubricants" />
              <option value="Auto LPG" />
            </datalist>

            {/* ========================================================================= */}
            {/* VIEW 1: STOCK IN FORM & SEPARATE INWARD TABLE */}
            {/* ========================================================================= */}
            {stockActiveTab === 'in' && (
              <div>
                {/* INPUT FORM: STOCK IN */}
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '18px 20px', marginBottom: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <div style={{ fontSize: '14px', fontWeight: 800, color: '#166534', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>📥 Add Stock In (Inward / Receipt / Purchase Entry)</span>
                    </div>
                    <span style={{ fontSize: '11px', color: '#15803d', fontWeight: 600 }}>* Value will auto-calculate as Qty × Rate</span>
                  </div>

                  <form onSubmit={handleAddStockIn}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Date *</label>
                        <input
                          type="date"
                          value={stockInForm.date}
                          onChange={(e) => handleStockInChange('date', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Party Name *</label>
                        <input
                          type="text"
                          placeholder="e.g. IOCL Depot / Bharat Petroleum"
                          value={stockInForm.partyName}
                          onChange={(e) => handleStockInChange('partyName', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>GST No</label>
                        <input
                          type="text"
                          placeholder="e.g. 37AAAAA0000A1Z5"
                          value={stockInForm.gstNo}
                          onChange={(e) => handleStockInChange('gstNo', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Invoice No *</label>
                        <input
                          type="text"
                          placeholder="e.g. INV-2025-084"
                          value={stockInForm.invoiceNo}
                          onChange={(e) => handleStockInChange('invoiceNo', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Stock Item</label>
                        <input
                          type="text"
                          list="stockItemOptions"
                          placeholder="e.g. Petrol (MS)"
                          value={stockInForm.itemName}
                          onChange={(e) => handleStockInChange('itemName', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Qty (Inward) *</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="e.g. 5000"
                          value={stockInForm.qty}
                          onChange={(e) => handleStockInChange('qty', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff', textAlign: 'right' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Rate (₹) *</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="e.g. 94.50"
                          value={stockInForm.rate}
                          onChange={(e) => handleStockInChange('rate', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff', textAlign: 'right' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Value (₹) *</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="e.g. 472500"
                          value={stockInForm.val}
                          onChange={(e) => handleStockInChange('val', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #059669', fontSize: '12px', background: '#fff', fontWeight: 700, color: '#059669', textAlign: 'right' }}
                          required
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setStockInForm({ date: new Date().toISOString().slice(0, 10), partyName: '', gstNo: '', invoiceNo: '', itemName: 'Petrol (MS)', qty: '', rate: '', val: '' })}
                        style={{ padding: '6px 14px', background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Clear Form
                      </button>
                      <button
                        type="submit"
                        style={{ padding: '6px 18px', background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', boxShadow: '0 2px 6px rgba(16, 185, 129, 0.3)' }}
                      >
                        + Add Stock In Entry
                      </button>
                    </div>
                  </form>
                </div>

                {/* SEPARATE STOCK IN TABLE */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#047857' }}>
                    📋 Stock In (Inward) Transactions Table ({filteredInRows.length} entries)
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="dd-search"
                      placeholder="Search Stock In (Party, Invoice, GST, Item)..."
                      value={stockSearchText}
                      onChange={(e) => setStockSearchText(e.target.value)}
                      style={{ margin: 0, width: '280px', padding: '6px 10px', fontSize: '12px' }}
                    />
                    {renderExportToolbar('Stock In Transactions', 'stockInTable')}
                  </div>
                </div>

                <div className="dd-table-container">
                  <table className="dd-account-table" id="stockInTable">
                    <thead>
                      <tr style={{ background: '#ecfdf5' }}>
                        <th style={{ width: '40px' }}>#</th>
                        <th>Date</th>
                        <th>Invoice / Ref No</th>
                        <th>Party Name (Supplier)</th>
                        <th>GST No</th>
                        <th>Stock Item</th>
                        <th style={{ textAlign: 'right' }}>Qty</th>
                        <th style={{ textAlign: 'right' }}>Rate (₹)</th>
                        <th style={{ textAlign: 'right' }}>Stock In Value (₹)</th>
                        <th style={{ textAlign: 'center', width: '70px' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInRows.length === 0 ? (
                        <tr>
                          <td colSpan="10" style={{ textAlign: 'center', color: '#64748b', padding: '24px' }}>
                            No Stock In entries found. Use the form above to add an inward transaction.
                          </td>
                        </tr>
                      ) : (
                        filteredInRows.map((r, idx) => (
                          <tr key={r.id || idx}>
                            <td style={{ color: '#94a3b8', fontSize: '11px' }}>{idx + 1}</td>
                            <td>{formatDate(r.date)}</td>
                            <td><span style={{ fontWeight: 700, color: '#1e293b' }}>{r.invoiceNo}</span></td>
                            <td className="acct-name">{r.partyName}</td>
                            <td style={{ fontSize: '11px', color: '#64748b' }}>{r.gstNo || '—'}</td>
                            <td><span className="badge" style={{ background: '#dbeafe', color: '#1d4ed8' }}>{r.itemName}</span></td>
                            <td style={{ textAlign: 'right', fontWeight: 600, color: '#047857' }}>{Number(r.qty).toLocaleString()}</td>
                            <td style={{ textAlign: 'right', color: '#6366f1' }}>{fmtRate(r.rate)}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: '#059669' }}>{fmtINR(r.val)}</td>
                            <td style={{ textAlign: 'center' }}>
                              {!r.isTally ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStockIn(r.id)}
                                  title="Delete entry"
                                  style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5', padding: '2px 6px', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}
                                >
                                  🗑️
                                </button>
                              ) : (
                                <span style={{ fontSize: '10px', color: '#94a3b8' }}>Tally</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredInRows.length > 0 && (
                      <tfoot>
                        <tr style={{ background: '#f0fdf4', fontWeight: 800 }}>
                          <td colSpan="6" style={{ textAlign: 'right' }}>Total Stock In:</td>
                          <td style={{ textAlign: 'right', color: '#047857' }}>{totalStockInQty.toLocaleString()}</td>
                          <td></td>
                          <td style={{ textAlign: 'right', color: '#059669', fontSize: '14px' }}>{fmtINR(totalStockInVal)}</td>
                          <td></td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* VIEW 2: STOCK OUT FORM & SEPARATE OUTWARD TABLE */}
            {/* ========================================================================= */}
            {stockActiveTab === 'out' && (
              <div>
                {/* INPUT FORM: STOCK OUT */}
                <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '12px', padding: '18px 20px', marginBottom: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <div style={{ fontSize: '14px', fontWeight: 800, color: '#9f1239', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>📤 Add Stock Out (Outward / Issue / Sale Entry)</span>
                    </div>
                    <span style={{ fontSize: '11px', color: '#e11d48', fontWeight: 600 }}>* Value will auto-calculate as Qty × Rate</span>
                  </div>

                  <form onSubmit={handleAddStockOut}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Date *</label>
                        <input
                          type="date"
                          value={stockOutForm.date}
                          onChange={(e) => handleStockOutChange('date', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Party Name *</label>
                        <input
                          type="text"
                          placeholder="e.g. Counter Sales / Police Vehicle Dept"
                          value={stockOutForm.partyName}
                          onChange={(e) => handleStockOutChange('partyName', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>GST No</label>
                        <input
                          type="text"
                          placeholder="e.g. 37AAAAA0000A1Z5 / Consumer"
                          value={stockOutForm.gstNo}
                          onChange={(e) => handleStockOutChange('gstNo', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Invoice / Bill No *</label>
                        <input
                          type="text"
                          placeholder="e.g. BILL-2025-102"
                          value={stockOutForm.invoiceNo}
                          onChange={(e) => handleStockOutChange('invoiceNo', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Stock Item</label>
                        <input
                          type="text"
                          list="stockItemOptions"
                          placeholder="e.g. Petrol (MS)"
                          value={stockOutForm.itemName}
                          onChange={(e) => handleStockOutChange('itemName', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Qty (Outward) *</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="e.g. 4500"
                          value={stockOutForm.qty}
                          onChange={(e) => handleStockOutChange('qty', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff', textAlign: 'right' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Rate (₹) *</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="e.g. 102.50"
                          value={stockOutForm.rate}
                          onChange={(e) => handleStockOutChange('rate', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff', textAlign: 'right' }}
                          required
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Value (₹) *</label>
                        <input
                          type="number"
                          step="any"
                          placeholder="e.g. 461250"
                          value={stockOutForm.val}
                          onChange={(e) => handleStockOutChange('val', e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #dc2626', fontSize: '12px', background: '#fff', fontWeight: 700, color: '#dc2626', textAlign: 'right' }}
                          required
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setStockOutForm({ date: new Date().toISOString().slice(0, 10), partyName: '', gstNo: '', invoiceNo: '', itemName: 'Petrol (MS)', qty: '', rate: '', val: '' })}
                        style={{ padding: '6px 14px', background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Clear Form
                      </button>
                      <button
                        type="submit"
                        style={{ padding: '6px 18px', background: 'linear-gradient(135deg, #ef4444, #dc2626)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', boxShadow: '0 2px 6px rgba(239, 68, 68, 0.3)' }}
                      >
                        + Add Stock Out Entry
                      </button>
                    </div>
                  </form>
                </div>

                {/* SEPARATE STOCK OUT TABLE */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#b91c1c' }}>
                    📋 Stock Out (Outward) Transactions Table ({filteredOutRows.length} entries)
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="dd-search"
                      placeholder="Search Stock Out (Party, Invoice, GST, Item)..."
                      value={stockSearchText}
                      onChange={(e) => setStockSearchText(e.target.value)}
                      style={{ margin: 0, width: '280px', padding: '6px 10px', fontSize: '12px' }}
                    />
                    {renderExportToolbar('Stock Out Transactions', 'stockOutTable')}
                  </div>
                </div>

                <div className="dd-table-container">
                  <table className="dd-account-table" id="stockOutTable">
                    <thead>
                      <tr style={{ background: '#fff1f2' }}>
                        <th style={{ width: '40px' }}>#</th>
                        <th>Date</th>
                        <th>Invoice / Bill No</th>
                        <th>Party Name (Customer / Unit)</th>
                        <th>GST No</th>
                        <th>Stock Item</th>
                        <th style={{ textAlign: 'right' }}>Qty</th>
                        <th style={{ textAlign: 'right' }}>Rate (₹)</th>
                        <th style={{ textAlign: 'right' }}>Stock Out Value (₹)</th>
                        <th style={{ textAlign: 'center', width: '70px' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOutRows.length === 0 ? (
                        <tr>
                          <td colSpan="10" style={{ textAlign: 'center', color: '#64748b', padding: '24px' }}>
                            No Stock Out entries found. Use the form above to add an outward transaction.
                          </td>
                        </tr>
                      ) : (
                        filteredOutRows.map((r, idx) => (
                          <tr key={r.id || idx}>
                            <td style={{ color: '#94a3b8', fontSize: '11px' }}>{idx + 1}</td>
                            <td>{formatDate(r.date)}</td>
                            <td><span style={{ fontWeight: 700, color: '#1e293b' }}>{r.invoiceNo}</span></td>
                            <td className="acct-name">{r.partyName}</td>
                            <td style={{ fontSize: '11px', color: '#64748b' }}>{r.gstNo || '—'}</td>
                            <td><span className="badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>{r.itemName}</span></td>
                            <td style={{ textAlign: 'right', fontWeight: 600, color: '#b91c1c' }}>{Number(r.qty).toLocaleString()}</td>
                            <td style={{ textAlign: 'right', color: '#6366f1' }}>{fmtRate(r.rate)}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: '#dc2626' }}>{fmtINR(r.val)}</td>
                            <td style={{ textAlign: 'center' }}>
                              {!r.isTally ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStockOut(r.id)}
                                  title="Delete entry"
                                  style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5', padding: '2px 6px', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}
                                >
                                  🗑️
                                </button>
                              ) : (
                                <span style={{ fontSize: '10px', color: '#94a3b8' }}>Tally</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredOutRows.length > 0 && (
                      <tfoot>
                        <tr style={{ background: '#fff1f2', fontWeight: 800 }}>
                          <td colSpan="6" style={{ textAlign: 'right' }}>Total Stock Out:</td>
                          <td style={{ textAlign: 'right', color: '#b91c1c' }}>{totalStockOutQty.toLocaleString()}</td>
                          <td></td>
                          <td style={{ textAlign: 'right', color: '#dc2626', fontSize: '14px' }}>{fmtINR(totalStockOutVal)}</td>
                          <td></td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* VIEW 3: ALL OVERVIEW & RECONCILIATION TABLE */}
            {/* ========================================================================= */}
            {stockActiveTab === 'all' && (
              <div>
                {/* Audit Verification KPI Status Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                  <div className="audit-summary-card" style={{ borderLeft: '3px solid #6366f1', background: '#fff', padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div className="label" style={{ fontSize: '11px', color: '#475569', fontWeight: 700, textTransform: 'uppercase' }}>📦 Total Stock Items</div>
                    <div className="value" style={{ color: '#1e293b', fontSize: '20px', fontWeight: 800, marginTop: '2px' }}>
                      {totalStockItems} <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 500 }}>items in audit</span>
                    </div>
                  </div>

                  <div className="audit-summary-card" style={{ borderLeft: '3px solid #059669', background: '#fff', padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div className="label" style={{ fontSize: '11px', color: '#047857', fontWeight: 700, textTransform: 'uppercase' }}>✅ Passed / Verified</div>
                    <div className="value" style={{ color: '#059669', fontSize: '20px', fontWeight: 800, marginTop: '2px' }}>
                      {stockVerifiedCount} <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 500 }}>/ {totalStockItems} items</span>
                    </div>
                  </div>

                  <div className="audit-summary-card" style={{ borderLeft: '3px solid #dc2626', background: '#fff', padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div className="label" style={{ fontSize: '11px', color: '#b91c1c', fontWeight: 700, textTransform: 'uppercase' }}>⚠️ Discrepancy / Variance</div>
                    <div className="value" style={{ color: '#dc2626', fontSize: '20px', fontWeight: 800, marginTop: '2px' }}>
                      {stockDiscrepancyCount} <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 500 }}>items with variance</span>
                    </div>
                  </div>

                  <div className="audit-summary-card" style={{ borderLeft: '3px solid #94a3b8', background: '#fff', padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div className="label" style={{ fontSize: '11px', color: '#475569', fontWeight: 700, textTransform: 'uppercase' }}>⏳ Pending Physical Audit</div>
                    <div className="value" style={{ color: '#64748b', fontSize: '20px', fontWeight: 800, marginTop: '2px' }}>
                      {stockPendingCount} <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 500 }}>awaiting count</span>
                    </div>
                  </div>
                </div>

                {/* Side-by-side Card Tables */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '14px', marginBottom: '18px', width: '100%', boxSizing: 'border-box' }}>

                  {/* Stock In Card Table */}
                  <div style={{ background: '#fff', borderRadius: '8px', padding: '10px 14px', boxShadow: '0 1px 4px rgba(0,0,0,0.05)', border: '1px solid #e2e8f0', minWidth: 0, boxSizing: 'border-box' }}>
                    <h3
                      style={{ fontSize: '13.5px', fontWeight: 700, color: '#7c3aed', marginBottom: '8px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      onClick={() => {
                        setStockSearchText('');
                        setStockActiveTab('in');
                      }}
                      title="Click to view full Stock In table & add entries"
                    >
                      <span>Stock In (Inward) →</span>
                      <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#7c3aed' }}>
                        {fmtINR(totalStockInVal)}
                      </span>
                    </h3>
                    <div style={{ overflowX: 'hidden', overflowY: 'auto', maxHeight: '180px', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                      <table className="dd-account-table" style={{ fontSize: '11.5px', width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', margin: 0 }}>
                        <thead>
                          <tr>
                            <th style={{ width: '60%', padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, color: '#475569', background: '#f8fafc', textTransform: 'uppercase', borderBottom: '1px solid #e2e8f0' }}>ACCOUNT / SUPPLIER</th>
                            <th style={{ width: '40%', padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, color: '#475569', background: '#f8fafc', textAlign: 'right', textTransform: 'uppercase', borderBottom: '1px solid #e2e8f0' }}>AMOUNT (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stockInAccountRows.length === 0 ? (
                            <tr>
                              <td colSpan="2" style={{ textAlign: 'center', color: '#94a3b8', padding: '14px 10px', fontSize: '11.5px' }}>
                                No accounts
                              </td>
                            </tr>
                          ) : (
                            stockInAccountRows.map((r, i) => (
                              <tr
                                key={i}
                                style={{ cursor: 'pointer' }}
                                onClick={() => {
                                  setStockSearchText(r.name);
                                  setStockActiveTab('in');
                                }}
                                title={`Click to view Stock In entries for ${r.name}`}
                              >
                                <td className="acct-name" style={{ padding: '6px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '11.5px' }} title={r.name}>
                                  {r.name} →
                                </td>
                                <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 600, color: '#059669', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                                  {fmtINR(r.val)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Stock Out Card Table */}
                  <div style={{ background: '#fff', borderRadius: '8px', padding: '10px 14px', boxShadow: '0 1px 4px rgba(0,0,0,0.05)', border: '1px solid #e2e8f0', minWidth: 0, boxSizing: 'border-box' }}>
                    <h3
                      style={{ fontSize: '13.5px', fontWeight: 700, color: '#059669', marginBottom: '8px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      onClick={() => {
                        setStockSearchText('');
                        setStockActiveTab('out');
                      }}
                      title="Click to view full Stock Out table & add entries"
                    >
                      <span>Stock Out (Outward) →</span>
                      <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#059669' }}>
                        {fmtINR(totalStockOutVal)}
                      </span>
                    </h3>
                    <div style={{ overflowX: 'hidden', overflowY: 'auto', maxHeight: '180px', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                      <table className="dd-account-table" style={{ fontSize: '11.5px', width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', margin: 0 }}>
                        <thead>
                          <tr>
                            <th style={{ width: '60%', padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, color: '#475569', background: '#f8fafc', textTransform: 'uppercase', borderBottom: '1px solid #e2e8f0' }}>ACCOUNT / CUSTOMER</th>
                            <th style={{ width: '40%', padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, color: '#475569', background: '#f8fafc', textAlign: 'right', textTransform: 'uppercase', borderBottom: '1px solid #e2e8f0' }}>AMOUNT (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stockOutAccountRows.length === 0 ? (
                            <tr>
                              <td colSpan="2" style={{ textAlign: 'center', color: '#94a3b8', padding: '14px 10px', fontSize: '11.5px' }}>
                                No accounts
                              </td>
                            </tr>
                          ) : (
                            stockOutAccountRows.map((r, i) => (
                              <tr
                                key={i}
                                style={{ cursor: 'pointer' }}
                                onClick={() => {
                                  setStockSearchText(r.name);
                                  setStockActiveTab('out');
                                }}
                                title={`Click to view Stock Out entries for ${r.name}`}
                              >
                                <td className="acct-name" style={{ padding: '6px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '11.5px' }} title={r.name}>
                                  {r.name} →
                                </td>
                                <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 600, color: '#dc2626', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                                  {fmtINR(r.val)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                </div>

                {/* Filter and Action Toolbar */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 12px 0', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`audit-filter-btn ${stockAuditFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setStockAuditFilter('all')}
                      style={{ padding: '4px 10px', fontSize: '11.5px' }}
                    >
                      All ({totalStockItems})
                    </button>
                    <button
                      type="button"
                      className={`audit-filter-btn ${stockAuditFilter === 'verified' ? 'active' : ''}`}
                      onClick={() => setStockAuditFilter('verified')}
                      style={{ padding: '4px 10px', fontSize: '11.5px', color: stockAuditFilter === 'verified' ? '#fff' : '#059669' }}
                    >
                      ✅ Passed ({stockVerifiedCount})
                    </button>
                    <button
                      type="button"
                      className={`audit-filter-btn ${stockAuditFilter === 'discrepancy' ? 'active' : ''}`}
                      onClick={() => setStockAuditFilter('discrepancy')}
                      style={{ padding: '4px 10px', fontSize: '11.5px', color: stockAuditFilter === 'discrepancy' ? '#fff' : '#dc2626' }}
                    >
                      ⚠️ Discrepancy ({stockDiscrepancyCount})
                    </button>
                    <button
                      type="button"
                      className={`audit-filter-btn ${stockAuditFilter === 'pending' ? 'active' : ''}`}
                      onClick={() => setStockAuditFilter('pending')}
                      style={{ padding: '4px 10px', fontSize: '11.5px' }}
                    >
                      ⏳ Pending ({stockPendingCount})
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      className="dd-search"
                      placeholder="Search Stock Item..."
                      value={stockSearchText}
                      onChange={(e) => setStockSearchText(e.target.value)}
                      style={{ margin: 0, width: '200px', padding: '5px 10px', fontSize: '12px' }}
                    />
                    <button
                      type="button"
                      onClick={handleAutoValidateAll}
                      style={{ padding: '6px 12px', background: 'linear-gradient(135deg, #059669, #047857)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px', boxShadow: '0 2px 4px rgba(5,150,105,0.2)' }}
                      title="Validate all stock items matching Tally closing stock and manual entries"
                    >
                      <span>⚡ Auto-Validate All</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetStockVerifications}
                      style={{ padding: '6px 10px', background: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                      title="Reset all verifications"
                    >
                      🔄 Reset
                    </button>
                    {renderExportToolbar('Stock Audit Summary', 'auditStockTable')}
                  </div>
                </div>

                {/* Combined Stock Items Movement & Physical Count Validation Table */}
                <div className="dd-table-container">
                  <table className="dd-account-table" id="auditStockTable">
                    <thead>
                      <tr style={{ background: '#f8fafc' }}>
                        <th>Stock Item</th>
                        <th style={{ textAlign: 'right' }}>Opening Value (₹)</th>
                        <th style={{ textAlign: 'right' }}>Stock In Qty</th>
                        <th style={{ textAlign: 'right' }}>In Value (₹)</th>
                        <th style={{ textAlign: 'right' }}>Stock Out Qty</th>
                        <th style={{ textAlign: 'right' }}>Out Value (₹)</th>
                        <th style={{ textAlign: 'right' }}>Book Closing (₹)</th>
                        <th style={{ textAlign: 'right', minWidth: '160px' }}>Physical Count</th>
                        <th style={{ textAlign: 'right', minWidth: '110px' }}>Variance (₹)</th>
                        <th style={{ textAlign: 'center', minWidth: '160px' }}>Validation Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStockAuditRows.length === 0 ? (
                        <tr>
                          <td colSpan="10" style={{ textAlign: 'center', color: '#64748b', padding: '30px' }}>
                            No stock items match the current filter.
                          </td>
                        </tr>
                      ) : (
                        filteredStockAuditRows.map((r, i) => {
                          const isEditing = stockEditingItem === r.name;
                          const hasVer = !!r.ver;
                          const isVerified = hasVer && r.ver.status === 'verified';
                          const isDiscrepancy = hasVer && r.ver.status === 'discrepancy';

                          return (
                            <tr key={i} style={{ background: isEditing ? '#f8fafc' : undefined }}>
                              <td className="acct-name">
                                <span style={{ fontWeight: 700, color: '#1e293b' }}>{r.name}</span>
                                {r.uom && (
                                  <span style={{ fontSize: '10px', marginLeft: '6px', color: '#64748b', background: '#f1f5f9', padding: '1px 5px', borderRadius: '3px' }}>
                                    {r.uom}
                                  </span>
                                )}
                                {r.tallyCS && (
                                  <div style={{ fontSize: '10px', color: '#7c3aed', marginTop: '1px' }}>
                                    Tally CS: {r.tallyCS.qty.toLocaleString()} @ {fmtINR(r.tallyCS.val)}
                                  </div>
                                )}
                              </td>
                              <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>{fmtINR(r.opV)}</td>
                              <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>{r.inQ.toLocaleString()}</td>
                              <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(r.inV)}</td>
                              <td style={{ textAlign: 'right', color: '#b91c1c', fontWeight: 600 }}>{r.outQ.toLocaleString()}</td>
                              <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(r.outV)}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700 }} className={r.itemClosingVal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                                <div>{fmtINR(r.itemClosingVal)}</div>
                                <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 500 }}>{r.itemClosingQty.toLocaleString()} units</div>
                              </td>

                              {/* Physical Count Column */}
                              <td style={{ textAlign: 'right' }}>
                                {isEditing ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                      <span style={{ fontSize: '10px', color: '#64748b' }}>Qty:</span>
                                      <input
                                        type="number"
                                        step="any"
                                        placeholder="Qty"
                                        value={stockInputQty}
                                        onChange={(e) => {
                                          const q = e.target.value;
                                          setStockInputQty(q);
                                          const numQ = parseFloat(q);
                                          if (!isNaN(numQ) && r.avgRate > 0) {
                                            setStockInputVal(String(Math.round(numQ * r.avgRate * 100) / 100));
                                          }
                                        }}
                                        style={{ padding: '3px 6px', fontSize: '11px', width: '85px', borderRadius: '4px', border: '1px solid #3b82f6', textAlign: 'right' }}
                                        autoFocus
                                      />
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                      <span style={{ fontSize: '10px', color: '#64748b' }}>₹:</span>
                                      <input
                                        type="number"
                                        step="any"
                                        placeholder="Value"
                                        value={stockInputVal}
                                        onChange={(e) => setStockInputVal(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && handleSaveStockVerify(r.name, r.itemClosingVal, r.itemClosingQty, r.avgRate)}
                                        style={{ padding: '3px 6px', fontSize: '11px', width: '85px', borderRadius: '4px', border: '1px solid #3b82f6', textAlign: 'right' }}
                                      />
                                    </div>
                                  </div>
                                ) : hasVer ? (
                                  <div>
                                    <div style={{ fontWeight: 700, color: isVerified ? '#059669' : '#dc2626', fontSize: '12px' }}>
                                      {fmtINR(r.ver.physicalVal)}
                                    </div>
                                    <div style={{ fontSize: '10px', color: '#64748b' }}>
                                      {Number(r.ver.physicalQty || 0).toLocaleString()} units
                                      {r.ver.source === 'tally_auto' && <span style={{ color: '#7c3aed', marginLeft: '4px' }}>(Tally)</span>}
                                    </div>
                                  </div>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>—</span>
                                )}
                              </td>

                              {/* Variance Column */}
                              <td style={{ textAlign: 'right' }}>
                                {hasVer ? (
                                  isVerified ? (
                                    <span style={{ color: '#059669', fontWeight: 700, fontSize: '11.5px' }}>✓ 0.00 (Pass)</span>
                                  ) : (
                                    <div>
                                      <div style={{ color: '#dc2626', fontWeight: 800, fontSize: '12px' }}>
                                        {r.ver.diffVal > 0 ? `+${fmtINR(r.ver.diffVal)}` : fmtINR(r.ver.diffVal)}
                                      </div>
                                      <div style={{ fontSize: '10px', color: '#b91c1c' }}>
                                        {r.ver.diffQty > 0 ? `+${r.ver.diffQty}` : r.ver.diffQty} units
                                      </div>
                                    </div>
                                  )
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>—</span>
                                )}
                              </td>

                              {/* Action & Status Column */}
                              <td style={{ textAlign: 'center' }}>
                                {isEditing ? (
                                  <div style={{ display: 'flex', gap: '4px', justifyContent: 'center', flexWrap: 'wrap' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveStockVerify(r.name, r.itemClosingVal, r.itemClosingQty, r.avgRate)}
                                      style={{ padding: '3px 8px', background: '#059669', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickPass(r.name, r.itemClosingVal, r.itemClosingQty)}
                                      style={{ padding: '3px 8px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                                      title="Match Book Stock exactly as Pass"
                                    >
                                      Match (Pass)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setStockEditingItem(null)}
                                      style={{ padding: '3px 6px', background: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ) : hasVer ? (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                                    <span
                                      className={`audit-tag ${isVerified ? 'audit-status-matched' : 'audit-status-unmatched'}`}
                                      style={{
                                        cursor: 'pointer',
                                        background: isVerified ? '#dcfce7' : '#fee2e2',
                                        color: isVerified ? '#166534' : '#991b1b',
                                        fontWeight: 700,
                                        padding: '3px 8px',
                                        borderRadius: '4px',
                                        fontSize: '11px'
                                      }}
                                      onClick={() => {
                                        setStockEditingItem(r.name);
                                        setStockInputQty(String(r.ver.physicalQty ?? ''));
                                        setStockInputVal(String(r.ver.physicalVal ?? ''));
                                      }}
                                      title="Click to edit physical count"
                                    >
                                      {isVerified ? '✓ Pass' : `⚠️ ${fmtINR(Math.abs(r.ver.diffVal))} Diff`}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStockEditingItem(r.name);
                                        setStockInputQty(String(r.ver.physicalQty ?? ''));
                                        setStockInputVal(String(r.ver.physicalVal ?? ''));
                                      }}
                                      style={{ padding: '2px 6px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '10px', cursor: 'pointer', color: '#475569' }}
                                      title="Edit count"
                                    >
                                      ✏️ Edit
                                    </button>
                                  </div>
                                ) : (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                                    <span className="audit-tag" style={{ background: '#f1f5f9', color: '#64748b', fontSize: '11px', padding: '3px 8px', borderRadius: '4px' }}>
                                      ⏳ Pending
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStockEditingItem(r.name);
                                        setStockInputQty(String(r.itemClosingQty || ''));
                                        setStockInputVal(String(r.itemClosingVal || ''));
                                      }}
                                      style={{ padding: '3px 8px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                                      title="Enter physical count"
                                    >
                                      🔍 Verify
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickPass(r.name, r.itemClosingVal, r.itemClosingQty)}
                                      style={{ padding: '3px 8px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                                      title="Quick Pass (Match Book Stock)"
                                    >
                                      ⚡ Pass
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                        <td>Total ({stockAuditRows.length} items):</td>
                        <td style={{ textAlign: 'right', color: '#6366f1' }}>{fmtINR(openingValue)}</td>
                        <td style={{ textAlign: 'right', color: '#047857' }}>{totalStockInQty.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', color: '#059669' }}>{fmtINR(inValue)}</td>
                        <td style={{ textAlign: 'right', color: '#b91c1c' }}>{totalStockOutQty.toLocaleString()}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626' }}>{fmtINR(outValue)}</td>
                        <td style={{ textAlign: 'right' }} className={closingValue >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(closingValue)}
                        </td>
                        <td style={{ textAlign: 'right', color: '#059669' }}>
                          {fmtINR(stockAuditRows.reduce((sum, r) => sum + (r.ver ? Number(r.ver.physicalVal || 0) : 0), 0))}
                        </td>
                        <td style={{ textAlign: 'right', color: '#dc2626' }}>
                          {fmtINR(stockAuditRows.reduce((sum, r) => sum + (r.ver ? Number(r.ver.diffVal || 0) : 0), 0))}
                        </td>
                        <td style={{ textAlign: 'center', fontSize: '11px', color: '#059669' }}>
                          {stockVerifiedCount} / {totalStockItems} Passed
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      }
    }

    return <div>Detail view for {JSON.stringify(currentView)}</div>;
  };

  // =========================================================================
  // BREADCRUMBS & HEADER TITLES GENERATOR
  // =========================================================================

  const getBreadcrumbs = () => {
    if (!currentView) return null;
    const { category, ledger, type, reportType, balType, unit, asset, ledgerName, account } = currentView;

    if (type === 'balance' || type === 'stock') {
      const activeBal = type === 'stock' ? 'stock' : balType;
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', bankod: 'Bank OD', stock: 'Stock in Hand' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>{titles[activeBal] || 'Balances'}</strong></>;
    }
    if (type === 'balUnitAssets') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', bankod: 'Bank OD', stock: 'Stock in Hand' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType]}</span> → <strong>{unit}</strong></>;
    }
    if (type === 'balAssetAccounts') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', bankod: 'Bank OD', stock: 'Stock in Hand' };
      if (balType === 'bankod') {
        return (
          <>
            <span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> →{' '}
            <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType]}</span> →{' '}
            <strong>{unit}</strong>
          </>
        );
      }
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType]}</span> → <span onClick={() => pushState({ type: 'balUnitAssets', balType, unit })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{unit}</span> → <strong>{asset}</strong></>;
    }
    if (type === 'balAccountTxns') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', bankod: 'Bank OD', stock: 'Stock in Hand' };
      if (balType === 'bankod') {
        return (
          <>
            <span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> →{' '}
            <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType] || 'Balances'}</span> →{' '}
            <span onClick={() => pushState({ type: 'balAssetAccounts', balType, unit, asset: asset || 'General' })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{unit}</span> →{' '}
            <strong>{ledgerName}</strong>
          </>
        );
      }
      return (
        <>
          <span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> →{' '}
          <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType] || 'Balances'}</span> →{' '}
          <span onClick={() => pushState({ type: 'balUnitAssets', balType, unit })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{unit}</span> →{' '}
          <span onClick={() => pushState({ type: 'balAssetAccounts', balType, unit, asset })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{asset}</span> →{' '}
          <strong>{ledgerName}</strong>
        </>
      );
    }

    if (type === 'unitReport') {
      const titles = { profit: 'Unit Wise Profit Report', networth: 'Unit Wise Net Worth Report', working: 'Unit Wise Working Capital Report', fuel: 'Unit Wise Fuel Station Report', fuelStation: 'Unit Wise Fuel Station Report' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>{titles[reportType] || 'Unit Wise Profit Report'}</strong></>;
    }
    if (type === 'unitAssets') {
      const titles = { profit: 'Unit Wise Profit Report', networth: 'Unit Wise Net Worth Report', working: 'Unit Wise Working Capital Report', fuel: 'Unit Wise Fuel Station Report', fuelStation: 'Unit Wise Fuel Station Report' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'unitReport', reportType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[reportType] || 'Unit Wise Profit Report'}</span> → <strong>{unit}</strong></>;
    }
    if (type === 'unitNetProfitBreakdown') {
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'unitReport', reportType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Unit Wise Profit Report</span> → <strong>{unit} — Net Profit</strong></>;
    }
    if (type === 'unitAccounts') {
      const titles = { profit: 'Unit Wise Profit Report', networth: 'Unit Wise Net Worth Report', working: 'Unit Wise Working Capital Report', fuel: 'Unit Wise Fuel Station Report', fuelStation: 'Unit Wise Fuel Station Report' };
      return (
        <>
          <span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> →{' '}
          <span onClick={() => pushState({ type: 'unitReport', reportType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[reportType] || 'Unit Wise Profit Report'}</span> →{' '}
          <span onClick={() => pushState({ type: 'unitAssets', reportType, unit })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{unit}</span> →{' '}
          <strong>{asset}</strong>
        </>
      );
    }
    if (type === 'unitLedger') {
      const titles = { profit: 'Unit Wise Profit Report', networth: 'Unit Wise Net Worth Report', working: 'Unit Wise Working Capital Report', fuel: 'Unit Wise Fuel Station Report', fuelStation: 'Unit Wise Fuel Station Report' };
      return (
        <>
          <span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> →{' '}
          <span onClick={() => pushState({ type: 'unitReport', reportType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[reportType] || 'Unit Wise Profit Report'}</span> →{' '}
          <span onClick={() => pushState({ type: 'unitAssets', reportType, unit })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{unit}</span> →{' '}
          <span onClick={() => pushState({ type: 'unitAccounts', reportType, unit, asset })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{asset}</span> →{' '}
          <strong>{account}</strong>
        </>
      );
    }

    if (type === 'incExpUnitAssets') {
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'category', category: 'Income & Expenditure' })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Income & Expenditure</span> → <strong>{unit}</strong></>;
    }

    if (type === 'assetWiseTransactions') {
      const selectedUnit = currentView.unit || 'Unit';
      const selectedAsset = currentView.assetName || currentView.asset || 'Asset';
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'category', category: 'Income & Expenditure' })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Income & Expenditure</span> → <span onClick={() => pushState({ type: 'incExpUnitAssets', unit: selectedUnit })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{selectedUnit}</span> → <strong>{selectedAsset}</strong></>;
    }

    if (type === 'audit') {
      if (!auditSubView) {
        return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>Audit</strong></>;
      }
      const titles = {
        bank: 'Bank Reconciliation',
        sales: 'Sales vs GSTR-1',
        purchase: 'Purchase Audit',
        cash: 'Cash Verification',
        tds: 'TDS/TCS Compliance',
        stock: 'Stock Audit',
        distexp: 'District Expenditure'
      };
      if (auditPartyView) {
        const parentLabel = auditSubView === 'distexp' ? 'District Expenditure' : 'Purchase Audit';
        return (
          <>
            <span onClick={() => { setAuditSubView(null); setAuditPartyView(null); setAuditVerifyReportFilter(null); setAuditBankMonth(null); }} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Audit</span> →{' '}
            <span onClick={() => setAuditPartyView(null)} style={{ cursor: 'pointer', textDecoration: 'underline', color: '#60a5fa' }}>{parentLabel}</span> →{' '}
            <strong>{auditPartyView.partyName}</strong>
          </>
        );
      }
      if (auditVerifyReportFilter) {
        const parentLabel = auditSubView === 'distexp' ? 'District Expenditure Audit' : 'Purchase Audit';
        const statusLabels = { verified: '✅ Verified', observation: '🔍 Observation', nongenuine: '❌ Non Genuine', pending: '⏳ Pending' };
        return (
          <>
            <span onClick={() => { setAuditSubView(null); setAuditPartyView(null); setAuditVerifyReportFilter(null); setAuditBankMonth(null); }} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Audit</span> →{' '}
            <span onClick={() => setAuditVerifyReportFilter(null)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{parentLabel}</span> →{' '}
            <strong>{statusLabels[auditVerifyReportFilter.filterStatus]}</strong>
          </>
        );
      }
      if (auditSubView === 'bank' && auditBankMonth !== null) {
        const monthNames = { 1: 'January', 2: 'February', 3: 'March', 4: 'April', 5: 'May', 6: 'June', 7: 'July', 8: 'August', 9: 'September', 10: 'October', 11: 'November', 12: 'December' };
        const mName = monthNames[auditBankMonth] || `Month ${auditBankMonth}`;
        return (
          <>
            <span onClick={() => { setAuditSubView(null); setAuditBankMonth(null); }} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Audit</span> →{' '}
            <span onClick={() => setAuditBankMonth(null)} style={{ cursor: 'pointer', textDecoration: 'underline', color: '#60a5fa' }}>Bank Reconciliation</span> →{' '}
            <strong>{mName}</strong>
          </>
        );
      }
      return (
        <>
          <span onClick={() => { setAuditSubView(null); setAuditPartyView(null); setAuditVerifyReportFilter(null); setAuditBankMonth(null); }} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Audit</span> →{' '}
          <strong>{titles[auditSubView] || 'Audit Module'}</strong>
        </>
      );
    }

    if (ledger) {
      return (
        <>
          <span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> →{' '}
          <span onClick={() => setCurrentView({ type: 'category', category })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>
            {category}
          </span> → <strong>{ledger}</strong>
        </>
      );
    }

    return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>{category || 'Report'}</strong></>;
  };

  const getHeaderTitle = () => {
    if (!currentView) return 'Financial Drilldown';
    const { type, reportType, balType, category, ledger, unit, asset, assetName, ledgerName, account } = currentView;

    if (type === 'category') {
      if (category === 'Net Profit' || category === 'Income & Expenditure') return 'Net Profit Breakdown';
      if (category === 'Net Worth') return 'Net Worth Breakdown';
      if (category === 'Working Capital') return 'Working Capital Breakdown';
    }

    if (type === 'incExpUnitAssets') return `📊 ${unit || 'Unit'} — Asset Wise Income & Expenditure`;
    if (type === 'assetWiseTransactions') return `💸 ${assetName || asset || 'Asset'} — Financial Drilldown`;

    if (type === 'balance' || type === 'stock' || type === 'balUnitAssets' || type === 'balAssetAccounts' || type === 'balAccountTxns') {
      const activeBal = type === 'stock' ? 'stock' : balType;
      if (activeBal === 'stock') {
        if (ledgerName) return `📦 ${ledgerName} — Stock Item Details`;
        if (asset) return `📦 ${unit} / ${asset} — Stock Items`;
        if (unit) return `📦 ${unit} — Stock in Hand`;
        return '📦 Stock in Hand';
      }
      if (ledgerName) return ledgerName;
      if (asset) return `${unit} / ${asset} — Accounts`;
      if (unit) return activeBal === 'bankod' ? `💳 ${unit} — Bank OD Accounts` : `${unit} — ${(activeBal || '').toUpperCase()} Assets`;
      if (activeBal === 'cash') return '💵 Cash in Hand Accounts';
      if (activeBal === 'bank') return '🏦 Bank Accounts & Balances';
      if (activeBal === 'bankod') return '💳 Bank OD Accounts & Balances';
      if (activeBal === 'stock') return '📦 Stock & Inventory Balances';
    }

    if (type === 'unitReport' || type === 'unitAssets' || type === 'unitAccounts' || type === 'unitLedger') {
      if (account) return `${account} — Ledger`;
      if (asset) return `${unit} / ${asset} — Accounts`;
      if (unit) return `${unit} — Assets Breakdown`;
      if (reportType === 'fuel' || reportType === 'fuelStation') return '⛽ Unit Wise Fuel Station Report';
      if (reportType === 'profit' || reportType === 'unitProfit') return '📊 Unit Wise Profit Report';
      if (reportType === 'networth' || reportType === 'unitNetWorth') return '📊 Unit Wise Net Worth Report';
      if (reportType === 'working' || reportType === 'unitWorking') return '📊 Unit Wise Working Capital Report';
    }

    if (type === 'audit') {
      if (!auditSubView) return 'Audit Module';
      if (auditSubView === 'bank') {
        if (auditBankMonth !== null) {
          const monthNames = { 1: 'January', 2: 'February', 3: 'March', 4: 'April', 5: 'May', 6: 'June', 7: 'July', 8: 'August', 9: 'September', 10: 'October', 11: 'November', 12: 'December' };
          const mName = monthNames[auditBankMonth] || `Month ${auditBankMonth}`;
          return `🏦 Bank Reconciliation — ${mName}`;
        }
        return 'Bank Reconciliation';
      }
      if (auditSubView === 'sales') return 'Sales vs GSTR-1 Audit';
      if (auditSubView === 'purchase') {
        if (auditPartyView) return auditPartyView.partyName || 'Party Transactions';
        if (auditVerifyReportFilter) {
          const statusLabels = { verified: '✅ Verified', observation: '🔍 Observation', nongenuine: '❌ Non Genuine', pending: '⏳ Pending' };
          return `${statusLabels[auditVerifyReportFilter.filterStatus]} — Report`;
        }
        return 'Purchase Audit';
      }
      if (auditSubView === 'cash') return 'Cash Verification';
      if (auditSubView === 'tds') return 'TDS/TCS Compliance';
      if (auditSubView === 'stock') return 'Stock Audit';
      if (auditSubView === 'distexp') {
        if (auditPartyView) return auditPartyView.partyName || 'Party Transactions';
        if (auditVerifyReportFilter) {
          const statusLabels = { verified: '✅ Verified', observation: '🔍 Observation', nongenuine: '❌ Non Genuine', pending: '⏳ Pending' };
          return `${statusLabels[auditVerifyReportFilter.filterStatus]} — Report`;
        }
        return 'District Expenditure Audit';
      }
      return 'Audit Module';
    }

    return ledger || category || 'Financial Drilldown';
  };

  return (
    <div className="drilldown-overlay show" onClick={(e) => e.target.className.includes('drilldown-overlay') && onClose()}>
      <div className="drilldown-page">
        <div className="drilldown-header">
          <div>
            <h2>{getHeaderTitle()}</h2>
            <div className="dd-breadcrumb">{getBreadcrumbs()}</div>
          </div>
          <button className="dd-close" onClick={onClose} title="Close">
            ✕
          </button>
        </div>
        <div className="drilldown-body">{renderContent()}</div>
      </div>
    </div>
  );
}
