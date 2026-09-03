import React, { useState, useEffect } from 'react';
import { fmtINR, formatDate, escapeHtml } from '../utils/formatters';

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

    // View: Account Transactions
    if (type === 'transactions') {
      const txns = data.filter((r) => r.cat === category && r.sh === subHead && r.lg === ledger);
      txns.sort((a, b) => a.d.localeCompare(b.d));

      let obAmount = 0;
      const effOBTxn = getEffectiveOB();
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

      const effOBAccts = getEffectiveOB();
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

    // View: Net Profit Breakdown
    if (type === 'category' && category === 'Net Profit') {
      const kpis = computeKPIs(data);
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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '15px', marginTop: '15px' }}>
            <div style={{ overflowX: 'auto' }}>
              <h3
                style={{ fontSize: '14px', fontWeight: 700, color: '#059669', marginBottom: '10px', cursor: 'pointer' }}
                onClick={() => pushState({ type: 'category', category: 'Revenue Income' })}
              >
                Revenue Income →
              </h3>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <h3
                style={{ fontSize: '14px', fontWeight: 700, color: '#dc2626', marginBottom: '10px', cursor: 'pointer' }}
                onClick={() => pushState({ type: 'category', category: 'Revenue Expenditure' })}
              >
                Revenue Expenditure →
              </h3>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <h3
                style={{ fontSize: '14px', fontWeight: 700, color: '#e11d48', marginBottom: '10px', cursor: 'pointer' }}
                onClick={() => pushState({ type: 'category', category: 'District Expenditure' })}
              >
                Dist Expenditure →
              </h3>
            </div>
          </div>
        </div>
      );
    }

    // View: Net Worth Breakdown
    if (type === 'category' && category === 'Net Worth') {
      const kpis = computeKPIs(data);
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
        </div>
      );
    }

    // View: Working Capital Breakdown
    if (type === 'category' && category === 'Working Capital') {
      const kpis = computeKPIs(data);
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
        </div>
      );
    }

    return <div>Detail view for {JSON.stringify(currentView)}</div>;
  };

  const getBreadcrumbs = () => {
    if (!currentView) return null;
    const { category, ledger } = currentView;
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

  return (
    <div className="drilldown-overlay show" onClick={(e) => e.target.className.includes('drilldown-overlay') && onClose()}>
      <div className="drilldown-page">
        <div className="drilldown-header">
          <div>
            <h2>{currentView.ledger || currentView.category || 'Financial Drilldown'}</h2>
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
