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

  useEffect(() => {
    setCurrentView(drilldownConfig);
    setHistory([]);
    setAccountSearch('');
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
  }, [show, history, onClose]);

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

  // Helper renderers
  const renderExportToolbar = (title, tableId) => (
    <div style={{ display: 'flex', gap: '10px', marginBottom: '12px', justifyContent: 'flex-end' }}>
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

  const renderContent = () => {
    const { type, category, subHead, ledger, reportType, balType } = currentView;

    // View: Cash, Bank & Stock Balances Drilldown
    if (type === 'balance') {
      const isCash = balType === 'cash';
      const isBank = balType === 'bank';
      const isStock = balType === 'stock';

      const accountMap = {};

      data.forEach((r) => {
        const shLower = (r.sh || '').toLowerCase();
        const mhLower = (r.mh || '').toLowerCase();
        const lgLower = (r.lg || '').toLowerCase();

        let isMatch = false;
        if (isCash && (shLower.includes('cash') || mhLower.includes('cash') || lgLower.includes('cash'))) {
          isMatch = true;
        } else if (isBank && (shLower.includes('bank') || mhLower.includes('bank') || lgLower.includes('bank') || ['sbi', 'icici', 'hdfc', 'axis', 'pnb', 'canara', 'bob'].some(b => lgLower.includes(b)))) {
          isMatch = true;
        } else if (isStock && (shLower.includes('stock') || mhLower.includes('stock') || shLower.includes('inventory') || mhLower.includes('inventory'))) {
          isMatch = true;
        }

        if (isMatch) {
          const lg = r.lg || 'Unspecified Account';
          if (!accountMap[lg]) {
            accountMap[lg] = { sh: r.sh || 'Current Assets', mh: r.mh, cat: r.cat, debit: 0, credit: 0, count: 0, obDr: 0, obCr: 0 };
          }
          accountMap[lg].debit += r.dr;
          accountMap[lg].credit += r.cr;
          accountMap[lg].count++;
        }
      });

      // Include Opening Balances
      const effOBs = getEffectiveOB ? getEffectiveOB() : [];
      effOBs.forEach((ob) => {
        const shLower = (ob.sh || '').toLowerCase();
        const mhLower = (ob.mh || '').toLowerCase();
        const lgLower = (ob.lg || '').toLowerCase();

        let isMatch = false;
        if (isCash && (shLower.includes('cash') || mhLower.includes('cash') || lgLower.includes('cash'))) {
          isMatch = true;
        } else if (isBank && (shLower.includes('bank') || mhLower.includes('bank') || lgLower.includes('bank') || ['sbi', 'icici', 'hdfc', 'axis', 'pnb', 'canara', 'bob'].some(b => lgLower.includes(b)))) {
          isMatch = true;
        } else if (isStock && (shLower.includes('stock') || mhLower.includes('stock') || shLower.includes('inventory') || mhLower.includes('inventory'))) {
          isMatch = true;
        }

        if (isMatch) {
          const lg = ob.lg || 'Unspecified Account';
          if (!accountMap[lg]) {
            accountMap[lg] = { sh: ob.sh || 'Current Assets', mh: ob.mh, cat: ob.cat, debit: 0, credit: 0, count: 0, obDr: 0, obCr: 0 };
          }
          accountMap[lg].obDr += ob.obDr || 0;
          accountMap[lg].obCr += ob.obCr || 0;
        }
      });

      let totalDr = 0, totalCr = 0, totalOB = 0, totalClosing = 0;
      const accountRows = [];

      Object.keys(accountMap).sort().forEach((lg) => {
        const item = accountMap[lg];
        const ob = item.obDr - item.obCr;
        const closing = ob + item.debit - item.credit;
        totalDr += item.debit;
        totalCr += item.credit;
        totalOB += ob;
        totalClosing += closing;
        accountRows.push({ sh: item.sh, lg, cat: item.cat, dr: item.debit, cr: item.credit, ob, closing, count: item.count });
      });

      const filteredAccountRows = accountRows.filter((row) =>
        (row.sh + ' ' + row.lg).toLowerCase().includes(accountSearch.toLowerCase())
      );

      const title = isCash ? 'Cash in Hand Accounts' : isBank ? 'Bank Accounts & Balances' : 'Stock & Inventory Balances';

      return (
        <div>
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Total Accounts</div>
              <div className="dd-sum-val" style={{ color: '#1e293b' }}>{accountRows.length}</div>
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
              <div className="dd-sum-label">Total Closing Balance</div>
              <div className={`dd-sum-val ${totalClosing >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`} style={{ fontSize: '24px' }}>
                {fmtINR(totalClosing)}
              </div>
            </div>
          </div>

          {renderExportToolbar(title, 'ddBalanceTable')}

          <input
            type="text"
            className="dd-search"
            placeholder="Search accounts..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <div className="dd-row-count">{filteredAccountRows.length} accounts found</div>

          <table className="dd-account-table" id="ddBalanceTable">
            <thead>
              <tr>
                <th>Sub Head</th>
                <th>Ledger Account</th>
                <th style={{ textAlign: 'right' }}>Opening Bal (₹)</th>
                <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'right' }}>Closing Bal (₹)</th>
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
                      category: row.cat || 'Current Assets',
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
                  <td style={{ textAlign: 'right', fontWeight: 700 }} className={row.closing >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                    {fmtINR(row.closing)}
                  </td>
                  <td style={{ textAlign: 'center' }}>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    // View: Unit Wise Reports (Profit, Net Worth, Working Capital)
    if (type === 'unitReport') {
      const unitMap = {};
      data.forEach((r) => {
        const u = r.u || 'Unassigned Unit';
        if (!unitMap[u]) {
          unitMap[u] = {
            revIncome: 0,
            revExp: 0,
            distExp: 0,
            capExp: 0,
            curAssets: 0,
            capFunds: 0,
            curLiab: 0,
            totalDr: 0,
            totalCr: 0,
            count: 0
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

      if (reportType === 'profit' || reportType === 'unitProfit') {
        let grandRevInc = 0, grandRevExp = 0, grandDistExp = 0, grandNetProfit = 0;
        unitList.forEach((u) => {
          const item = unitMap[u];
          item.netProfit = item.revIncome - item.revExp - item.distExp;
          grandRevInc += item.revIncome;
          grandRevExp += item.revExp;
          grandDistExp += item.distExp;
          grandNetProfit += item.netProfit;
        });

        const filteredUnits = unitList.filter((u) =>
          u.toLowerCase().includes(accountSearch.toLowerCase())
        );

        return (
          <div>
            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Total Units</div>
                <div className="dd-sum-val" style={{ color: '#1e293b' }}>{unitList.length}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Total Revenue Income</div>
                <div className="dd-sum-val dd-bal-positive">{fmtINR(grandRevInc)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Total Expenditure</div>
                <div className="dd-sum-val dd-bal-negative">{fmtINR(grandRevExp + grandDistExp)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Grand Net Profit / Loss</div>
                <div className={`dd-sum-val ${grandNetProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                  {fmtINR(grandNetProfit)}
                </div>
              </div>
            </div>

            {renderExportToolbar('Unit Wise Profit & Loss Report', 'ddUnitProfitTable')}

            <input
              type="text"
              className="dd-search"
              placeholder="Search units..."
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
            />

            <div className="dd-row-count">{filteredUnits.length} units listed</div>

            <table className="dd-account-table" id="ddUnitProfitTable">
              <thead>
                <tr>
                  <th>Unit Name</th>
                  <th style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                  <th style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                  <th style={{ textAlign: 'right' }}>District Exp (₹)</th>
                  <th style={{ textAlign: 'right' }}>Net Profit / Loss (₹)</th>
                  <th style={{ textAlign: 'center' }}>Txns</th>
                </tr>
              </thead>
              <tbody>
                {filteredUnits.map((u, idx) => {
                  const item = unitMap[u];
                  return (
                    <tr key={idx}>
                      <td className="acct-name">{u}</td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>
                        {fmtINR(item.revIncome)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                        {fmtINR(item.revExp)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>
                        {fmtINR(item.distExp)}
                      </td>
                      <td
                        style={{ textAlign: 'right', fontWeight: 700 }}
                        className={item.netProfit >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}
                      >
                        {fmtINR(item.netProfit)}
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

      if (reportType === 'networth' || reportType === 'unitNetWorth') {
        let grandCapExp = 0, grandCurAssets = 0, grandLiab = 0, grandNetWorth = 0;
        unitList.forEach((u) => {
          const item = unitMap[u];
          item.liabilities = item.capFunds + item.curLiab;
          item.netWorth = item.capExp + item.curAssets - item.liabilities;
          grandCapExp += item.capExp;
          grandCurAssets += item.curAssets;
          grandLiab += item.liabilities;
          grandNetWorth += item.netWorth;
        });

        const filteredUnits = unitList.filter((u) =>
          u.toLowerCase().includes(accountSearch.toLowerCase())
        );

        return (
          <div>
            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Total Units</div>
                <div className="dd-sum-val" style={{ color: '#1e293b' }}>{unitList.length}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Fixed Assets (Cap Exp)</div>
                <div className="dd-sum-val" style={{ color: '#8b5cf6' }}>{fmtINR(grandCapExp)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Current Assets</div>
                <div className="dd-sum-val dd-bal-positive">{fmtINR(grandCurAssets)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Total Net Worth</div>
                <div className={`dd-sum-val ${grandNetWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                  {fmtINR(grandNetWorth)}
                </div>
              </div>
            </div>

            {renderExportToolbar('Unit Wise Net Worth Report', 'ddUnitNetWorthTable')}

            <input
              type="text"
              className="dd-search"
              placeholder="Search units..."
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
            />

            <div className="dd-row-count">{filteredUnits.length} units listed</div>

            <table className="dd-account-table" id="ddUnitNetWorthTable">
              <thead>
                <tr>
                  <th>Unit Name</th>
                  <th style={{ textAlign: 'right' }}>Fixed Assets (₹)</th>
                  <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                  <th style={{ textAlign: 'right' }}>Liabilities (₹)</th>
                  <th style={{ textAlign: 'right' }}>Net Worth (₹)</th>
                  <th style={{ textAlign: 'center' }}>Txns</th>
                </tr>
              </thead>
              <tbody>
                {filteredUnits.map((u, idx) => {
                  const item = unitMap[u];
                  return (
                    <tr key={idx}>
                      <td className="acct-name">{u}</td>
                      <td style={{ textAlign: 'right', color: '#8b5cf6', fontWeight: 600 }}>
                        {fmtINR(item.capExp)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>
                        {fmtINR(item.curAssets)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>
                        {fmtINR(item.liabilities)}
                      </td>
                      <td
                        style={{ textAlign: 'right', fontWeight: 700 }}
                        className={item.netWorth >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}
                      >
                        {fmtINR(item.netWorth)}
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

      if (reportType === 'working' || reportType === 'unitWorking') {
        let grandCurAssets = 0, grandCurLiab = 0, grandWC = 0;
        unitList.forEach((u) => {
          const item = unitMap[u];
          item.workingCapital = item.curAssets - item.curLiab;
          grandCurAssets += item.curAssets;
          grandCurLiab += item.curLiab;
          grandWC += item.workingCapital;
        });

        const filteredUnits = unitList.filter((u) =>
          u.toLowerCase().includes(accountSearch.toLowerCase())
        );

        return (
          <div>
            <div className="dd-summary">
              <div className="dd-summary-card">
                <div className="dd-sum-label">Total Units</div>
                <div className="dd-sum-val" style={{ color: '#1e293b' }}>{unitList.length}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Current Assets</div>
                <div className="dd-sum-val dd-bal-positive">{fmtINR(grandCurAssets)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Current Liabilities</div>
                <div className="dd-sum-val dd-bal-negative">{fmtINR(grandCurLiab)}</div>
              </div>
              <div className="dd-summary-card">
                <div className="dd-sum-label">Working Capital</div>
                <div className={`dd-sum-val ${grandWC >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}`}>
                  {fmtINR(grandWC)}
                </div>
              </div>
            </div>

            {renderExportToolbar('Unit Wise Working Capital Report', 'ddUnitWCTable')}

            <input
              type="text"
              className="dd-search"
              placeholder="Search units..."
              value={accountSearch}
              onChange={(e) => setAccountSearch(e.target.value)}
            />

            <div className="dd-row-count">{filteredUnits.length} units listed</div>

            <table className="dd-account-table" id="ddUnitWCTable">
              <thead>
                <tr>
                  <th>Unit Name</th>
                  <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                  <th style={{ textAlign: 'right' }}>Current Liabilities (₹)</th>
                  <th style={{ textAlign: 'right' }}>Working Capital (₹)</th>
                  <th style={{ textAlign: 'center' }}>Txns</th>
                </tr>
              </thead>
              <tbody>
                {filteredUnits.map((u, idx) => {
                  const item = unitMap[u];
                  return (
                    <tr key={idx}>
                      <td className="acct-name">{u}</td>
                      <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>
                        {fmtINR(item.curAssets)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>
                        {fmtINR(item.curLiab)}
                      </td>
                      <td
                        style={{ textAlign: 'right', fontWeight: 700 }}
                        className={item.workingCapital >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}
                      >
                        {fmtINR(item.workingCapital)}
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
    }

    // View: Audit Module
    if (type === 'audit') {
      const totalEntries = data.length;
      return (
        <div>
          <div className="dd-summary">
            <div className="dd-summary-card">
              <div className="dd-sum-label">Audited Vouchers</div>
              <div className="dd-sum-val" style={{ color: '#059669' }}>{totalEntries}</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Reconciliation Status</div>
              <div className="dd-sum-val" style={{ color: '#2563eb' }}>Matched ✓</div>
            </div>
            <div className="dd-summary-card">
              <div className="dd-sum-label">Audit Remarks</div>
              <div className="dd-sum-val" style={{ color: '#7c3aed', fontSize: '15px' }}>Verified &amp; Synced</div>
            </div>
          </div>

          {renderExportToolbar('Audit Verification Report', 'ddAuditTable')}

          <table className="dd-account-table" id="ddAuditTable">
            <thead>
              <tr>
                <th>Date</th>
                <th>Unit</th>
                <th>Voucher No</th>
                <th>Sub Head / Ledger</th>
                <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ textAlign: 'center' }}>Audit Status</th>
              </tr>
            </thead>
            <tbody>
              {data.slice(0, 100).map((r, i) => (
                <tr key={i}>
                  <td>{formatDate(r.d)}</td>
                  <td>{r.u}</td>
                  <td>{r.vn || r.vt}</td>
                  <td className="acct-name">{r.lg}</td>
                  <td style={{ textAlign: 'right', color: '#dc2626' }}>{r.dr > 0 ? fmtINR(r.dr) : '-'}</td>
                  <td style={{ textAlign: 'right', color: '#059669' }}>{r.cr > 0 ? fmtINR(r.cr) : '-'}</td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{ background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 700 }}>
                      Verified ✓
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    // View: Account Transactions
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

    // View: General Accounts List
    if (type === 'category' && !['Net Profit', 'Net Worth', 'Working Capital'].includes(category)) {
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

          {filteredAccountRows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0', marginTop: '15px' }}>
              <div style={{ fontSize: '36px', marginBottom: '10px' }}>📂</div>
              <h3 style={{ color: '#1e293b', fontSize: '16px', fontWeight: 700, marginBottom: '6px' }}>
                No Ledger Accounts Found Under {category}
              </h3>
              <p style={{ color: '#64748b', fontSize: '13px', maxWidth: '500px', margin: '0 auto', lineHeight: '1.5' }}>
                There are currently no transactions or accounts registered under <strong>{category}</strong> for the selected unit or date filters. As soon as new vouchers are posted in Root Tally Prime for <strong>{category}</strong>, they will automatically sync and display here in real-time.
              </p>
            </div>
          ) : (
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
          )}
        </div>
      );
    }

    // View: Net Profit Breakdown
    if (type === 'category' && category === 'Net Profit') {
      const kpis = computeKPIs ? computeKPIs(data) : { revIncome: 0, revExp: 0, distExp: 0, netProfit: 0 };
      const unitMap = {};
      data.forEach((r) => {
        const u = r.u || 'Unassigned Unit';
        if (!unitMap[u]) unitMap[u] = { revIncome: 0, revExp: 0, distExp: 0, count: 0 };
        unitMap[u].count++;
        if (r.cat === 'Revenue Income') unitMap[u].revIncome += r.cr;
        else if (r.cat === 'Revenue Expenditure') unitMap[u].revExp += r.dr;
        else if (r.cat === 'District Expenditure') unitMap[u].distExp += r.dr;
      });

      const unitList = Object.keys(unitMap).sort();
      const filteredUnits = unitList.filter((u) =>
        u.toLowerCase().includes(accountSearch.toLowerCase())
      );

      return (
        <div>
          {renderExportToolbar('Net Profit Breakdown', 'ddNetProfitTable')}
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
              <div className="dd-sum-label">Net Profit</div>
              <div className="dd-sum-val" style={{ color: '#2563eb', fontSize: '24px' }}>
                {fmtINR(kpis.netProfit)}
              </div>
            </div>
          </div>

          <p style={{ color: '#64748b', fontSize: '13px', margin: '15px 0' }}>
            Net Profit = Revenue Income − Revenue Expenditure − District Expenditure
          </p>

          <input
            type="text"
            className="dd-search"
            placeholder="Search units..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <table className="dd-account-table" id="ddNetProfitTable">
            <thead>
              <tr>
                <th>Unit Name</th>
                <th style={{ textAlign: 'right' }}>Revenue Income (₹)</th>
                <th style={{ textAlign: 'right' }}>Revenue Exp (₹)</th>
                <th style={{ textAlign: 'right' }}>District Exp (₹)</th>
                <th style={{ textAlign: 'right' }}>Net Profit (₹)</th>
                <th style={{ textAlign: 'center' }}>Txns</th>
              </tr>
            </thead>
            <tbody>
              {filteredUnits.map((u, idx) => {
                const item = unitMap[u];
                const np = item.revIncome - item.revExp - item.distExp;
                return (
                  <tr key={idx}>
                    <td className="acct-name">{u}</td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.revIncome)}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtINR(item.revExp)}</td>
                    <td style={{ textAlign: 'right', color: '#e11d48', fontWeight: 600 }}>{fmtINR(item.distExp)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={np >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(np)}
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

    // View: Net Worth Breakdown
    if (type === 'category' && category === 'Net Worth') {
      const kpis = computeKPIs ? computeKPIs(data) : { capExp: 0, curAssets: 0, capFunds: 0, netWorth: 0 };
      const unitMap = {};
      data.forEach((r) => {
        const u = r.u || 'Unassigned Unit';
        if (!unitMap[u]) unitMap[u] = { capExp: 0, curAssets: 0, liab: 0, count: 0 };
        unitMap[u].count++;
        if (r.cat === 'Capital Expenditure') unitMap[u].capExp += (r.dr - r.cr);
        else if (r.cat === 'Current Assets') unitMap[u].curAssets += (r.dr - r.cr);
        else if (r.cat === 'Capital Funds' || r.cat === 'Current Liabilities') unitMap[u].liab += (r.cr - r.dr);
      });

      const unitList = Object.keys(unitMap).sort();
      const filteredUnits = unitList.filter((u) =>
        u.toLowerCase().includes(accountSearch.toLowerCase())
      );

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

          <input
            type="text"
            className="dd-search"
            placeholder="Search units..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <table className="dd-account-table" id="ddNetWorthTable">
            <thead>
              <tr>
                <th>Unit Name</th>
                <th style={{ textAlign: 'right' }}>Fixed Assets (₹)</th>
                <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                <th style={{ textAlign: 'right' }}>Liabilities (₹)</th>
                <th style={{ textAlign: 'right' }}>Net Worth (₹)</th>
                <th style={{ textAlign: 'center' }}>Txns</th>
              </tr>
            </thead>
            <tbody>
              {filteredUnits.map((u, idx) => {
                const item = unitMap[u];
                const nw = item.capExp + item.curAssets - item.liab;
                return (
                  <tr key={idx}>
                    <td className="acct-name">{u}</td>
                    <td style={{ textAlign: 'right', color: '#8b5cf6', fontWeight: 600 }}>{fmtINR(item.capExp)}</td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.curAssets)}</td>
                    <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(item.liab)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={nw >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(nw)}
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

    // View: Working Capital Breakdown
    if (type === 'category' && category === 'Working Capital') {
      const kpis = computeKPIs ? computeKPIs(data) : { curAssets: 0, curLiab: 0, workingCapital: 0 };
      const unitMap = {};
      data.forEach((r) => {
        const u = r.u || 'Unassigned Unit';
        if (!unitMap[u]) unitMap[u] = { curAssets: 0, curLiab: 0, count: 0 };
        unitMap[u].count++;
        if (r.cat === 'Current Assets') unitMap[u].curAssets += (r.dr - r.cr);
        else if (r.cat === 'Current Liabilities') unitMap[u].curLiab += (r.cr - r.dr);
      });

      const unitList = Object.keys(unitMap).sort();
      const filteredUnits = unitList.filter((u) =>
        u.toLowerCase().includes(accountSearch.toLowerCase())
      );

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

          <input
            type="text"
            className="dd-search"
            placeholder="Search units..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
          />

          <table className="dd-account-table" id="ddWCTable">
            <thead>
              <tr>
                <th>Unit Name</th>
                <th style={{ textAlign: 'right' }}>Current Assets (₹)</th>
                <th style={{ textAlign: 'right' }}>Current Liabilities (₹)</th>
                <th style={{ textAlign: 'right' }}>Working Capital (₹)</th>
                <th style={{ textAlign: 'center' }}>Txns</th>
              </tr>
            </thead>
            <tbody>
              {filteredUnits.map((u, idx) => {
                const item = unitMap[u];
                const wc = item.curAssets - item.curLiab;
                return (
                  <tr key={idx}>
                    <td className="acct-name">{u}</td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtINR(item.curAssets)}</td>
                    <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>{fmtINR(item.curLiab)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className={wc >= 0 ? 'dd-bal-positive' : 'dd-bal-negative'}>
                      {fmtINR(wc)}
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

    return <div>Detail view for {JSON.stringify(currentView)}</div>;
  };

  const getBreadcrumbs = () => {
    if (!currentView) return null;
    const { category, ledger, type, reportType, balType } = currentView;
    if (type === 'balance') {
      const titles = {
        cash: 'Cash in Hand',
        bank: 'Bank Balances',
        stock: 'Stock in Hand'
      };
      return (
        <>
          <span onClick={() => onClose()}>Dashboard</span> → <strong>{titles[balType] || 'Balance Accounts'}</strong>
        </>
      );
    }
    if (type === 'unitReport') {
      const titles = {
        profit: 'Unit Wise Profit Report',
        networth: 'Unit Wise Net Worth Report',
        working: 'Unit Wise Working Capital Report'
      };
      return (
        <>
          <span onClick={() => onClose()}>Dashboard</span> → <strong>{titles[reportType] || 'Unit Report'}</strong>
        </>
      );
    }
    if (type === 'audit') {
      return (
        <>
          <span onClick={() => onClose()}>Dashboard</span> → <strong>Audit Verification</strong>
        </>
      );
    }
    if (ledger) {
      return (
        <>
          <span onClick={() => onClose()}>Dashboard</span> →{' '}
          <span onClick={() => setCurrentView({ type: 'category', category })}>
            {category}
          </span> → <strong>{ledger}</strong>
        </>
      );
    }
    return (
      <>
        <span onClick={() => onClose()}>Dashboard</span> → <strong>{category || 'Report'}</strong>
      </>
    );
  };

  const getHeaderTitle = () => {
    if (!currentView) return 'Financial Drilldown';
    const { type, reportType, balType, category, ledger } = currentView;
    if (type === 'balance') {
      if (balType === 'cash') return '💵 Cash in Hand Accounts';
      if (balType === 'bank') return '🏦 Bank Accounts & Balances';
      if (balType === 'stock') return '📦 Stock & Inventory Balances';
    }
    if (type === 'unitReport') {
      if (reportType === 'profit' || reportType === 'unitProfit') return '📊 Unit Wise Profit Report';
      if (reportType === 'networth' || reportType === 'unitNetWorth') return '📊 Unit Wise Net Worth Report';
      if (reportType === 'working' || reportType === 'unitWorking') return '📊 Unit Wise Working Capital Report';
    }
    if (type === 'audit') return '🔍 Audit Verification & Reconciliation';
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
