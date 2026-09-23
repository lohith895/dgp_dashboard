import React, { useState, useEffect } from 'react';
import { fmtINR } from '../utils/formatters';
import { filterBalanceData, isUnitMatch } from '../utils/balanceUtils';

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
    const uName = (cs.u || cs.unitName || cs.c || '').trim();
    if (!isUnitMatch(uName, filterUnit)) return false;
    if (filterActivity && filterActivity !== 'All') {
      const act = (cs.as || cs.at || cs.assetType || '').trim().toLowerCase();
      if (act && act !== filterActivity.trim().toLowerCase()) return false;
    }
    return true;
  });
  const totalClosingStockValue = relevantClosingStock.reduce((acc, cs) => acc + (cs.val !== undefined ? cs.val : (cs.value || 0)), 0);
  const totalClosingStockOB = relevantClosingStock.reduce((acc, cs) => acc + (cs.opVal || 0), 0);
  const effectiveStockOB = relevantClosingStock.length > 0 && totalClosingStockOB !== 0 ? totalClosingStockOB : (totalStockOB !== 0 ? totalStockOB : totalClosingStockOB);

  // 1. CASH IN HAND
  const cashTxns = filterBalanceData(filteredData, 'cash', [], cashSubHeads);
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

  // 2B. BANK OD (Overdraft / Cash Credit)
  const [manualODMap, setManualODMap] = useState(() => {
    try {
      const saved = localStorage.getItem('dgp_manual_unit_od_balances');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  useEffect(() => {
    const handleUpdate = () => {
      try {
        const saved = localStorage.getItem('dgp_manual_unit_od_balances');
        setManualODMap(saved ? JSON.parse(saved) : {});
      } catch (e) {}
    };
    window.addEventListener('dgp_od_balances_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('dgp_od_balances_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const bankODOBs = getBalTypeOB('bankod');
  const tallyBankODOB = bankODOBs.reduce((acc, ob) => acc + ((ob.obDr || 0) - (ob.obCr || 0)), 0);
  const bankODTxns = filterBalanceData(filteredData, 'bankod');
  const bankODAccounts = {};
  bankODTxns.forEach((r) => {
    const key = r.lg || 'Bank OD';
    if (!bankODAccounts[key]) bankODAccounts[key] = { dr: 0, cr: 0 };
    bankODAccounts[key].dr += r.dr;
    bankODAccounts[key].cr += r.cr;
  });
  bankODOBs.forEach((ob) => {
    const key = ob.lg || 'Bank OD';
    if (!bankODAccounts[key]) bankODAccounts[key] = { dr: 0, cr: 0 };
    bankODAccounts[key].dr += ob.obDr || 0;
    bankODAccounts[key].cr += ob.obCr || 0;
  });
  let tallyBankOD = 0;
  Object.values(bankODAccounts).forEach((a) => (tallyBankOD += a.dr - a.cr));

  let totalManualOD = 0;
  let hasManualOD = false;
  Object.entries(manualODMap).forEach(([uName, val]) => {
    if (filterUnit === 'All' || isUnitMatch(uName, filterUnit)) {
      if (val !== undefined && val !== '') {
        const parsed = parseFloat(val) || 0;
        totalManualOD += parsed;
        hasManualOD = true;
      }
    }
  });

  const totalBankODOB = hasManualOD ? totalManualOD : tallyBankODOB;
  const netBankODTxns = bankODTxns.reduce((acc, r) => acc + (r.dr - r.cr), 0);
  const totalBankOD = totalBankODOB + netBankODTxns;
  const bankODNames = Object.keys(bankODAccounts).sort();

  // 3. STOCK IN HAND (Available stock is positive, Deficit is negative)
  const stockTxns = filterBalanceData(filteredData, 'stock');
  const stockAccounts = {};

  if (relevantClosingStock.length > 0) {
    relevantClosingStock.forEach((cs) => {
      const key = cs.lg || 'Closing Stock';
      if (!stockAccounts[key]) stockAccounts[key] = { dr: 0, cr: 0 };
      const stockVal = cs.val !== undefined ? cs.val : (cs.value || 0);
      stockAccounts[key].dr += stockVal;
    });
  } else {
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
  }

  let totalStock = 0;
  Object.values(stockAccounts).forEach((a) => (totalStock += a.dr - a.cr));
  const effectiveStockValue = relevantClosingStock.length > 0 ? totalClosingStockValue : totalStock;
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
            <div className="bal-title">Cash in Hand</div>
          </div>
          <div className="bal-ob-top">
            <span className="bal-ob-label">Opening Balance:</span>{' '}
            <span className={`bal-ob-val ${totalCashOB >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalCashOB)}
            </span>
          </div>
          <div className="bal-closing-section">
            <div className="bal-closing-heading">Closing Balance</div>
            <div className={`bal-closing-val ${totalCash >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalCash)}
            </div>
          </div>
        </div>

        {/* Bank Balance */}
        <div
          className="balance-card"
          onClick={() => onOpenBalanceDrilldown('bank')}
        >
          <div className="bal-header">
            <div className="bal-icon">🏦</div>
            <div className="bal-title">Bank Balance</div>
          </div>
          <div className="bal-ob-top">
            <span className="bal-ob-label">Opening Balance:</span>{' '}
            <span className={`bal-ob-val ${totalBankOB >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalBankOB)}
            </span>
          </div>
          <div className="bal-closing-section">
            <div className="bal-closing-heading">Closing Balance</div>
            <div className={`bal-closing-val ${totalBank >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalBank)}
            </div>
          </div>
        </div>

        {/* Bank OD */}
        <div
          className="balance-card"
          onClick={() => onOpenBalanceDrilldown('bankod')}
        >
          <div className="bal-header">
            <div className="bal-icon">💳</div>
            <div className="bal-title">Bank OD</div>
          </div>
          <div className="bal-ob-top">
            <span className="bal-ob-label">Opening Balance:</span>{' '}
            <span className={`bal-ob-val ${totalBankODOB >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalBankODOB)}
            </span>
          </div>
          <div className="bal-closing-section">
            <div className="bal-closing-heading">Closing Balance</div>
            <div className={`bal-closing-val ${totalBankOD >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(totalBankOD)}
            </div>
          </div>
        </div>

        {/* Stock in Hand */}
        <div
          className="balance-card"
          onClick={() => onOpenBalanceDrilldown('stock')}
        >
          <div className="bal-header">
            <div className="bal-icon">📦</div>
            <div className="bal-title">Stock in Hand</div>
          </div>
          <div className="bal-ob-top">
            <span className="bal-ob-label">Opening Stock:</span>{' '}
            <span className={`bal-ob-val ${effectiveStockOB >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(effectiveStockOB)}
            </span>
          </div>
          <div className="bal-closing-section">
            <div className="bal-closing-heading">Stock Value</div>
            <div className={`bal-closing-val ${effectiveStockValue >= 0 ? 'pos' : 'neg'}`}>
              {fmtINR(effectiveStockValue)}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
