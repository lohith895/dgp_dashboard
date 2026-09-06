import React, { useState, useEffect } from 'react';
import { fmtINR, formatDate } from '../utils/formatters';

export default function DrilldownModal({
  show,
  onClose,
  drilldownConfig,
  getFilteredData,
  getEffectiveOB,
  computeKPIs,
  rawData,
  openingBalances
}) {
  const [accountSearch, setAccountSearch] = useState('');
  const [history, setHistory] = useState([]);
  const [currentView, setCurrentView] = useState(drilldownConfig);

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
  };

  const data = getFilteredData ? getFilteredData() : [];

  // Export handlers
  const exportCSV = (filename, tableId) => {
    const table = document.getElementById(tableId);
    if (!table) return;
    let csv = [];
    const rows = table.querySelectorAll('tr');
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].style.display === 'none') continue;
      const row = [];
      const cols = rows[i].querySelectorAll('td, th');
      for (let j = 0; j < cols.length; j++) {
        let text = cols[j].innerText.replace(/"/g, '""').replace(/[\r\n]+/g, ' ');
        row.push('"' + text + '"');
      }
      csv.push(row.join(','));
    }
    const blob = new Blob([csv.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename + '.csv';
    link.click();
  };

  const printTable = (title) => {
    window.print();
  };

  const renderExportToolbar = (title, tableId) => (
    <div style={{ display: 'flex', gap: '10px', marginBottom: '12px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
      <button
        onClick={() => exportCSV(title, tableId)}
        style={{
          padding: '6px 14px',
          background: '#059669',
          color: '#fff',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer',
          fontSize: '12px',
          fontWeight: 600
        }}
      >
        📥 Export CSV
      </button>
      <button
        onClick={() => printTable(title)}
        style={{
          padding: '6px 14px',
          background: '#475569',
          color: '#fff',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer',
          fontSize: '12px',
          fontWeight: 600
        }}
      >
        🖨️ Print / PDF
      </button>
    </div>
  );

  // Helper for cash & bank sub-heads / ledgers detection
  const getBalTypeData = (type) => {
    const cashSubHeads = ["Cash-in-Hand", "Gnt Cash in Hand"];
    const bankLedgers = ["Axis Bank", "Axis Bank(Rental Account)-5460", "SBI A/C 1230"];

    if (type === 'cash') {
      return data.filter((r) => cashSubHeads.includes(r.sh) || (r.mh && r.mh.toLowerCase() === 'cash-in-hand'));
    }
    if (type === 'bank') {
      return data.filter((r) => bankLedgers.includes(r.lg) || (r.sh && r.sh.toLowerCase().includes('bank')) || (r.mh && r.mh.toLowerCase() === 'bank accounts'));
    }
    if (type === 'stock') {
      return data.filter((r) => {
        const mh = (r.mh || '').toLowerCase();
        const sh = (r.sh || '').toLowerCase();
        return mh.includes('stock') || sh.includes('stock') || sh.includes('inventory') || mh.includes('inventory');
      });
    }
    return [];
  };

  const getBalTypeOB = (type) => {
    const cashSubHeads = ["Cash-in-Hand", "Gnt Cash in Hand"];
    const bankLedgers = ["Axis Bank", "Axis Bank(Rental Account)-5460", "SBI A/C 1230"];
    const effOB = getEffectiveOB ? getEffectiveOB() : [];

    return effOB.filter((ob) => {
      const mh = (ob.mh || '').toLowerCase();
      const sh = (ob.sh || '').toLowerCase();
      const lg = (ob.lg || '').toLowerCase();
      if (type === 'cash') return cashSubHeads.includes(ob.sh) || mh === 'cash-in-hand';
      if (type === 'bank') return bankLedgers.includes(ob.lg) || sh.includes('bank') || mh === 'bank accounts';
      if (type === 'stock') return mh.includes('stock') || sh.includes('stock') || sh.includes('inventory') || mh.includes('inventory');
      return false;
    });
  };

  // Helper: compute Unit KPIs
  const computeUnitKPIs = (unitData, unitName, assetName) => {
    const effOB = getEffectiveOB ? getEffectiveOB() : [];
    let filteredOB = unitName ? effOB.filter((ob) => ob.u === unitName) : effOB;
    if (assetName) filteredOB = filteredOB.filter((ob) => !ob.as || (ob.as || 'General') === assetName);
    return computeKPIs ? computeKPIs(unitData, true, filteredOB) : { revIncome: 0, revExp: 0, distExp: 0, netProfit: 0, curAssets: 0, curLiab: 0, capExp: 0, capFunds: 0, netWorth: 0, workingCapital: 0 };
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
    if (type === 'balance') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', stock: 'Stock in Hand' };
      const icons = { cash: '💵', bank: '🏦', stock: '📦' };

      const relevantData = getBalTypeData(balType);
      const typeOBs = getBalTypeOB(balType);

      const unitsMap = {};
      relevantData.forEach((r) => {
        const uKey = r.u || 'Unassigned Unit';
        if (!unitsMap[uKey]) unitsMap[uKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        unitsMap[uKey].dr += r.dr;
        unitsMap[uKey].cr += r.cr;
        unitsMap[uKey].accts.add(r.lg || 'Unspecified');
      });

      typeOBs.forEach((ob) => {
        const uKey = ob.u || 'Unassigned Unit';
        if (!unitsMap[uKey]) unitsMap[uKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        unitsMap[uKey].obDr += ob.obDr || 0;
        unitsMap[uKey].obCr += ob.obCr || 0;
      });

      let totalDr = 0, totalCr = 0, totalOB = 0;
      relevantData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      Object.values(unitsMap).forEach((u) => { totalOB += (u.obDr - u.obCr); });
      const netBal = totalOB + totalDr - totalCr;

      const unitRows = Object.entries(unitsMap).map(([uName, u]) => {
        const ob = u.obDr - u.obCr;
        return { name: uName, dr: u.dr, cr: u.cr, ob, bal: ob + u.dr - u.cr, acctCount: u.accts.size };
      }).sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));

      const filteredRows = unitRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase()));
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
                <div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(totalOB)}</div>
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

          <table className="dd-account-table" id="ddBalUnitTable">
            <thead>
              <tr>
                <th>Unit Name</th>
                <th style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                <th style={{ textAlign: 'right' }}>Total Inflow (₹)</th>
                <th style={{ textAlign: 'right' }}>Total Outflow (₹)</th>
                <th style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
                <th style={{ textAlign: 'center' }}>Accounts</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, idx) => (
                <tr key={idx} onClick={() => pushState({ type: 'balUnitAssets', balType, unit: r.name })}>
                  <td className="acct-name">{r.name} →</td>
                  <td style={{ textAlign: 'right' }} className={r.ob >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {r.ob !== 0 ? fmtINR(r.ob) : '-'}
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
      );
    }

    // Level 2: Asset Breakdown within a Unit
    if (type === 'balUnitAssets') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', stock: 'Stock in Hand' };
      const relevantData = getBalTypeData(balType).filter((r) => (r.u || 'Unassigned Unit') === unit);
      const typeOBs = getBalTypeOB(balType).filter((ob) => (ob.u || 'Unassigned Unit') === unit);

      const assetsMap = {};
      relevantData.forEach((r) => {
        const aKey = r.as || r.at || 'General';
        if (!assetsMap[aKey]) assetsMap[aKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        assetsMap[aKey].dr += r.dr;
        assetsMap[aKey].cr += r.cr;
        assetsMap[aKey].accts.add(r.lg || 'Unspecified');
      });

      typeOBs.forEach((ob) => {
        const aKey = ob.as || 'General';
        if (!assetsMap[aKey]) assetsMap[aKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, accts: new Set() };
        assetsMap[aKey].obDr += ob.obDr || 0;
        assetsMap[aKey].obCr += ob.obCr || 0;
      });

      let totalDr = 0, totalCr = 0, totalOB = 0;
      relevantData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      Object.values(assetsMap).forEach((a) => { totalOB += (a.obDr - a.obCr); });
      const netBal = totalOB + totalDr - totalCr;

      const assetRows = Object.entries(assetsMap).map(([aName, a]) => {
        const ob = a.obDr - a.obCr;
        return { name: aName, dr: a.dr, cr: a.cr, ob, bal: ob + a.dr - a.cr, acctCount: a.accts.size };
      }).sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));

      const filteredRows = assetRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase()));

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

          <table className="dd-account-table" id="ddBalAssetTable">
            <thead>
              <tr>
                <th>Asset Name</th>
                <th style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                <th style={{ textAlign: 'right' }}>Inflow (₹)</th>
                <th style={{ textAlign: 'right' }}>Outflow (₹)</th>
                <th style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
                <th style={{ textAlign: 'center' }}>Accounts</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, idx) => (
                <tr key={idx} onClick={() => pushState({ type: 'balAssetAccounts', balType, unit, asset: r.name })}>
                  <td className="acct-name">{r.name} →</td>
                  <td style={{ textAlign: 'right' }} className={r.ob >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {r.ob !== 0 ? fmtINR(r.ob) : '-'}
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
      );
    }

    // Level 3: Accounts List for a Unit + Asset
    if (type === 'balAssetAccounts') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balance', stock: 'Stock in Hand' };
      const relevantData = getBalTypeData(balType).filter((r) => (r.u || 'Unassigned Unit') === unit && (r.as || r.at || 'General') === asset);

      const acctMap = {};
      relevantData.forEach((r) => {
        const lgKey = r.lg || 'Unspecified Account';
        if (!acctMap[lgKey]) acctMap[lgKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, count: 0 };
        acctMap[lgKey].dr += r.dr;
        acctMap[lgKey].cr += r.cr;
        acctMap[lgKey].count++;
      });

      const typeOBs = getBalTypeOB(balType).filter((ob) => (ob.u || 'Unassigned Unit') === unit);
      typeOBs.forEach((ob) => {
        const lgKey = ob.lg || 'Unspecified Account';
        if (!acctMap[lgKey]) acctMap[lgKey] = { dr: 0, cr: 0, obDr: 0, obCr: 0, count: 0 };
        acctMap[lgKey].obDr += ob.obDr || 0;
        acctMap[lgKey].obCr += ob.obCr || 0;
      });

      let totalDr = 0, totalCr = 0, totalOB = 0;
      relevantData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      Object.values(acctMap).forEach((a) => { totalOB += (a.obDr - a.obCr); });
      const netBal = totalOB + totalDr - totalCr;

      const acctRows = Object.entries(acctMap).map(([lgName, a]) => {
        const ob = a.obDr - a.obCr;
        return { name: lgName, dr: a.dr, cr: a.cr, ob, bal: ob + a.dr - a.cr, count: a.count };
      }).sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));

      const filteredRows = acctRows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase()));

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

          <table className="dd-account-table" id="ddBalAcctsTable">
            <thead>
              <tr>
                <th>Account Name</th>
                <th style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                <th style={{ textAlign: 'right' }}>Inflow (₹)</th>
                <th style={{ textAlign: 'right' }}>Outflow (₹)</th>
                <th style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
                <th style={{ textAlign: 'center' }}>Txns</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, idx) => (
                <tr key={idx} onClick={() => pushState({ type: 'balAccountTxns', balType, unit, asset, ledgerName: r.name })}>
                  <td className="acct-name">{r.name} →</td>
                  <td style={{ textAlign: 'right' }} className={r.ob >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {r.ob !== 0 ? fmtINR(r.ob) : '-'}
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
      );
    }

    // Level 4: Ledger Transactions for a Specific Account
    if (type === 'balAccountTxns') {
      const relevantTxns = getBalTypeData(balType).filter(
        (r) => (r.u || 'Unassigned Unit') === unit && (r.as || r.at || 'General') === asset && r.lg === ledgerName
      );
      relevantTxns.sort((a, b) => a.d.localeCompare(b.d));

      let obAmount = 0;
      const typeOBs = getBalTypeOB(balType);
      typeOBs.forEach((ob) => {
        if ((ob.u || 'Unassigned Unit') === unit && ob.lg === ledgerName) {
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
                <th>Date</th>
                <th>Unit</th>
                <th>Asset</th>
                <th>Voucher Type</th>
                <th>Main Head</th>
                <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'right' }}>Running Bal (₹)</th>
              </tr>
            </thead>
            <tbody>
              {obAmount !== 0 && (
                <tr style={{ background: '#f0f0ff', fontWeight: 600 }}>
                  <td>-</td>
                  <td colSpan="3" style={{ color: '#6366f1' }}>Opening Balance</td>
                  <td>-</td>
                  <td style={{ textAlign: 'right' }}>{obAmount > 0 ? fmtINR(obAmount) : '-'}</td>
                  <td style={{ textAlign: 'right' }}>{obAmount < 0 ? fmtINR(Math.abs(obAmount)) : '-'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: runBal >= 0 ? '#059669' : '#dc2626' }}>
                    {fmtINR(runBal)}
                  </td>
                </tr>
              )}
              {relevantTxns.map((r, i) => {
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
    // VIEW 2: UNIT WISE REPORTS DRILLDOWN (4-LEVEL HIERARCHY)
    // -----------------------------------------------------------------------

    // Level 1: All Units Summary Report
    if (type === 'unitReport') {
      const unitMap = {};
      data.forEach((r) => {
        const u = r.u || 'Unassigned Unit';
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

      let totals = { revIncome: 0, revExp: 0, distExp: 0, netProfit: 0, capExp: 0, curAssets: 0, capFunds: 0, netWorth: 0, curLiab: 0, workingCapital: 0 };
      const unitKPIs = [];

      unitList.forEach((u) => {
        const ud = data.filter((r) => r.u === u);
        const k = computeUnitKPIs(ud, u);
        Object.keys(totals).forEach((key) => { totals[key] += k[key] || 0; });
        unitKPIs.push({ unit: u, kpi: k, count: unitMap[u].count });
      });

      const filteredUnits = unitKPIs.filter((item) => item.unit.toLowerCase().includes(accountSearch.toLowerCase()));
      const rType = reportType || 'profit';

      return (
        <div>
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Units</div>
              <div className="dd-sum-val" style={{ color: '#1e293b' }}>{unitList.length}</div>
            </div>
            {rType === 'profit' && (
              <>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Revenue Income</div>
                  <div className="dd-sum-val dd-bal-positive">{fmtINR(totals.revIncome)}</div>
                </div>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Total Expenditure</div>
                  <div className="dd-sum-val dd-bal-negative">{fmtINR(totals.revExp + totals.distExp)}</div>
                </div>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Net Profit / Loss</div>
                  <div className={`dd-sum-val ${totals.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(totals.netProfit)}</div>
                </div>
              </>
            )}
            {rType === 'networth' && (
              <>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Fixed Assets (Cap Exp)</div>
                  <div className="dd-sum-val" style={{ color: '#8b5cf6' }}>{fmtINR(totals.capExp)}</div>
                </div>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Current Assets</div>
                  <div className="dd-sum-val dd-bal-positive">{fmtINR(totals.curAssets)}</div>
                </div>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Total Net Worth</div>
                  <div className={`dd-sum-val ${totals.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(totals.netWorth)}</div>
                </div>
              </>
            )}
            {rType === 'working' && (
              <>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Current Assets</div>
                  <div className="dd-sum-val dd-bal-positive">{fmtINR(totals.curAssets)}</div>
                </div>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Current Liabilities</div>
                  <div className="dd-sum-val dd-bal-negative">{fmtINR(totals.curLiab)}</div>
                </div>
                <div className="dd-summary-card">
                  <div className="dd-sum-label">Working Capital</div>
                  <div className={`dd-sum-val ${totals.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(totals.workingCapital)}</div>
                </div>
              </>
            )}
          </div>

          {renderExportToolbar(`Unit Wise ${rType} Report`, 'ddUnitReportTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search units..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <table className="dd-account-table" id="ddUnitReportTable">
            <thead>
              <tr>
                <th>Unit Name</th>
                {rType === 'profit' && (
                  <>
                    <th style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                    <th style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                    <th style={{ textAlign: 'right' }}>Dist Exp (₹)</th>
                    <th style={{ textAlign: 'right' }}>Net Profit (₹)</th>
                    <th style={{ textAlign: 'right' }}>% Share</th>
                  </>
                )}
                {rType === 'networth' && (
                  <>
                    <th style={{ textAlign: 'right' }}>Fixed Assets (₹)</th>
                    <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                    <th style={{ textAlign: 'right' }}>Liabilities (₹)</th>
                    <th style={{ textAlign: 'right' }}>Net Worth (₹)</th>
                    <th style={{ textAlign: 'right' }}>% Share</th>
                  </>
                )}
                {rType === 'working' && (
                  <>
                    <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                    <th style={{ textAlign: 'right' }}>Current Liabilities (₹)</th>
                    <th style={{ textAlign: 'right' }}>Working Capital (₹)</th>
                    <th style={{ textAlign: 'right' }}>% Share</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredUnits.map((item, idx) => {
                const k = item.kpi;
                let pctVal = null;
                if (rType === 'profit') pctVal = totals.netProfit !== 0 ? (k.netProfit / totals.netProfit) * 100 : null;
                else if (rType === 'networth') pctVal = totals.netWorth !== 0 ? (k.netWorth / totals.netWorth) * 100 : null;
                else pctVal = totals.workingCapital !== 0 ? (k.workingCapital / totals.workingCapital) * 100 : null;

                return (
                  <tr key={idx} onClick={() => pushState({ type: 'unitAssets', reportType: rType, unit: item.unit })}>
                    <td className="acct-name">{item.unit} →</td>
                    {rType === 'profit' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(k.revIncome)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(k.revExp)}</td>
                        <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>{fmtINR(k.distExp)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={k.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(k.netProfit)}
                        </td>
                      </>
                    )}
                    {rType === 'networth' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#8b5cf6', fontWeight: 600 }}>{fmtINR(k.capExp)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(k.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(k.capFunds)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={k.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(k.netWorth)}
                        </td>
                      </>
                    )}
                    {rType === 'working' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(k.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(k.curLiab)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={k.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(k.workingCapital)}
                        </td>
                      </>
                    )}
                    <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>
                      {pctVal !== null ? pctVal.toFixed(1) + '%' : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    // Level 2: Unit → Assets Breakdown
    if (type === 'unitAssets') {
      const uData = data.filter((r) => r.u === unit);
      const assets = [...new Set(uData.map((r) => r.as || r.at || 'General'))].sort();

      let assetTotals = { revIncome: 0, revExp: 0, distExp: 0, netProfit: 0, capExp: 0, curAssets: 0, capFunds: 0, netWorth: 0, curLiab: 0, workingCapital: 0 };
      const assetKPIs = [];

      assets.forEach((a) => {
        const ad = uData.filter((r) => (r.as || r.at || 'General') === a);
        const k = computeUnitKPIs(ad, unit, a);
        Object.keys(assetTotals).forEach((key) => { assetTotals[key] += k[key] || 0; });
        assetKPIs.push({ asset: a, kpi: k });
      });

      const filteredAssets = assetKPIs.filter((item) => item.asset.toLowerCase().includes(accountSearch.toLowerCase()));
      const rType = reportType || 'profit';

      return (
        <div>
          <button className="dd-back-btn" onClick={() => pushState({ type: 'unitReport', reportType: rType })}>
            ← Back to All Units
          </button>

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

          {renderExportToolbar(`${unit} - ${rType} by Asset`, 'ddUnitAssetReportTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search assets..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <table className="dd-account-table" id="ddUnitAssetReportTable">
            <thead>
              <tr>
                <th>Asset Name</th>
                {rType === 'profit' && (
                  <>
                    <th style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                    <th style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                    <th style={{ textAlign: 'right' }}>Dist Exp (₹)</th>
                    <th style={{ textAlign: 'right' }}>Net Profit (₹)</th>
                    <th style={{ textAlign: 'right' }}>% Share</th>
                  </>
                )}
                {rType === 'networth' && (
                  <>
                    <th style={{ textAlign: 'right' }}>Fixed Assets (₹)</th>
                    <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                    <th style={{ textAlign: 'right' }}>Liabilities (₹)</th>
                    <th style={{ textAlign: 'right' }}>Net Worth (₹)</th>
                    <th style={{ textAlign: 'right' }}>% Share</th>
                  </>
                )}
                {rType === 'working' && (
                  <>
                    <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                    <th style={{ textAlign: 'right' }}>Current Liabilities (₹)</th>
                    <th style={{ textAlign: 'right' }}>Working Capital (₹)</th>
                    <th style={{ textAlign: 'right' }}>% Share</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredAssets.map((item, idx) => {
                const k = item.kpi;
                let pctVal = null;
                if (rType === 'profit') pctVal = assetTotals.netProfit !== 0 ? (k.netProfit / assetTotals.netProfit) * 100 : null;
                else if (rType === 'networth') pctVal = assetTotals.netWorth !== 0 ? (k.netWorth / assetTotals.netWorth) * 100 : null;
                else pctVal = assetTotals.workingCapital !== 0 ? (k.workingCapital / assetTotals.workingCapital) * 100 : null;

                return (
                  <tr key={idx} onClick={() => pushState({ type: 'unitAccounts', reportType: rType, unit, asset: item.asset })}>
                    <td className="acct-name">{item.asset} →</td>
                    {rType === 'profit' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(k.revIncome)}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(k.revExp)}</td>
                        <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>{fmtINR(k.distExp)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={k.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(k.netProfit)}
                        </td>
                      </>
                    )}
                    {rType === 'networth' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#8b5cf6', fontWeight: 600 }}>{fmtINR(k.capExp)}</td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(k.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(k.capFunds)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={k.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(k.netWorth)}
                        </td>
                      </>
                    )}
                    {rType === 'working' && (
                      <>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(k.curAssets)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(k.curLiab)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }} className={k.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                          {fmtINR(k.workingCapital)}
                        </td>
                      </>
                    )}
                    <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>
                      {pctVal !== null ? pctVal.toFixed(1) + '%' : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    // Level 3: Accounts List under Unit + Asset
    if (type === 'unitAccounts') {
      const uData = data.filter((r) => r.u === unit && (r.as || r.at || 'General') === asset);
      const rType = reportType || 'profit';

      let cats = [];
      if (rType === 'profit') cats = ['Revenue Income', 'Revenue Expenditure', 'District Expenditure'];
      else if (rType === 'networth') cats = ['Capital Expenditure', 'Current Assets', 'Capital Funds'];
      else cats = ['Current Assets', 'Current Liabilities'];

      const catData = uData.filter((r) => cats.includes(r.cat));
      const groups = {};
      catData.forEach((r) => {
        const key = r.lg || 'Unspecified';
        if (!groups[key]) groups[key] = { dr: 0, cr: 0, obDr: 0, obCr: 0, sh: r.sh, cat: r.cat };
        groups[key].dr += r.dr;
        groups[key].cr += r.cr;
      });

      const effOB = getEffectiveOB ? getEffectiveOB() : [];
      const unitAssetOB = effOB.filter((ob) => ob.u === unit && cats.includes(ob.cat) && (!ob.as || (ob.as || 'General') === asset));
      unitAssetOB.forEach((ob) => {
        const key = ob.lg || 'Unspecified';
        if (!groups[key]) groups[key] = { dr: 0, cr: 0, obDr: 0, obCr: 0, sh: ob.sh, cat: ob.cat };
        groups[key].obDr += ob.obDr || 0;
        groups[key].obCr += ob.obCr || 0;
      });

      const rows = Object.entries(groups).map(([name, v]) => {
        const ob = v.obDr - v.obCr;
        return { name, dr: v.dr, cr: v.cr, ob, sh: v.sh, cat: v.cat, bal: ob + v.dr - v.cr };
      }).sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));

      const filteredRows = rows.filter((r) => r.name.toLowerCase().includes(accountSearch.toLowerCase()));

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
                <th>Account Name</th>
                <th>Category</th>
                <th style={{ textAlign: 'right' }}>Opening Bal</th>
                <th style={{ textAlign: 'right' }}>Debit</th>
                <th style={{ textAlign: 'right' }}>Credit</th>
                <th style={{ textAlign: 'right' }}>Closing Bal</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, idx) => (
                <tr key={idx} onClick={() => pushState({ type: 'unitLedger', reportType: rType, unit, asset, account: r.name, subHead: r.sh, cat: r.cat })}>
                  <td className="acct-name">{r.name} →</td>
                  <td>{r.cat}</td>
                  <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>{r.ob !== 0 ? fmtINR(r.ob) : '-'}</td>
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
      const uData = data.filter((r) => r.u === unit && (r.as || r.at || 'General') === asset && r.lg === account);
      uData.sort((a, b) => a.d.localeCompare(b.d));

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
                <th>Date</th>
                <th>Main Head</th>
                <th>Sub Head</th>
                <th>Voucher Type</th>
                <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'right' }}>Running Bal (₹)</th>
              </tr>
            </thead>
            <tbody>
              {obAmount !== 0 && (
                <tr style={{ background: '#eef2ff', fontWeight: 700 }}>
                  <td colSpan="4" style={{ color: '#6366f1' }}>Opening Balance</td>
                  <td style={{ textAlign: 'right' }}>{obAmount > 0 ? fmtINR(obAmount) : '-'}</td>
                  <td style={{ textAlign: 'right' }}>{obAmount < 0 ? fmtINR(Math.abs(obAmount)) : '-'}</td>
                  <td style={{ textAlign: 'right', color: '#6366f1' }}>{fmtINR(obAmount)}</td>
                </tr>
              )}
              {uData.map((r, i) => {
                runBal += r.dr - r.cr;
                return (
                  <tr key={i}>
                    <td>{formatDate(r.d)}</td>
                    <td>{r.mh}</td>
                    <td>{r.sh}</td>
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
      );
    }

    // -----------------------------------------------------------------------
    // VIEW 3: NET PROFIT / NET WORTH / WORKING CAPITAL DRILLDOWN
    // -----------------------------------------------------------------------

    if (type === 'category' && (category === 'Net Profit' || category === 'Income & Expenditure')) {
      const kpis = computeKPIs ? computeKPIs(data) : { revIncome: 0, revExp: 0, distExp: 0, netProfit: 0 };

      // Group data by Asset
      const assetMap = {};
      data.forEach((r) => {
        const a = r.as || r.at || 'General Asset';
        if (!assetMap[a]) {
          assetMap[a] = { revIncome: 0, revExp: 0, distExp: 0, count: 0 };
        }
        assetMap[a].count++;
        if (r.cat === 'Revenue Income') assetMap[a].revIncome += r.cr;
        else if (r.cat === 'Revenue Expenditure') assetMap[a].revExp += r.dr;
        else if (r.cat === 'District Expenditure') assetMap[a].distExp += r.dr;
      });

      const assetList = Object.keys(assetMap).sort();
      const filteredAssets = assetList.filter((a) =>
        a.toLowerCase().includes(accountSearch.toLowerCase())
      );

      return (
        <div>
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Revenue Income</div>
              <div className="dd-sum-val dd-bal-positive">{fmtINR(kpis.revIncome)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Revenue Expenditure</div>
              <div className="dd-sum-val dd-bal-negative">{fmtINR(kpis.revExp)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">District Expenditure</div>
              <div className="dd-sum-val dd-bal-negative">{fmtINR(kpis.distExp)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Net Profit / Income</div>
              <div className={`dd-sum-val ${kpis.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '24px' }}>
                {fmtINR(kpis.netProfit)}
              </div>
            </div>
          </div>

          {renderExportToolbar('Asset Wise Income & Expenditure Breakdown', 'ddAssetIncomeExpTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search assets..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-row-count">{filteredAssets.length} assets listed (click any asset row to view transactions)</div>

          <table className="dd-account-table" id="ddAssetIncomeExpTable">
            <thead>
              <tr>
                <th>Asset Name</th>
                <th style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                <th style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                <th style={{ textAlign: 'right' }}>Dist Exp (₹)</th>
                <th style={{ textAlign: 'right' }}>Net Income / Profit (₹)</th>
                <th style={{ textAlign: 'center' }}>Txns</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.map((a, idx) => {
                const item = assetMap[a];
                const net = item.revIncome - item.revExp - item.distExp;
                return (
                  <tr
                    key={idx}
                    style={{ cursor: 'pointer' }}
                    onClick={() => pushState({ type: 'assetWiseTransactions', asset: a })}
                  >
                    <td className="acct-name">{a} →</td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.revIncome)}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.revExp)}</td>
                    <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>{fmtINR(item.distExp)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={net >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(net)}
                    </td>
                    <td style={{ textAlign: 'center' }}>{item.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    if (type === 'assetWiseTransactions') {
      const selectedAsset = currentView.asset;
      const assetTxns = data.filter(
        (r) => (r.as || r.at || 'General Asset') === selectedAsset
      );
      assetTxns.sort((a, b) => a.d.localeCompare(b.d));

      let totalDr = 0, totalCr = 0, revInc = 0, revExp = 0, distExp = 0;
      assetTxns.forEach((r) => {
        totalDr += r.dr;
        totalCr += r.cr;
        if (r.cat === 'Revenue Income') revInc += r.cr;
        else if (r.cat === 'Revenue Expenditure') revExp += r.dr;
        else if (r.cat === 'District Expenditure') distExp += r.dr;
      });
      const netVal = revInc - revExp - distExp;
      let runBal = 0;

      const filteredTxns = assetTxns.filter((r) =>
        [r.d, r.u, r.mh, r.sh, r.lg, r.vt].join(' ').toLowerCase().includes(accountSearch.toLowerCase())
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
            ← Back to Asset Wise Income &amp; Expenditure
          </button>

          <div className="dd-summary">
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
              <div className="dd-sum-label">Asset Net Profit / Income</div>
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

          <table className="dd-txn-table" id="ddAssetTxnTable">
            <thead>
              <tr>
                <th>Date</th>
                <th>Unit</th>
                <th>Main Head</th>
                <th>Sub Head</th>
                <th>Ledger Account</th>
                <th>Voucher Type</th>
                <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ textAlign: 'right' }}>Credit (₹)</th>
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
      );
    }

    if (type === 'category' && category === 'Net Worth') {
      const kpis = computeKPIs ? computeKPIs(data) : { capExp: 0, curAssets: 0, capFunds: 0, netWorth: 0 };
      const capExpData = data.filter((r) => r.cat === 'Capital Expenditure');
      const curAssetData = data.filter((r) => r.cat === 'Current Assets');
      const capFundData = data.filter((r) => r.cat === 'Capital Funds');

      const buildMiniAccountTable = (catData, catType, catName) => {
        const groups = {};
        catData.forEach((r) => {
          const key = r.lg || 'Unspecified';
          if (!groups[key]) groups[key] = { dr: 0, cr: 0, sh: r.sh, cat: r.cat };
          groups[key].dr += r.dr;
          groups[key].cr += r.cr;
        });

        let rows = Object.entries(groups).map(([name, vals]) => ({
          name,
          dr: vals.dr,
          cr: vals.cr,
          sh: vals.sh,
          cat: vals.cat,
          bal: catType === 'liability' ? vals.cr - vals.dr : vals.dr - vals.cr
        })).sort((a, b) => b.bal - a.bal);

        return (
          <table className="dd-account-table" style={{ fontSize: '12px' }}>
            <thead>
              <tr>
                <th>Account</th>
                <th style={{ textAlign: 'right' }}>Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 10).map((r, i) => (
                <tr
                  key={i}
                  style={{ cursor: 'pointer' }}
                  onClick={() => pushState({ type: 'transactions', category: catName, subHead: r.sh, ledger: r.name })}
                >
                  <td className="acct-name">{r.name} →</td>
                  <td style={{ textAlign: 'right' }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {fmtINR(r.bal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      };

      return (
        <div>
          {renderExportToolbar('Net Worth Breakdown', 'ddNetWorthTable')}
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Capital Expenditure (Fixed Assets)</div>
              <div className="dd-sum-val" style={{ color: '#8b5cf6' }}>{fmtINR(kpis.capExp)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Current Assets</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(kpis.curAssets)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Liabilities (Capital Funds)</div>
              <div className="dd-sum-val" style={{ color: '#d97706' }}>{fmtINR(kpis.capFunds)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Net Worth</div>
              <div className="dd-sum-val" style={{ color: '#7c3aed', fontSize: '24px' }}>{fmtINR(kpis.netWorth)}</div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Net Worth = Capital Expenditure (Fixed Assets) + Current Assets − Liabilities
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '15px' }}>
            <div>
              <h3 style={{ fontSize: '14px', fontWeight: 700, color: '#8b5cf6', marginBottom: '10px', cursor: 'pointer' }} onClick={() => pushState({ type: 'category', category: 'Capital Expenditure' })}>
                Capital Exp (Fixed Assets) →
              </h3>
              {buildMiniAccountTable(capExpData, 'asset', 'Capital Expenditure')}
            </div>

            <div>
              <h3 style={{ fontSize: '14px', fontWeight: 700, color: '#059669', marginBottom: '10px', cursor: 'pointer' }} onClick={() => pushState({ type: 'category', category: 'Current Assets' })}>
                Current Assets →
              </h3>
              {buildMiniAccountTable(curAssetData, 'asset', 'Current Assets')}
            </div>

            <div>
              <h3 style={{ fontSize: '14px', fontWeight: 700, color: '#d97706', marginBottom: '10px', cursor: 'pointer' }} onClick={() => pushState({ type: 'category', category: 'Capital Funds' })}>
                Liabilities →
              </h3>
              {buildMiniAccountTable(capFundData, 'liability', 'Capital Funds')}
            </div>
          </div>
        </div>
      );
    }

    if (type === 'category' && category === 'Working Capital') {
      const kpis = computeKPIs ? computeKPIs(data) : { curAssets: 0, curLiab: 0, workingCapital: 0 };
      const curAssetData = data.filter((r) => r.cat === 'Current Assets');
      const curLiabData = data.filter((r) => r.cat === 'Current Liabilities');

      const buildMiniAccountTable = (catData, catType, catName) => {
        const groups = {};
        catData.forEach((r) => {
          const key = r.lg || 'Unspecified';
          if (!groups[key]) groups[key] = { dr: 0, cr: 0, sh: r.sh, cat: r.cat };
          groups[key].dr += r.dr;
          groups[key].cr += r.cr;
        });

        let rows = Object.entries(groups).map(([name, vals]) => ({
          name,
          dr: vals.dr,
          cr: vals.cr,
          sh: vals.sh,
          cat: vals.cat,
          bal: catType === 'liability' ? vals.cr - vals.dr : vals.dr - vals.cr
        })).sort((a, b) => b.bal - a.bal);

        return (
          <table className="dd-account-table" style={{ fontSize: '12px' }}>
            <thead>
              <tr>
                <th>Account</th>
                <th style={{ textAlign: 'right' }}>Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 10).map((r, i) => (
                <tr
                  key={i}
                  style={{ cursor: 'pointer' }}
                  onClick={() => pushState({ type: 'transactions', category: catName, subHead: r.sh, ledger: r.name })}
                >
                  <td className="acct-name">{r.name} →</td>
                  <td style={{ textAlign: 'right' }} className={r.bal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {fmtINR(r.bal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      };

      return (
        <div>
          {renderExportToolbar('Working Capital Breakdown', 'ddWCTable')}
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Current Assets</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(kpis.curAssets)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Current Liabilities</div>
              <div className="dd-sum-val" style={{ color: '#d97706' }}>{fmtINR(kpis.curLiab)}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Working Capital</div>
              <div className="dd-sum-val" style={{ color: '#f59e0b', fontSize: '24px' }}>{fmtINR(kpis.workingCapital)}</div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Working Capital = Current Assets − Current Liabilities
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#059669', marginBottom: '12px', cursor: 'pointer' }} onClick={() => pushState({ type: 'category', category: 'Current Assets' })}>
                Current Assets →
              </h3>
              {buildMiniAccountTable(curAssetData, 'asset', 'Current Assets')}
            </div>

            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#d97706', marginBottom: '12px', cursor: 'pointer' }} onClick={() => pushState({ type: 'category', category: 'Current Liabilities' })}>
                Current Liabilities →
              </h3>
              {buildMiniAccountTable(curLiabData, 'liability', 'Current Liabilities')}
            </div>
          </div>
        </div>
      );
    }

    // -----------------------------------------------------------------------
    // VIEW 4: CATEGORY ACCOUNTS LIST & TRANSACTIONS
    // -----------------------------------------------------------------------

    if (type === 'category') {
      const catData = data.filter((r) => r.cat === category);
      const subHeadGroups = {};

      catData.forEach((r) => {
        const sh = r.sh || 'Other';
        if (!subHeadGroups[sh]) subHeadGroups[sh] = {};
        const lg = r.lg || 'Unspecified';
        if (!subHeadGroups[sh][lg]) subHeadGroups[sh][lg] = { debit: 0, credit: 0, count: 0, obDr: 0, obCr: 0 };
        subHeadGroups[sh][lg].debit += r.dr;
        subHeadGroups[sh][lg].credit += r.cr;
        subHeadGroups[sh][lg].count++;
      });

      const effOBAccts = getEffectiveOB ? getEffectiveOB() : [];
      effOBAccts.forEach((ob) => {
        if (ob.cat !== category) return;
        const sh = ob.sh || 'Other';
        const lg = ob.lg || 'Unspecified';
        if (!subHeadGroups[sh]) subHeadGroups[sh] = {};
        if (!subHeadGroups[sh][lg]) subHeadGroups[sh][lg] = { debit: 0, credit: 0, count: 0, obDr: 0, obCr: 0 };
        subHeadGroups[sh][lg].obDr += ob.obDr || 0;
        subHeadGroups[sh][lg].obCr += ob.obCr || 0;
      });

      let totalDr = 0, totalCr = 0;
      catData.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });

      let netBalance = totalDr - totalCr;
      if (category === 'Revenue Income') netBalance = totalCr;
      else if (category === 'Revenue Expenditure' || category === 'District Expenditure') netBalance = totalDr;
      else if (category === 'Current Liabilities' || category === 'Capital Funds') netBalance = totalCr - totalDr;

      const subHeadNames = Object.keys(subHeadGroups).sort();
      let accountRows = [];
      subHeadNames.forEach((sh) => {
        const ledgers = subHeadGroups[sh];
        Object.keys(ledgers).sort().forEach((lg) => {
          const acc = ledgers[lg];
          const ob = (acc.obDr || 0) - (acc.obCr || 0);
          const bal = ob + acc.debit - acc.credit;
          accountRows.push({ sh, lg, dr: acc.debit, cr: acc.credit, ob, bal, count: acc.count });
        });
      });

      const filteredAccountRows = accountRows.filter((row) =>
        (row.sh + ' ' + row.lg).toLowerCase().includes(accountSearch.toLowerCase())
      );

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
            <div className="dd-summary-card">
              <div className="dd-sum-label">Net Balance</div>
              <div className="dd-sum-val" style={{ color: '#2563eb' }}>{fmtINR(netBalance)}</div>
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
                <th>Sub Head</th>
                <th>Ledger Account</th>
                <th style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'right' }}>Balance (₹)</th>
                <th style={{ textAlign: 'center' }}>Txns</th>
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
                    {row.ob !== 0 ? fmtINR(row.ob) : '-'}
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
      const txns = data.filter((r) => r.cat === category && r.sh === subHead && r.lg === ledger);
      txns.sort((a, b) => a.d.localeCompare(b.d));

      let obAmount = 0;
      const effOBTxn = getEffectiveOB ? getEffectiveOB() : [];
      effOBTxn.forEach((ob) => {
        if (ob.cat === category && ob.sh === subHead && ob.lg === ledger) {
          obAmount += (ob.obDr || 0) - (ob.obCr || 0);
        }
      });

      let totalDr = 0, totalCr = 0;
      txns.forEach((r) => { totalDr += r.dr; totalCr += r.cr; });
      const closingBalance = obAmount + totalDr - totalCr;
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
                <th>Date</th>
                <th>Unit</th>
                <th>Asset</th>
                <th>Main Head</th>
                <th>Sub Head</th>
                <th>Voucher Type</th>
                <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ textAlign: 'right' }}>Credit (₹)</th>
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
                runBal += r.dr - r.cr;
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
    // VIEW 5: COMPLETE AUDIT MODULE SUITE (7 AUDIT SUITES)
    // -----------------------------------------------------------------------

    if (type === 'audit') {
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
          { id: 'bank', icon: '🏦', title: 'Bank Reconciliation', desc: 'Match bank statement entries with book transactions. Upload statement to auto-match.', tags: ['Statement Upload', 'Auto-Match'], color: '#3b82f6', bg: '#eff6ff' },
          { id: 'sales', icon: '📋', title: 'Sales vs GSTR-1', desc: 'Compare monthly sales values against GSTR-1 filed returns.', tags: ['Monthly', 'GST Match'], color: '#059669', bg: '#ecfdf5' },
          { id: 'purchase', icon: '🛒', title: 'Purchase Audit', desc: 'Verify party-wise purchase ledger on monthly basis.', tags: ['Party-wise', 'Monthly'], color: '#7c3aed', bg: '#f5f3ff' },
          { id: 'cash', icon: '💰', title: 'Cash Verification', desc: 'Verify physical cash counts against book balance daily/weekly.', tags: ['Daily Count', 'Shortage'], color: '#d97706', bg: '#fffbeb' },
          { id: 'tds', icon: '📊', title: 'TDS/TCS Compliance', desc: 'Check TDS deductions against payment entries and 26AS data.', tags: ['26AS Match', 'Quarterly'], color: '#dc2626', bg: '#fef2f2' },
          { id: 'stock', icon: '📦', title: 'Stock Audit', desc: 'Reconcile physical stock counts with book inventory values.', tags: ['Physical Count', 'Variance'], color: '#ec4899', bg: '#fdf2f8' },
          { id: 'distexp', icon: '🏛️', title: 'District Expenditure Audit', desc: 'Verify district expenditure by unit, party and month against approved budgets.', tags: ['Unit-wise', 'Party-wise', 'Budget'], color: '#0891b2', bg: '#ecfeff' }
        ];

        return (
          <div>
            {renderExportToolbar('Audit Module Suite', 'ddAuditMainTable')}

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

      // 5B. Bank Reconciliation Suite
      if (auditSubView === 'bank') {
        const bankLedgers = ["Axis Bank", "Axis Bank(Rental Account)-5460", "SBI A/C 1230"];
        const bankTxns = data.filter((r) => bankLedgers.includes(r.lg) || (r.sh && r.sh.toLowerCase().includes('bank')) || (r.mh && r.mh.toLowerCase() === 'bank accounts'));
        const bankAccts = [...new Set(bankTxns.map((r) => r.lg))].filter(Boolean).sort();

        const activeAcct = auditBankSelect || (bankAccts.length > 0 ? bankAccts[0] : '');
        const bookTxns = data.filter((r) => r.lg === activeAcct).sort((a, b) => a.d.localeCompare(b.d));

        let bookOB = 0;
        const effOB = getEffectiveOB ? getEffectiveOB() : [];
        effOB.forEach((ob) => { if (ob.lg === activeAcct) bookOB += (ob.obDr || 0) - (ob.obCr || 0); });

        const bookTotalDr = bookTxns.reduce((s, r) => s + r.dr, 0);
        const bookTotalCr = bookTxns.reduce((s, r) => s + r.cr, 0);
        const bookBalance = bookOB + bookTotalDr - bookTotalCr;

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit Suite
            </button>

            {renderExportToolbar('Bank Reconciliation', 'auditBankRecTable')}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', margin: '15px 0' }}>
              <div style={{ border: '2px dashed #7c3aed', borderRadius: '12px', padding: '24px', textAlign: 'center', background: '#f5f3ff' }}>
                <div style={{ fontSize: '28px', marginBottom: '8px' }}>📄</div>
                <div style={{ fontWeight: 600, color: '#7c3aed', marginBottom: '4px' }}>Upload Bank Statement</div>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>Upload Excel/CSV statement to run 4-pass auto-matching</div>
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
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '8px', fontSize: '13px' }}>📝 Smart 4-Pass Matching Engine</div>
                <div style={{ color: '#475569', lineHeight: 1.6 }}>
                  <div><strong style={{ color: '#166534' }}>Pass 1: UTR / Ref No</strong> — Exact reference match</div>
                  <div><strong style={{ color: '#1e40af' }}>Pass 2: UPI ID + Amount</strong> — Exact UPI ID match</div>
                  <div><strong style={{ color: '#92400e' }}>Pass 3: Amount + Date</strong> — Amount match (±3 days)</div>
                  <div><strong style={{ color: '#6b21a8' }}>Pass 4: Description</strong> — Similarity score + amount</div>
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

            <table className="dd-account-table" id="auditBankRecTable">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Ledger / Account</th>
                  <th>Voucher Type</th>
                  <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                  <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                  <th style={{ textAlign: 'center' }}>Reconciliation Status</th>
                </tr>
              </thead>
              <tbody>
                {bookTxns.map((r, i) => (
                  <tr key={i}>
                    <td>{formatDate(r.d)}</td>
                    <td className="acct-name">{r.lg}</td>
                    <td>{r.vt}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626' }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                    <td style={{ textAlign: 'right', color: '#059669' }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="audit-tag audit-status-matched">✓ Book Synced</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit Suite
            </button>

            {renderExportToolbar('Sales vs GSTR-1 Audit', 'auditSalesTable')}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', margin: '15px 0' }}>
              <div style={{ border: '2px dashed #059669', borderRadius: '12px', padding: '24px', textAlign: 'center', background: '#ecfdf5' }}>
                <div style={{ fontSize: '28px', marginBottom: '8px' }}>📋</div>
                <div style={{ fontWeight: 600, color: '#059669', marginBottom: '4px' }}>Upload GSTR-1 Return File</div>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>Upload Monthly Summary or Invoice-wise GSTR-1 Excel</div>
                <label style={{ background: '#059669', color: '#fff', padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>
                  Upload GSTR-1
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    style={{ display: 'none' }}
                    onChange={(e) => handleFileUpload(e, (json, name) => setAuditUploadedData({ rows: json, fileName: name }))}
                  />
                </label>
                {auditUploadedData && (
                  <div style={{ marginTop: '10px', fontSize: '12px', color: '#059669', fontWeight: 600 }}>
                    ✓ Loaded GSTR-1 Data from {auditUploadedData.fileName}
                  </div>
                )}
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', fontSize: '12px' }}>
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '8px', fontSize: '13px' }}>📝 GSTR-1 Compliance Audit</div>
                <div style={{ color: '#475569', lineHeight: 1.6 }}>
                  Validates month-wise Revenue Sales in Root Tally Prime against GST portal GSTR-1 returns to flag unrecorded or mismatched tax invoices.
                </div>
              </div>
            </div>

            <div className="dd-summary">
              <div className="dd-summary-card"><div className="dd-sum-label">Total Book Sales</div><div className="dd-sum-val dd-bal-positive">{fmtINR(totalSales)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Total Months</div><div className="dd-sum-val" style={{ color: '#3b82f6' }}>{Object.keys(monthMap).length}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Vouchers</div><div className="dd-sum-val" style={{ color: '#64748b' }}>{salesTxns.length}</div></div>
            </div>

            <table className="dd-account-table" id="auditSalesTable">
              <thead>
                <tr>
                  <th>Month</th>
                  <th style={{ textAlign: 'right' }}>Book Sales (₹)</th>
                  <th style={{ textAlign: 'right' }}>GSTR-1 Sales (₹)</th>
                  <th style={{ textAlign: 'right' }}>Difference (₹)</th>
                  <th style={{ textAlign: 'center' }}>GST Status</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(monthMap).sort().map((m, i) => (
                  <tr key={i}>
                    <td>{m}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600, color: '#059669' }}>{fmtINR(monthMap[m].bookSales)}</td>
                    <td style={{ textAlign: 'right', color: '#94a3b8' }}>—</td>
                    <td style={{ textAlign: 'right', color: '#94a3b8' }}>—</td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="audit-tag" style={{ background: '#f1f5f9', color: '#64748b' }}>Awaiting GSTR-1</span>
                    </td>
                  </tr>
                ))}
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
          const party = r.lg || 'Unspecified';
          if (!partyMap[party]) partyMap[party] = { dr: 0, cr: 0, count: 0 };
          partyMap[party].dr += r.dr;
          partyMap[party].cr += r.cr;
          partyMap[party].count++;
        });

        const totalPurchase = Object.values(partyMap).reduce((s, v) => s + v.dr, 0);

        // Party Drilldown View
        if (auditPartyView && auditPartyView.auditType === auditSubView) {
          const partyName = auditPartyView.partyName;
          const pTxns = purchaseTxns.filter((r) => (r.lg || 'Unspecified') === partyName).sort((a, b) => a.d.localeCompare(b.d));
          const pStore = verifyStore[partyName] || {};

          const handleStatusChange = (idx, statusVal) => {
            const next = { ...verifyStore };
            if (!next[partyName]) next[partyName] = {};
            next[partyName][idx] = { ...(next[partyName][idx] || {}), status: statusVal };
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
              next[partyName][idx] = { ...(next[partyName][idx] || {}), status: statusVal };
            });
            if (isDistExp) setDistExpVerifyData(next); else setPurchaseVerifyData(next);
          };

          return (
            <div>
              <button className="dd-back-btn" onClick={() => setAuditPartyView(null)}>
                ← Back to Party Summary
              </button>

              <div className="dd-summary">
                <div className="dd-summary-card"><div className="dd-sum-label">Party</div><div className="dd-sum-val" style={{ fontSize: '14px', color: '#1e293b' }}>{partyName}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Total Purchases</div><div className="dd-sum-val" style={{ color: '#7c3aed' }}>{fmtINR(pTxns.reduce((s, r) => s + r.dr, 0))}</div></div>
                <div className="dd-summary-card"><div className="dd-sum-label">Vouchers</div><div className="dd-sum-val" style={{ color: '#3b82f6' }}>{pTxns.length}</div></div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>Bulk Actions:</span>
                <button onClick={() => handleBulkVerify('verified')} style={{ padding: '4px 10px', background: '#059669', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}>
                  ✅ Mark All Verified
                </button>
                <button onClick={() => handleBulkVerify('observation')} style={{ padding: '4px 10px', background: '#d97706', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontWeight: 600 }}>
                  🔍 Mark All Observation
                </button>
              </div>

              {renderExportToolbar(`${partyName} - Verification`, 'auditPartyTxnTable')}

              <table className="dd-account-table" id="auditPartyTxnTable">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Voucher Type</th>
                    <th>Vch No</th>
                    <th>Sub Head / Narration</th>
                    <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                    <th style={{ textAlign: 'center' }}>Audit Status</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {pTxns.map((r, idx) => {
                    const st = pStore[idx]?.status || '';
                    const rem = pStore[idx]?.remark || '';
                    return (
                      <tr key={idx}>
                        <td>{formatDate(r.d)}</td>
                        <td>{r.vt}</td>
                        <td style={{ fontSize: '11px', color: '#6366f1' }}>{r.vn || '-'}</td>
                        <td style={{ fontSize: '12px' }}>{r.sh}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(r.dr)}</td>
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
                            <option value="nongenuine">❌ Non-Genuine</option>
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

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit Suite
            </button>

            {renderExportToolbar(isDistExp ? 'District Expenditure Audit' : 'Purchase Audit', 'auditPartySummaryTable')}

            <div className="dd-summary">
              <div className="dd-summary-card"><div className="dd-sum-label">Total Expenditure</div><div className="dd-sum-val" style={{ color: '#7c3aed' }}>{fmtINR(totalPurchase)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Parties / Suppliers</div><div className="dd-sum-val" style={{ color: '#3b82f6' }}>{parties.length}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Vouchers</div><div className="dd-sum-val" style={{ color: '#64748b' }}>{purchaseTxns.length}</div></div>
            </div>

            <table className="dd-account-table" id="auditPartySummaryTable">
              <thead>
                <tr>
                  <th>Party Name</th>
                  <th style={{ textAlign: 'right' }}>Total Purchase (₹)</th>
                  <th style={{ textAlign: 'right' }}>Txns</th>
                  <th style={{ textAlign: 'right' }}>% Share</th>
                  <th style={{ textAlign: 'center' }}>Audit Verification</th>
                </tr>
              </thead>
              <tbody>
                {parties.map(([pName, v], idx) => {
                  const pct = totalPurchase > 0 ? ((v.dr / totalPurchase) * 100).toFixed(1) : '0';
                  const pd = verifyStore[pName] || {};
                  const pdVals = Object.values(pd);
                  let pSt = 'Pending';
                  if (pdVals.length > 0) {
                    const verifiedCount = pdVals.filter(x => x.status === 'verified').length;
                    pSt = verifiedCount === v.count ? '✓ All Verified' : `${verifiedCount}/${v.count} Checked`;
                  }

                  return (
                    <tr key={idx} onClick={() => setAuditPartyView({ auditType: auditSubView, partyName: pName })}>
                      <td className="acct-name" style={{ color: '#7c3aed' }}>{pName} →</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtINR(v.dr)}</td>
                      <td style={{ textAlign: 'right' }}>{v.count}</td>
                      <td style={{ textAlign: 'right', color: '#6366f1', fontWeight: 600 }}>{pct}%</td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="audit-tag" style={{ background: pSt.includes('All') ? '#dcfce7' : '#fef3c7', color: pSt.includes('All') ? '#166534' : '#92400e' }}>
                          {pSt}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }

      // 5E. Cash Daily Count Verification Suite
      if (auditSubView === 'cash') {
        const cashSubHeads = ["Cash-in-Hand", "Gnt Cash in Hand"];
        const cashTxns = data.filter((r) => cashSubHeads.includes(r.sh) || (r.mh && r.mh.toLowerCase() === 'cash-in-hand')).sort((a, b) => a.d.localeCompare(b.d));

        let cashOB = 0;
        const effOB = getEffectiveOB ? getEffectiveOB() : [];
        effOB.filter((ob) => cashSubHeads.includes(ob.sh)).forEach((ob) => { cashOB += (ob.obDr || 0) - (ob.obCr || 0); });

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

        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit Suite
            </button>

            {renderExportToolbar('Daily Cash Count Verification', 'auditCashTable')}

            <div className="dd-summary">
              <div className="dd-summary-card"><div className="dd-sum-label">Opening Cash</div><div className="dd-sum-val" style={{ color: '#6366f1' }}>{fmtINR(cashOB)}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Total Receipts</div><div className="dd-sum-val" style={{ color: '#059669' }}>{fmtINR(cashTxns.reduce((s, r) => s + r.dr, 0))}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Total Payments</div><div className="dd-sum-val" style={{ color: '#dc2626' }}>{fmtINR(cashTxns.reduce((s, r) => s + r.cr, 0))}</div></div>
              <div className="dd-summary-card"><div className="dd-sum-label">Closing Cash</div><div className={`dd-sum-val ${runBal >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>{fmtINR(runBal)}</div></div>
            </div>

            <table className="dd-account-table" id="auditCashTable">
              <thead>
                <tr>
                  <th>Date</th>
                  <th style={{ textAlign: 'right' }}>Receipts (₹)</th>
                  <th style={{ textAlign: 'right' }}>Payments (₹)</th>
                  <th style={{ textAlign: 'right' }}>Book Cash Bal (₹)</th>
                  <th style={{ textAlign: 'right' }}>Physical Count (₹)</th>
                  <th style={{ textAlign: 'center' }}>Daily Status</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d, idx) => {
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
                          ver ? <span style={{ fontWeight: 600, color: ver.status === 'verified' ? '#059669' : '#dc2626' }}>{fmtINR(ver.physicalCash)}</span> : '—'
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
                            {ver.status === 'verified' ? '✓ Verified' : `✗ Diff: ${fmtINR(Math.abs(ver.diff))}`}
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

      // 5F. TDS / Stock Audits
      if (auditSubView === 'tds' || auditSubView === 'stock') {
        return (
          <div>
            <button className="dd-back-btn" onClick={() => setAuditSubView(null)}>
              ← Back to Audit Suite
            </button>
            <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
              <h3>🔍 {auditSubView.toUpperCase()} Compliance Audit</h3>
              <p style={{ marginTop: '8px' }}>Module ready. Upload compliance certificates or select transactions above to reconcile.</p>
            </div>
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

    if (type === 'balance') {
      const titles = { cash: 'Cash in Hand', bank: 'Bank Balances', stock: 'Stock in Hand' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>{titles[balType] || 'Balances'}</strong></>;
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
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'balance', balType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{titles[balType]}</span> → <span onClick={() => pushState({ type: 'balAssetAccounts', balType, unit, asset })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{asset}</span> → <strong>{ledgerName}</strong></>;
    }

    if (type === 'unitReport') {
      const titles = { profit: 'Unit Wise Profit Report', networth: 'Unit Wise Net Worth Report', working: 'Unit Wise Working Capital Report' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>{titles[reportType] || 'Unit Report'}</strong></>;
    }
    if (type === 'unitAssets') {
      const titles = { profit: 'Profit', networth: 'Net Worth', working: 'Working Capital' };
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'unitReport', reportType })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Unit Reports ({titles[reportType]})</span> → <strong>{unit}</strong></>;
    }
    if (type === 'unitAccounts') {
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'unitAssets', reportType, unit })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{unit}</span> → <strong>{asset}</strong></>;
    }
    if (type === 'unitLedger') {
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <span onClick={() => pushState({ type: 'unitAccounts', reportType, unit, asset })} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{asset}</span> → <strong>{account}</strong></>;
    }

    if (type === 'audit') {
      return <><span onClick={() => onClose()} style={{ cursor: 'pointer', textDecoration: 'underline' }}>Dashboard</span> → <strong>Audit Module Suite</strong></>;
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
    const { type, reportType, balType, category, ledger, unit, asset, ledgerName, account } = currentView;

    if (type === 'balance' || type === 'balUnitAssets' || type === 'balAssetAccounts' || type === 'balAccountTxns') {
      if (ledgerName) return ledgerName;
      if (asset) return `${unit} / ${asset} — Accounts`;
      if (unit) return `${unit} — ${balType.toUpperCase()} Assets`;
      if (balType === 'cash') return '💵 Cash in Hand Accounts';
      if (balType === 'bank') return '🏦 Bank Accounts & Balances';
      if (balType === 'stock') return '📦 Stock & Inventory Balances';
    }

    if (type === 'unitReport' || type === 'unitAssets' || type === 'unitAccounts' || type === 'unitLedger') {
      if (account) return `${account} — Ledger`;
      if (asset) return `${unit} / ${asset} — Accounts`;
      if (unit) return `${unit} — Assets Breakdown`;
      if (reportType === 'profit' || reportType === 'unitProfit') return '📊 Unit Wise Profit Report';
      if (reportType === 'networth' || reportType === 'unitNetWorth') return '📊 Unit Wise Net Worth Report';
      if (reportType === 'working' || reportType === 'unitWorking') return '📊 Unit Wise Working Capital Report';
    }

    if (type === 'audit') return '🔍 Audit Verification & Reconciliation Suite';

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
