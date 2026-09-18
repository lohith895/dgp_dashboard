import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { fmtINR, formatDate, fmtQty, fmtRate, cleanUom, cleanText } from '../utils/formatters';
import { compareValues, safeSort } from '../utils/sortUtils';
import { filterBalanceData, filterBalanceOB, isUnitMatch, isAssetMatch } from '../utils/balanceUtils';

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
  cashSubHeads = []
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
  const [auditUploadedData, setAuditUploadedData] = useState(null);
  const [auditBankSelect, setAuditBankSelect] = useState('');
  const [auditFilter, setAuditFilter] = useState('all');
  const [cashVerificationData, setCashVerificationData] = useState({}); // {date: {physicalCash, status, diff}}
  const [cashEditingDate, setCashEditingDate] = useState(null);
  const [cashInputVal, setCashInputVal] = useState('');
  const [purchaseVerifyData, setPurchaseVerifyData] = useState({}); // {partyName: {idx: {status, remark}}}
  const [distExpVerifyData, setDistExpVerifyData] = useState({});
  const [auditPartyView, setAuditPartyView] = useState(null); // {auditType, partyName}
  const [auditVerifyReportFilter, setAuditVerifyReportFilter] = useState(null); // {auditType, filterStatus}

  useEffect(() => {
    setCurrentView(drilldownConfig);
    setHistory([]);
    setAccountSearch('');
    setSortCol(null);
    setSortAsc(true);
    setAuditSubView(drilldownConfig?.type === 'audit' ? (drilldownConfig.auditType || null) : null);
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
  }, [show, history, onClose, auditSubView, auditPartyView, auditVerifyReportFilter]);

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
  const getBalTypeData = (type) => filterBalanceData(data, type, bankLedgers, cashSubHeads);
  const getBalTypeOB = (type) => filterBalanceOB(getEffectiveOB ? getEffectiveOB() : [], type, bankLedgers, cashSubHeads);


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
      const netWorth = capExp + curAssetsBase + csVal - curLiab;
      const workingCapital = curAssetsBase + csVal - curLiab;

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
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', stock: 'Stock in Hand' };
      const icons = { cash: '💵', bank: '🏦', stock: '📦' };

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

      relevantData.forEach((r) => {
        const uKey = (r.u || r.c || 'General').trim();
        if (!unitsMap[uKey]) unitsMap[uKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        unitsMap[uKey].dr += r.dr;
        unitsMap[uKey].cr += r.cr;
        unitsMap[uKey].accts.add(r.lg || r.sh || 'General Ledger');
      });

      typeOBs.forEach((ob) => {
        const uKey = (ob.u || ob.c || 'General').trim();
        if (!unitsMap[uKey]) unitsMap[uKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        unitsMap[uKey].obDr += ob.obDr || 0;
        unitsMap[uKey].obCr += ob.obCr || 0;
        unitsMap[uKey].accts.add(ob.lg || ob.sh || 'General Ledger');
      });

      let totalDr = 0, totalCr = 0, totalOB = 0;
      relevantData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      Object.values(unitsMap).forEach((u) => { totalOB += (u.obDr - u.obCr); });
      const netBal = totalOB + totalDr - totalCr;

      const unitRows = Object.entries(unitsMap).map(([uName, u]) => {
        const ob = u.obDr - u.obCr;
        return { name: uName, dr: u.dr, cr: u.cr, ob, bal: ob + u.dr - u.cr, acctCount: u.accts.size };
      });

      const filteredRows = applySort(
        unitRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase())),
        'bal',
        false,
        ['dr', 'cr', 'ob', 'bal', 'acctCount']
      );
      const title = titles[balType] || 'Balance Summary';

      return (
        <div>
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">{icons[balType]} {title}</div>
              <div className={`dd-sum-val ${netBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '24px' }}>
                {fmtINR(netBal)}
              </div>
            </div>
            {totalOB !== 0 && (
              <div className="dd-summary-card">
                <div className="dd-sum-label">Opening Balance</div>
                <div className="dd-sum-val" style={{ color: totalOB >= 0 ? '#6366f1' : '#dc2626' }}>{fmtINR(totalOB)}</div>
              </div>
            )}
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
                  <th onClick={() => handleSort('ob', false)} className={getSortClass('ob')} style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                  <th onClick={() => handleSort('dr', false)} className={getSortClass('dr')} style={{ textAlign: 'right' }}>Total Inflow (₹)</th>
                  <th onClick={() => handleSort('cr', false)} className={getSortClass('cr')} style={{ textAlign: 'right' }}>Total Outflow (₹)</th>
                  <th onClick={() => handleSort('bal', false)} className={getSortClass('bal')} style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
                  <th onClick={() => handleSort('acctCount', false)} className={getSortClass('acctCount')} style={{ textAlign: 'center' }}>Accounts</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, idx) => (
                  <tr key={idx} onClick={() => pushState({ type: 'balUnitAssets', balType, unit: r.name })}>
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

    // Level 2: Asset Breakdown within a Unit
    if (type === 'balUnitAssets') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', stock: 'Stock in Hand' };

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
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', stock: 'Stock in Hand' };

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
      const relevantData = getBalTypeData(balType).filter((r) => isUnitMatch(r.u || r.c, unit) && isAssetMatch(r, asset));

      const acctMap = {};
      relevantData.forEach((r) => {
        const lgKey = r.lg || r.sh || 'General Ledger';
        if (!acctMap[lgKey]) acctMap[lgKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, count: 0 };
        acctMap[lgKey].dr += r.dr;
        acctMap[lgKey].cr += r.cr;
        acctMap[lgKey].count++;
      });

      const typeOBs = getBalTypeOB(balType).filter((ob) => isUnitMatch(ob.u || ob.c, unit) && isAssetMatch(ob, asset));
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
          <button className="dd-back-btn" onClick={() => pushState({ type: 'balUnitAssets', balType, unit })}>
            ← Back to Assets
          </button>

          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Asset</div>
              <div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{asset}</div>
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

          {renderExportToolbar(`${titles[balType]} - ${unit} - ${asset} Accounts`, 'ddBalAcctsTable')}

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
                  <tr key={idx} onClick={() => pushState({ type: 'balAccountTxns', balType, unit, asset, ledgerName: r.name })}>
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
          (r) => (r.u || r.c || 'General').trim().toLowerCase() === (unit || '').trim().toLowerCase() &&
            (r.as || r.at || 'General').trim().toLowerCase() === (asset || '').trim().toLowerCase() &&
            (r.lg || '').trim().toLowerCase() === (ledgerName || '').trim().toLowerCase()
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
        const asMatch = isAssetMatch(ob, asset);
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
          <button className="dd-back-btn" onClick={() => pushState({ type: 'balAssetAccounts', balType, unit, asset })}>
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

        if (r.cat === 'Revenue Income') unitMap[u].revIncome += r.cr;
        else if (r.cat === 'Revenue Expenditure') unitMap[u].revExp += r.dr;
        else if (r.cat === 'District Expenditure') unitMap[u].distExp += r.dr;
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
                    <div className={`dd-sum-val ${totals.curAssets >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '12.5px' }}>
                      {fmtINR(totals.curAssets)}
                    </div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CLOSING STOCK</div>
                    <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '12.5px' }}>{fmtINR(totals.closingStockVal || 0)}</div>
                  </div>
                  <div className="dd-summary-card" style={{ padding: '10px 8px' }}>
                    <div className="dd-sum-label" style={{ fontSize: '9px', letterSpacing: '0.2px' }}>CURRENT LIABILITIES</div>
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
              Working Capital = Current Assets + Closing Stock – Current Liabilities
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
                      <th onClick={() => handleSort('curLiab', false)} className={getSortClass('curLiab')} style={{ textAlign: 'right' }}>Current Liabilities (₹)</th>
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
                      curAssets: k.curAssets,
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
                  <div className={`dd-sum-val ${assetTotals.curAssets >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '13.5px' }}>
                    {fmtINR(assetTotals.curAssets)}
                  </div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>CLOSING STOCK</div>
                  <div className="dd-sum-val dd-bal-positive" style={{ fontSize: '13.5px' }}>{fmtINR(assetTotals.closingStockVal || 0)}</div>
                </div>
                <div className="dd-summary-card" style={{ padding: '10px 6px' }}>
                  <div className="dd-sum-label" style={{ fontSize: '9.5px' }}>CURRENT LIABILITIES</div>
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
                Working Capital = Current Assets + Closing Stock – Current Liabilities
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
                      <th onClick={() => handleSort('curLiab', false)} className={getSortClass('curLiab')} style={{ textAlign: 'right' }}>Current Liabilities (₹)</th>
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
                      curAssets: k.curAssets,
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
          if (target.includes('district') || target.includes('dist exp')) {
            return c.includes('district') || c.includes('dist exp') || comb.includes('district expenditure') || comb.includes('dist expenditure');
          }
          if (target === 'revenue income' || target.includes('income')) {
            return c === 'revenue income' || c.includes('sales') || c.includes('income') || comb.includes('revenue income') || comb.includes('direct income') || comb.includes('indirect income');
          }
          if (target === 'revenue expenditure' || target.includes('revenue exp')) {
            if (c.includes('district') || comb.includes('district')) return false;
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
        const comb = `${c} ${mh} ${sh} ${lg}`;
        const target = catName.toLowerCase().trim();

        // 1. Direct match on item.cat
        if (c === target) return true;

        // 2. District Expenditure
        if (target === 'district expenditure' || target === 'dist expenditure' || target.includes('district') || target.includes('dist exp')) {
          return c === 'district expenditure' || c.includes('district') || c.includes('dist exp') ||
                 comb.includes('district expenditure') || comb.includes('dist expenditure') ||
                 comb.includes('district exp') || comb.includes('dist exp') || comb.includes('district expense');
        }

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
          if (c.includes('district') || comb.includes('district')) return false;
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
        if (r.cat === 'Revenue Income') {
          assetMap[a].revIncome += r.cr;
          unitRevInc += r.cr;
        } else if (r.cat === 'Revenue Expenditure') {
          assetMap[a].revExp += r.dr;
          unitRevExp += r.dr;
        } else if (r.cat === 'District Expenditure') {
          assetMap[a].distExp += r.dr;
          unitDistExp += r.dr;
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
        if (r.cat === 'Revenue Income') revInc += r.cr;
        else if (r.cat === 'Revenue Expenditure') revExp += r.dr;
        else if (r.cat === 'District Expenditure') distExp += r.dr;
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

      return (
        <div>
          {renderExportToolbar('Working Capital Breakdown', 'ddWCOverview')}

          <div className="dd-summary-scroll">
            <div className="dd-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(180px, 1fr))', minWidth: '760px', gap: '10px' }}>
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
                <div className="dd-sum-label">WORKING CAPITAL</div>
                <div className={`dd-sum-val ${kpis.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '15px', color: '#f59e0b' }}>
                  {fmtINR(kpis.workingCapital)}
                </div>
              </div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Working Capital = Current Assets + Closing Stock – Current Liabilities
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
        const comb = `${c} ${mh} ${sh} ${lg}`;
        const target = (category || '').toLowerCase().trim();

        if (c === target) return true;

        if (target === 'district expenditure' || target === 'dist expenditure' || target.includes('district') || target.includes('dist exp')) {
          return c === 'district expenditure' || c.includes('district') || c.includes('dist exp') ||
                 comb.includes('district expenditure') || comb.includes('dist expenditure') ||
                 comb.includes('district exp') || comb.includes('dist exp') || comb.includes('district expense');
        }

        if (target === 'revenue income' || target === 'sales' || target.includes('income')) {
          if (c === 'district expenditure' || c === 'revenue expenditure') return false;
          return c === 'revenue income' || c.includes('revenue receipt') || c.includes('sales') || c.includes('income') ||
                 comb.includes('revenue income') || comb.includes('revenue receipt') || comb.includes('direct income') ||
                 comb.includes('indirect income') || comb.includes('sales account') || comb.includes('sales income');
        }

        if (target === 'revenue expenditure' || target.includes('revenue exp')) {
          if (c === 'district expenditure' || c === 'capital expenditure' || c === 'capital funds' || c === 'current assets' || c === 'current liabilities') return false;
          if (c.includes('district') || comb.includes('district')) return false;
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

      // 5B. Bank Reconciliation Suite (Smart 4-Pass Matching Engine)
      if (auditSubView === 'bank') {
        const bankLedgers = ["Axis Bank", "Axis Bank(Rental Account)-5460", "SBI A/C 1230"];
        const bankTxns = data.filter((r) => {
          const isExp = r.cat === 'Revenue Expenditure' || r.cat === 'District Expenditure' || (r.lg || '').toLowerCase().includes('charge') || (r.lg || '').toLowerCase().includes('fee') || (r.lg || '').toLowerCase().includes('expense');
          if (isExp) return false;
          return bankLedgers.includes(r.lg) || (r.sh && r.sh.toLowerCase().includes('bank')) || (r.mh && r.mh.toLowerCase() === 'bank accounts');
        });
        const bankAccts = [...new Set(bankTxns.map((r) => r.lg))].filter(Boolean).sort();

        const activeAcct = auditBankSelect || (bankAccts.length > 0 ? bankAccts[0] : '');
        const bookTxns = data.filter((r) => r.lg === activeAcct).sort((a, b) => a.d.localeCompare(b.d));

        let bookOB = 0;
        const effOB = getEffectiveOB ? getEffectiveOB() : [];
        effOB.forEach((ob) => { if (ob.lg === activeAcct) bookOB += (ob.obDr || 0) - (ob.obCr || 0); });

        const bookTotalDr = bookTxns.reduce((s, r) => s + r.dr, 0);
        const bookTotalCr = bookTxns.reduce((s, r) => s + r.cr, 0);
        const bookBalance = bookOB + bookTotalDr - bookTotalCr;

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

          const bookMatched = bookTxns.map((r, i) => {
            const bookDesc = [r.vn || '', r.di || '', r.lg || '', r.sh || ''].join(' ');
            return {
              ...r, idx: i, matched: false,
              utr: extractUTR(bookDesc),
              upi: extractUPI(bookDesc),
              bookDesc: bookDesc
            };
          });

          // PASS 0: UTR exact match
          bookMatched.forEach((bk) => {
            if (bk.matched || !bk.utr) return;
            for (let s of stmtEntries) {
              if (s.matched || !s.utr) continue;
              if (bk.utr === s.utr) {
                bk.matched = true; s.matched = true;
                matched.push({ book: bk, stmt: s, method: 'UTR' });
                break;
              }
            }
          });

          // PASS 1: UPI ID match + Amount match
          bookMatched.forEach((bk) => {
            if (bk.matched || !bk.upi) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            for (let s of stmtEntries) {
              if (s.matched || !s.upi) continue;
              if (bk.upi.toLowerCase() === s.upi.toLowerCase()) {
                if (Math.abs(amt - s.dr) < 0.01 || Math.abs(amt - s.cr) < 0.01) {
                  bk.matched = true; s.matched = true;
                  matched.push({ book: bk, stmt: s, method: 'UPI' });
                  break;
                }
              }
            }
          });

          // PASS 2: Amount + Exact Date
          bookMatched.forEach((bk) => {
            if (bk.matched) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            for (let s of stmtEntries) {
              if (s.matched) continue;
              if ((Math.abs(amt - s.dr) < 0.01 || Math.abs(amt - s.cr) < 0.01) && bk.d === s.d) {
                bk.matched = true; s.matched = true;
                matched.push({ book: bk, stmt: s, method: 'Amt+Date' });
                break;
              }
            }
          });

          // PASS 3: Amount match within ±3 days
          bookMatched.forEach((bk) => {
            if (bk.matched) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            for (let s of stmtEntries) {
              if (s.matched) continue;
              const dayDiff = Math.abs(new Date(bk.d) - new Date(s.d)) / 86400000;
              if (dayDiff <= 3 && (Math.abs(amt - s.dr) < 0.01 || Math.abs(amt - s.cr) < 0.01)) {
                bk.matched = true; s.matched = true;
                matched.push({ book: bk, stmt: s, method: 'Amt+~Date' });
                break;
              }
            }
          });

          // PASS 4: Description similarity score + Amount match (±5 days)
          bookMatched.forEach((bk) => {
            if (bk.matched) return;
            const amt = bk.dr > 0 ? bk.dr : bk.cr;
            const bkWords = bk.bookDesc.toLowerCase().split(/\s+/).filter(w => w.length > 3);
            if (bkWords.length === 0) return;
            let bestMatch = null, bestScore = 0;
            for (let s of stmtEntries) {
              if (s.matched) continue;
              const dayDiff = Math.abs(new Date(bk.d) - new Date(s.d)) / 86400000;
              if (dayDiff > 5) continue;
              if (!Math.abs(amt - s.dr) < 0.01 && !Math.abs(amt - s.cr) < 0.01) continue;
              const sWords = s.desc.toLowerCase().split(/\s+/);
              let score = 0;
              bkWords.forEach(w => { if (sWords.some(sw => sw.includes(w) || w.includes(sw))) score++; });
              if (score > bestScore) { bestScore = score; bestMatch = s; }
            }
            if (bestMatch && bestScore >= 1) {
              bk.matched = true; bestMatch.matched = true;
              matched.push({ book: bk, stmt: bestMatch, method: 'Desc+Amt' });
            }
          });

          bookMatched.filter(b => !b.matched).forEach(b => unmatchedBook.push(b));
          stmtEntries.filter(s => !s.matched).forEach(s => unmatchedStmt.push(s));
          matched.forEach(m => { methodCounts[m.method] = (methodCounts[m.method] || 0) + 1; });
        }

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit
            </button>

            {renderExportToolbar('Bank Reconciliation', 'auditBankRecTable')}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', margin: '15px 0' }}>
              <div style={{ border: '2px dashed #7c3aed', borderRadius: '12px', padding: '24px', textAlign: 'center', background: '#f5f3ff' }}>
                <div style={{ fontSize: '28px', marginBottom: '8px' }}>📄</div>
                <div style={{ fontWeight: 600, color: '#7c3aed', marginBottom: '4px' }}>Upload Bank Statement</div>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>Drop Excel/CSV file here or click to browse</div>
                <label style={{ background: '#7c3aed', color: '#fff', padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>
                  Browse File
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    style={{ display: 'none' }}
                    onChange={(e) => handleFileUpload(e, (json, name, headers) => setAuditUploadedData({ rows: json, fileName: name, headers }))}
                  />
                </label>
                {auditUploadedData && (
                  <div style={{ marginTop: '10px', fontSize: '12px', color: '#059669', fontWeight: 600 }}>
                    ✓ Loaded {auditUploadedData.rows.length} entries from {auditUploadedData.fileName}
                  </div>
                )}
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', fontSize: '12px' }}>
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '8px', fontSize: '13px' }}>📝 Smart Matching — How it works</div>
                <div style={{ color: '#475569', lineHeight: 1.6 }}>
                  <div><strong style={{ color: '#166534' }}>PASS 1: UTR / Ref No</strong> — exact reference match</div>
                  <div><strong style={{ color: '#1e40af' }}>PASS 2: UPI ID</strong> + amount match</div>
                  <div><strong style={{ color: '#92400e' }}>PASS 3: Amount + Date</strong> (exact & ±3 days)</div>
                  <div><strong style={{ color: '#6b21a8' }}>PASS 4: Description</strong> similarity + amount</div>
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
                style={{ padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', minWidth: '260px' }}
              >
                <option value="">-- Select Account --</option>
                {bankAccts.map((a, i) => (
                  <option key={i} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <div className="dd-summary">
              <div className="dd-summary-card"><div className="dd-sum-label">Opening Balance</div><div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(bookOB)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Total Debit</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(bookTotalDr)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Total Credit</div><div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(bookTotalCr)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Book Balance</div><div className={`dd-sum-val ${bookBalance >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(bookBalance)}</div></div>
            </div>

            {auditUploadedData ? (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', margin: '15px 0' }}>
                  <div className="audit-summary-card" style={{ border: '2px solid #059669' }}><div className="label">✅ Matched</div><div className="value" style={{ color: '#059669' }}>{matched.length}</div></div>
                  <div className="audit-summary-card" style={{ border: '2px solid #dc2626' }}><div className="label">❌ Not in Statement</div><div className="value" style={{ color: '#dc2626' }}>{unmatchedBook.length}</div></div>
                  <div className="audit-summary-card" style={{ border: '2px solid #d97706' }}><div className="label">⚠️ Not in Books</div><div className="value" style={{ color: '#d97706' }}>{unmatchedStmt.length}</div></div>
                  <div className="audit-summary-card" style={{ border: '2px solid #3b82f6' }}><div className="label">📊 Total Entries</div><div className="value" style={{ color: '#3b82f6' }}>{bookTxns.length + auditUploadedData.rows.length}</div></div>
                </div>

                <div style={{ display: 'flex', gap: '8px', margin: '10px 0' }}>
                  <button className={`audit-filter-btn ${auditFilter === 'all' ? 'active' : ''}`} onClick={() => setAuditFilter('all')}>All ({matched.length + unmatchedBook.length + unmatchedStmt.length})</button>
                  <button className={`audit-filter-btn ${auditFilter === 'matched' ? 'active' : ''}`} onClick={() => setAuditFilter('matched')}>Matched ({matched.length})</button>
                  <button className={`audit-filter-btn ${auditFilter === 'unmatched-book' ? 'active' : ''}`} onClick={() => setAuditFilter('unmatched-book')}>Not in Statement ({unmatchedBook.length})</button>
                  <button className={`audit-filter-btn ${auditFilter === 'unmatched-stmt' ? 'active' : ''}`} onClick={() => setAuditFilter('unmatched-stmt')}>Not in Books ({unmatchedStmt.length})</button>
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
                      <th style={{ textAlign: 'center' }}>Match</th>
                      <th style={{ textAlign: 'center' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(auditFilter === 'all' || auditFilter === 'matched') && matched.map((m, i) => {
                      const bookAmt = m.book.dr > 0 ? m.book.dr : m.book.cr;
                      const stmtAmt = m.stmt.dr > 0 ? m.stmt.dr : m.stmt.cr;
                      return (
                        <tr key={`m_${i}`}>
                          <td>{formatDate(m.book.d)}</td>
                          <td className="acct-name">{m.book.lg}</td>
                          <td style={{ fontSize: '11px' }}>{m.stmt.desc}</td>
                          <td style={{ fontSize: '11px', color: '#6366f1' }}>{m.book.utr || m.stmt.utr || '-'}</td>
                          <td style={{ fontSize: '11px', color: '#0891b2' }}>{m.book.upi || m.stmt.upi || '-'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(bookAmt)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(stmtAmt)}</td>
                          <td style={{ textAlign: 'center', fontSize: '11px', color: '#64748b' }}>{m.method}</td>
                          <td style={{ textAlign: 'center' }}><span className="audit-tag audit-status-matched">✓ Matched</span></td>
                        </tr>
                      );
                    })}

                    {(auditFilter === 'all' || auditFilter === 'unmatched-book') && unmatchedBook.map((b, i) => {
                      const amt = b.dr > 0 ? b.dr : b.cr;
                      return (
                        <tr key={`ub_${i}`} style={{ background: '#fef2f2' }}>
                          <td>{formatDate(b.d)}</td>
                          <td className="acct-name">{b.lg}</td>
                          <td style={{ color: '#94a3b8' }}>—</td>
                          <td style={{ fontSize: '11px', color: '#6366f1' }}>{b.utr || '-'}</td>
                          <td style={{ fontSize: '11px', color: '#0891b2' }}>{b.upi || '-'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(amt)}</td>
                          <td style={{ textAlign: 'right', color: '#94a3b8' }}>—</td>
                          <td style={{ textAlign: 'center', color: '#94a3b8' }}>—</td>
                          <td style={{ textAlign: 'center' }}><span className="audit-tag audit-status-unmatched">Not in Stmt</span></td>
                        </tr>
                      );
                    })}

                    {(auditFilter === 'all' || auditFilter === 'unmatched-stmt') && unmatchedStmt.map((s, i) => {
                      const amt = s.dr > 0 ? s.dr : s.cr;
                      return (
                        <tr key={`us_${i}`} style={{ background: '#fffbeb' }}>
                          <td>{formatDate(s.d)}</td>
                          <td style={{ color: '#94a3b8' }}>—</td>
                          <td style={{ fontSize: '11px' }}>{s.desc}</td>
                          <td style={{ fontSize: '11px', color: '#6366f1' }}>{s.utr || '-'}</td>
                          <td style={{ fontSize: '11px', color: '#0891b2' }}>{s.upi || '-'}</td>
                          <td style={{ textAlign: 'right', color: '#94a3b8' }}>—</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(amt)}</td>
                          <td style={{ textAlign: 'center', color: '#94a3b8' }}>—</td>
                          <td style={{ textAlign: 'center' }}><span className="audit-tag" style={{ background: '#fef3c7', color: '#92400e' }}>Not in Books</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', margin: '10px 0' }}>📋 Book transactions summary for <strong>{activeAcct}</strong>. Upload bank statement above to reconcile.</div>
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
                    </tr>
                  </thead>
                  <tbody>
                    {bookTxns.map((r, i) => (
                      <tr key={i}>
                        <td>{formatDate(r.d)}</td>
                        <td className="acct-name">{r.di || r.lg}</td>
                        <td style={{ fontSize: '11px', color: '#6366f1' }}>{r.vn || '-'}</td>
                        <td>{r.vt}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626' }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                        <td style={{ textAlign: 'right', color: '#059669' }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(bookOB + bookTxns.slice(0, i + 1).reduce((s, x) => s + x.dr - x.cr, 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
          ? data.filter((r) => r.cat === 'District Expenditure')
          : data.filter((r) => r.cat === 'Revenue Expenditure' || r.cat === 'District Expenditure');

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
              <div className="audit-summary-card" style={{ borderLeft: '3px solid #059669' }}>
                <div className="label">✅ Verified</div>
                <div className="value" style={{ color: '#059669', fontSize: '20px' }}>{verifiedCount} <span style={{ fontSize: '12px', color: '#64748b' }}>/ {totalDays} days</span></div>
              </div>
              <div className="audit-summary-card" style={{ borderLeft: '3px solid #dc2626' }}>
                <div className="label">⚠️ Discrepancy</div>
                <div className="value" style={{ color: '#dc2626', fontSize: '20px' }}>{discrepancyCount} <span style={{ fontSize: '12px', color: '#64748b' }}>/ {totalDays} days</span></div>
              </div>
              <div className="audit-summary-card" style={{ borderLeft: '3px solid #94a3b8' }}>
                <div className="label">⏳ Pending</div>
                <div className="value" style={{ color: '#64748b', fontSize: '20px' }}>{pendingCount} <span style={{ fontSize: '12px', color: '#64748b' }}>/ {totalDays} days</span></div>
              </div>
            </div>

            <div style={{ fontSize: '13px', color: '#64748b', margin: '0 0 10px 0' }}>
              💰 Click <strong>Verify</strong> to enter the physical cash count for each day. The system will compare it with book balance automatically.
            </div>

            <div style={{ display: 'flex', gap: '8px', margin: '0 0 12px 0' }}>
              <button className={`audit-filter-btn ${auditFilter === 'all' ? 'active' : ''}`} onClick={() => setAuditFilter('all')}>All ({totalDays})</button>
              <button className={`audit-filter-btn ${auditFilter === 'pending' ? 'active' : ''}`} onClick={() => setAuditFilter('pending')}>Pending ({pendingCount})</button>
              <button className={`audit-filter-btn ${auditFilter === 'verified' ? 'active' : ''}`} onClick={() => setAuditFilter('verified')}>Verified ({verifiedCount})</button>
              <button className={`audit-filter-btn ${auditFilter === 'discrepancy' ? 'active' : ''}`} onClick={() => setAuditFilter('discrepancy')}>Discrepancy ({discrepancyCount})</button>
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

                  return (
                    <tr key={idx}>
                      <td>{formatDate(d)}</td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.dr)}</td>
                      <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.cr)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: item.closeBal >= 0 ? '#059669' : '#dc2626' }}>
                        {fmtINR(item.closeBal)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {isEditing ? (
                          <input
                            type="number"
                            value={cashInputVal}
                            placeholder="Enter count"
                            onChange={(e) => setCashInputVal(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && saveCashVerify(d, item.closeBal)}
                            style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid #3b82f6', width: '110px', textAlign: 'right' }}
                            autoFocus
                          />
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
                        {isEditing ? (
                          <button onClick={() => saveCashVerify(d, item.closeBal)} style={{ padding: '3px 8px', background: '#059669', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}>
                            Save
                          </button>
                        ) : ver ? (
                          <span
                            onClick={() => { setCashEditingDate(d); setCashInputVal(String(ver.physicalCash)); }}
                            className={`audit-tag ${ver.status === 'verified' ? 'audit-status-matched' : 'audit-status-unmatched'}`}
                            style={{ cursor: 'pointer' }}
                          >
                            {ver.status === 'verified' ? '✓ Verified' : `✗ ${fmtINR(Math.abs(ver.diff))} diff`}
                          </span>
                        ) : (
                          <button
                            onClick={() => { setCashEditingDate(d); setCashInputVal(''); }}
                            style={{ padding: '3px 8px', background: '#e2e8f0', color: '#334155', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}
                          >
                            🔍 Verify
                          </button>
                        )}
                      </td>
                    </tr>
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

      // 5G. Stock Audit Suite
      if (auditSubView === 'stock') {
        const stockTxns = data.filter((r) => {
          const mh = (r.mh || '').toLowerCase(), sh = (r.sh || '').toLowerCase();
          return mh.includes('stock') || sh.includes('stock') || sh.includes('inventory') || mh.includes('inventory');
        });

        let stockOB = 0;
        const effOB = getEffectiveOB ? getEffectiveOB() : [];
        effOB.filter((ob) => {
          const mh = (ob.mh || '').toLowerCase(), sh = (ob.sh || '').toLowerCase();
          return mh.includes('stock') || sh.includes('stock') || sh.includes('inventory') || mh.includes('inventory');
        }).forEach((ob) => { stockOB += (ob.obDr || 0) - (ob.obCr || 0); });

        const totalDr = stockTxns.reduce((s, r) => s + r.dr, 0);
        const totalCr = stockTxns.reduce((s, r) => s + r.cr, 0);
        const bookStock = stockOB + totalDr - totalCr;

        const stockItems = {};
        stockTxns.forEach((r) => {
          const key = r.lg || 'General Stock';
          if (!stockItems[key]) stockItems[key] = { dr: 0, cr: 0 };
          stockItems[key].dr += r.dr; stockItems[key].cr += r.cr;
        });

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit
            </button>

            {renderExportToolbar('Stock Audit', 'auditStockTable')}

            <div className="dd-summary">
              <div className="dd-summary-card"><div className="dd-sum-label">Opening Stock</div><div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(stockOB)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Stock In</div><div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(totalDr)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Stock Out</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(totalCr)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Book Stock Value</div><div className={`dd-sum-val ${bookStock >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(bookStock)}</div></div>
            </div>

            <div style={{ fontSize: '13px', color: '#64748b', margin: '10px 0' }}>📦 Book stock values by item. Conduct physical count and compare.</div>

            {stockTxns.length > 0 ? (
              <table className="dd-account-table" id="auditStockTable">
                <thead>
                  <tr>
                    <th>Stock Item</th>
                    <th style={{ textAlign: 'right' }}>Stock In (₹)</th>
                    <th style={{ textAlign: 'right' }}>Stock Out (₹)</th>
                    <th style={{ textAlign: 'right' }}>Book Value (₹)</th>
                    <th style={{ textAlign: 'center' }}>Physical Count</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(stockItems).sort((a, b) => (b[1].dr - b[1].cr) - (a[1].dr - a[1].cr)).map(([name, v], i) => {
                    const bal = v.dr - v.cr;
                    return (
                      <tr key={i}>
                        <td className="acct-name">{name}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(v.dr)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(v.cr)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>{fmtINR(bal)}</td>
                        <td style={{ textAlign: 'center' }}><span className="audit-tag" style={{ background: '#f1f5f9', color: '#64748b' }}>Pending</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div style={{ padding: '30px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '8px', margin: '15px 0' }}>
                <div style={{ fontSize: '24px', marginBottom: '8px' }}>📭</div>
                <div>No stock transactions found in current data.</div>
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
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', stock: 'Stock in Hand' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>{titles[activeBal] || 'Balances'}</strong></>;
    }
    if (type === 'balUnitAssets') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', stock: 'Stock in Hand' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType]}</span> → <strong>{unit}</strong></>;
    }
    if (type === 'balAssetAccounts') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', stock: 'Stock in Hand' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType]}</span> → <span onClick={() => pushState({ type: 'balUnitAssets', balType, unit })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{unit}</span> → <strong>{asset}</strong></>;
    }
    if (type === 'balAccountTxns') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', stock: 'Stock in Hand' };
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
            <span onClick={() => { setAuditSubView(null); setAuditPartyView(null); setAuditVerifyReportFilter(null); }} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Audit</span> →{' '}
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
            <span onClick={() => { setAuditSubView(null); setAuditPartyView(null); setAuditVerifyReportFilter(null); }} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Audit</span> →{' '}
            <span onClick={() => setAuditVerifyReportFilter(null)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{parentLabel}</span> →{' '}
            <strong>{statusLabels[auditVerifyReportFilter.filterStatus]}</strong>
          </>
        );
      }
      return (
        <>
          <span onClick={() => { setAuditSubView(null); setAuditPartyView(null); setAuditVerifyReportFilter(null); }} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Audit</span> →{' '}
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
      if (unit) return `${unit} — ${(activeBal || '').toUpperCase()} Assets`;
      if (activeBal === 'cash') return '💵 Cash in Hand Accounts';
      if (activeBal === 'bank') return '🏦 Bank Accounts & Balances';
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
      if (auditSubView === 'bank') return 'Bank Reconciliation';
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
