import React from 'react';
import { fmtINR } from '../utils/formatters';

export default function CashBankBalances({
  filteredData,
  cashSubHeads,
  bankLedgers,
  getBalTypeOB,
  openingBalances = [],
  closingStock = [],
  filterUnit = 'All',
  onOpenBalanceDrilldown
}) {
  const cashOBs = getBalTypeOB('cash');
  const bankOBs = getBalTypeOB('bank');
  const stockOBs = getBalTypeOB('stock');

  const totalCashOB = cashOBs.reduce((acc, ob) => acc + ((ob.obDr || 0) - (ob.obCr || 0)), 0);
  const totalBankOB = bankOBs.reduce((acc, ob) => acc + ((ob.obDr || 0) - (ob.obCr || 0)), 0);
  const totalStockOB = stockOBs.reduce((acc, ob) => acc + ((ob.obDr || 0) - (ob.obCr || 0)), 0);

  const relevantClosingStock = (closingStock || []).filter(cs => {
    if (!filterUnit || filterUnit === 'All') return true;
    return cs.u === filterUnit;
  });
  const totalClosingStockValue = relevantClosingStock.reduce((acc, cs) => acc + (cs.value || 0), 0);

  // 1. CASH IN HAND
  const cashAccounts = {};
  filteredData.forEach((r) => {
    if (cashSubHeads.includes(r.sh) || r.mh.toLowerCase() === 'cash-in-hand') {
      const key = r.lg || 'Cash';
      if (!cashAccounts[key]) cashAccounts[key] = { dr: 0, cr: 0 };
      cashAccounts[key].dr += r.dr;
      cashAccounts[key].cr += r.cr;
    }
  });
  cashOBs.forEach((ob) => {
    const key = ob.lg || 'Cash';
    if (!cashAccounts[key]) cashAccounts[key] = { dr: 0, cr: 0 };
    cashAccounts[key].dr += ob.obDr || 0;
    cashAccounts[key].cr += ob.obCr || 0;
  });
  let totalCash = 0;
  Object.values(cashAccounts).forEach((a) => (totalCash += a.dr - a.cr));
  const cashNames = Object.keys(cashAccounts).sort();

  // 2. BANK BALANCE
  const bankAccounts = {};
  filteredData.forEach((r) => {
    if (
      bankLedgers.includes(r.lg) ||
      r.sh.toLowerCase().includes('bank') ||
      r.mh.toLowerCase() === 'bank accounts'
    ) {
      const key = r.lg || 'Bank';
      if (!bankAccounts[key]) bankAccounts[key] = { dr: 0, cr: 0 };
      bankAccounts[key].dr += r.dr;
      bankAccounts[key].cr += r.cr;
    }
  });
  bankOBs.forEach((ob) => {
    const key = ob.lg || 'Bank';
    if (!bankAccounts[key]) bankAccounts[key] = { dr: 0, cr: 0 };
    bankAccounts[key].dr += ob.obDr || 0;
    bankAccounts[key].cr += ob.obCr || 0;
  });
  let totalBank = 0;
  Object.values(bankAccounts).forEach((a) => (totalBank += a.dr - a.cr));
  const bankNames = Object.keys(bankAccounts).sort();

  // 3. STOCK IN HAND
  const stockAccounts = {};
  filteredData.forEach((r) => {
    const mh = r.mh.toLowerCase();
    const sh = r.sh.toLowerCase();
    if (
      mh.includes('stock') ||
      sh.includes('stock') ||
      sh.includes('inventory') ||
      mh.includes('inventory')
    ) {
      const key = r.lg || 'Stock';
      if (!stockAccounts[key]) stockAccounts[key] = { dr: 0, cr: 0 };
      stockAccounts[key].dr += r.dr;
      stockAccounts[key].cr += r.cr;
    }
  });
  stockOBs.forEach((ob) => {
    const key = ob.lg || 'Stock';
    if (!stockAccounts[key]) stockAccounts[key] = { dr: 0, cr: 0 };
    stockAccounts[key].dr += ob.obDr || 0;
    stockAccounts[key].cr += ob.obCr || 0;
  });
  relevantClosingStock.forEach((cs) => {
    const key = cs.lg || 'Closing Stock';
    if (!stockAccounts[key]) stockAccounts[key] = { dr: 0, cr: 0 };
    stockAccounts[key].dr += cs.value || 0;
  });

  let totalStock = 0;
  Object.values(stockAccounts).forEach((a) => (totalStock += a.dr - a.cr));
  const effectiveStockValue = totalStock !== 0 ? totalStock : totalClosingStockValue;
  const stockNames = Object.keys(stockAccounts).sort();

  return (
    <>
      <div className="section-title">Cash &amp; Bank Balances</div>
      <div className="balance-row" id="balanceRow">
        {/* Cash in Hand */}
        <div
          className="balance-card"
          onClick={() => onOpenBalanceDrilldown('cash')}
        >
          <div className="bal-header">
            <div className="bal-icon">💵</div>
            <div>
              <div className="bal-title">Cash in Hand</div>
              <div className="bal-subtitle">
                {cashNames.length} account{cashNames.length !== 1 ? 's' : ''}
              </div>
            </div>
          </div>
          <div className="bal-total">
            <div className="bal-total-label">Total Balance</div>
            <div className={`bal-total-value ${totalCash >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalCash)}
            </div>
            {totalCashOB !== 0 && (
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px', fontWeight: 500 }}>
                DGP Opening Bal: <span style={{ color: totalCashOB >= 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>{fmtINR(totalCashOB)}</span>
              </div>
            )}
          </div>
          {cashNames.length > 0 && (
            <div className="bal-accounts-preview">
              {cashNames.slice(0, 4).map((name) => {
                const bal = cashAccounts[name].dr - cashAccounts[name].cr;
                return (
                  <div key={name} className="bal-acct-row">
                    <span className="bal-acct-name">{name}</span>
                    <span className={`bal-acct-amt ${bal >= 0 ? 'pos' : 'neg'}`}>
                      {fmtINR(bal)}
                    </span>
                  </div>
                );
              })}
              {cashNames.length > 4 && (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '11px',
                    color: '#3b82f6',
                    marginTop: '4px'
                  }}
                >
                  +{cashNames.length - 4} more...
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bank Balance */}
        <div
          className="balance-card"
          onClick={() => onOpenBalanceDrilldown('bank')}
        >
          <div className="bal-header">
            <div className="bal-icon">🏦</div>
            <div>
              <div className="bal-title">Bank Balance</div>
              <div className="bal-subtitle">
                {bankNames.length} account{bankNames.length !== 1 ? 's' : ''}
              </div>
            </div>
          </div>
          <div className="bal-total">
            <div className="bal-total-label">Total Balance</div>
            <div className={`bal-total-value ${totalBank >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalBank)}
            </div>
            {totalBankOB !== 0 && (
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px', fontWeight: 500 }}>
                DGP Opening Bal: <span style={{ color: totalBankOB >= 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>{fmtINR(totalBankOB)}</span>
              </div>
            )}
          </div>
          {bankNames.length > 0 && (
            <div className="bal-accounts-preview">
              {bankNames.slice(0, 4).map((name) => {
                const bal = bankAccounts[name].dr - bankAccounts[name].cr;
                return (
                  <div key={name} className="bal-acct-row">
                    <span className="bal-acct-name">{name}</span>
                    <span className={`bal-acct-amt ${bal >= 0 ? 'pos' : 'neg'}`}>
                      {fmtINR(bal)}
                    </span>
                  </div>
                );
              })}
              {bankNames.length > 4 && (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '11px',
                    color: '#3b82f6',
                    marginTop: '4px'
                  }}
                >
                  +{bankNames.length - 4} more...
                </div>
              )}
            </div>
          )}
        </div>

        {/* Stock in Hand */}
        <div
          className="balance-card"
          onClick={() => onOpenBalanceDrilldown('stock')}
        >
          <div className="bal-header">
            <div className="bal-icon">📦</div>
            <div>
              <div className="bal-title">Stock in Hand</div>
              <div className="bal-subtitle">
                {stockNames.length > 0 ? `${stockNames.length} account${stockNames.length !== 1 ? 's' : ''}` : 'Inventory & Stock Items'}
              </div>
            </div>
          </div>
          {stockNames.length > 0 || effectiveStockValue > 0 ? (
            <>
              <div className="bal-total">
                <div className="bal-total-label">Total Value</div>
                <div className={`bal-total-value ${effectiveStockValue >= 0 ? 'pos' : 'neg'}`}>
                  {fmtINR(effectiveStockValue)}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', marginTop: '2px' }}>
                  {totalStockOB !== 0 && (
                    <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>
                      DGP Opening Bal: <span style={{ color: '#10b981', fontWeight: 600 }}>{fmtINR(totalStockOB)}</span>
                    </div>
                  )}
                  {totalClosingStockValue > 0 && (
                    <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>
                      DGP Closing Stock: <span style={{ color: '#3b82f6', fontWeight: 600 }}>{fmtINR(totalClosingStockValue)}</span>
                    </div>
                  )}
                </div>
              </div>
              {stockNames.length > 0 && (
                <div className="bal-accounts-preview">
                  {stockNames.slice(0, 4).map((name) => {
                    const bal = stockAccounts[name].dr - stockAccounts[name].cr;
                    return (
                      <div key={name} className="bal-acct-row">
                        <span className="bal-acct-name">{name}</span>
                        <span className={`bal-acct-amt ${bal >= 0 ? 'pos' : 'neg'}`}>
                          {fmtINR(bal)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="bal-total">
                <div className="bal-total-label">Total Value</div>
                <div className="bal-total-value" style={{ color: '#94a3b8' }}>
                  ₹0.00
                </div>
              </div>
              <div className="bal-na">No stock data in current selection</div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
