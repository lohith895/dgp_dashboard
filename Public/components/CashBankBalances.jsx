import React from 'react';
import { fmtINR } from '../utils/formatters';
import { filterBalanceData } from '../utils/balanceUtils';

export default function CashBankBalances({
  filteredData,
  cashSubHeads,
  bankLedgers,
  getBalTypeOB,
  openingBalances = [],
  closingStock = [],
  filterUnit = 'All',
  filterActivity = 'All',
  onOpenBalanceDrilldown
}) {
  const cashOBs = getBalTypeOB('cash');
  const bankOBs = getBalTypeOB('bank');
  const stockOBs = getBalTypeOB('stock');

  const totalCashOB = cashOBs.reduce((acc, ob) => acc + ((ob.obDr || 0) - (ob.obCr || 0)), 0);
  const totalBankOB = bankOBs.reduce((acc, ob) => acc + ((ob.obDr || 0) - (ob.obCr || 0)), 0);
  const totalStockOB = stockOBs.reduce((acc, ob) => acc + ((ob.obDr || 0) - (ob.obCr || 0)), 0);

  const relevantClosingStock = (closingStock || []).filter(cs => {
    if (filterUnit && filterUnit !== 'All' && cs.u && cs.u.trim().toLowerCase() !== filterUnit.trim().toLowerCase()) return false;
    if (filterActivity && filterActivity !== 'All') {
      const act = (cs.as || cs.at || '').trim().toLowerCase();
      if (act && act !== filterActivity.trim().toLowerCase()) return false;
    }
    return true;
  });
  const totalClosingStockValue = relevantClosingStock.reduce((acc, cs) => acc + (cs.value || 0), 0);
  const totalClosingStockOB = relevantClosingStock.reduce((acc, cs) => acc + (cs.opVal || 0), 0);
  const effectiveStockOB = totalStockOB !== 0 ? totalStockOB : totalClosingStockOB;

  // 1. CASH IN HAND
  const cashTxns = filterBalanceData(filteredData, 'cash');
  const cashAccounts = {};
  cashTxns.forEach((r) => {
    const key = r.lg || 'Cash';
    if (!cashAccounts[key]) cashAccounts[key] = { dr: 0, cr: 0 };
    cashAccounts[key].dr += r.dr;
    cashAccounts[key].cr += r.cr;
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
  const bankTxns = filterBalanceData(filteredData, 'bank', bankLedgers);
  const bankAccounts = {};
  bankTxns.forEach((r) => {
    const key = r.lg || 'Bank';
    if (!bankAccounts[key]) bankAccounts[key] = { dr: 0, cr: 0 };
    bankAccounts[key].dr += r.dr;
    bankAccounts[key].cr += r.cr;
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
  const stockTxns = filterBalanceData(filteredData, 'stock');
  const stockAccounts = {};
  stockTxns.forEach((r) => {
    const key = r.lg || 'Stock';
    if (!stockAccounts[key]) stockAccounts[key] = { dr: 0, cr: 0 };
    stockAccounts[key].dr += r.dr;
    stockAccounts[key].cr += r.cr;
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
  const effectiveStockValue = totalClosingStockValue !== 0 ? totalClosingStockValue : totalStock;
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
            </div>
          </div>
          <div className="bal-total">
            <div className="bal-total-label">Closing Balance</div>
            <div className={`bal-total-value ${totalCash >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalCash)}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #f1f5f9' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Opening Balance</span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: totalCashOB >= 0 ? '#10b981' : '#ef4444' }}>{fmtINR(totalCashOB)}</span>
          </div>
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
            </div>
          </div>
          <div className="bal-total">
            <div className="bal-total-label">Closing Balance</div>
            <div className={`bal-total-value ${totalBank >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalBank)}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #f1f5f9' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Opening Balance</span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: totalBankOB >= 0 ? '#10b981' : '#ef4444' }}>{fmtINR(totalBankOB)}</span>
          </div>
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
            </div>
          </div>
          <div className="bal-total">
            <div className="bal-total-label">Closing Balance</div>
            <div className={`bal-total-value ${effectiveStockValue >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(effectiveStockValue)}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #f1f5f9' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Opening Balance</span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: effectiveStockOB >= 0 ? '#10b981' : '#ef4444' }}>{fmtINR(effectiveStockOB)}</span>
          </div>
        </div>
      </div>
    </>
  );
}
