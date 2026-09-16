/**
 * Universal balance utility functions to identify Cash, Bank, and Stock records
 * across cards, charts, summaries, and drilldown levels.
 */

export function isExpenseOrLiability(r) {
  if (!r) return false;
  const cat = (r.cat || '').toLowerCase();
  const lg = (r.lg || '').toLowerCase();
  const sh = (r.sh || '').toLowerCase();

  if (
    cat === 'revenue expenditure' ||
    cat === 'district expenditure' ||
    cat === 'current liabilities' ||
    cat === 'capital funds'
  ) {
    return true;
  }

  // Check common expense/charge/liability keywords that shouldn't be treated as cash/bank balance assets
  if (
    lg.includes('charge') ||
    lg.includes('fee') ||
    lg.includes('expense') ||
    lg.includes('bill') ||
    lg.includes('fund') ||
    lg.includes('tax') ||
    lg.includes('salary') ||
    lg.includes('wages') ||
    lg.includes('interest paid') ||
    sh.includes('indirect expense') ||
    sh.includes('direct expense') ||
    sh.includes('operating expense')
  ) {
    return true;
  }

  return false;
}

export function isCashRecord(r) {
  if (!r || isExpenseOrLiability(r)) return false;
  const sh = (r.sh || r.lGroup || '').trim().toLowerCase();

  // Strictly check that Sub Head is Cash in hand / Cash-in-hand / Cash
  return (
    sh === 'cash in hand' ||
    sh === 'cash-in-hand' ||
    sh === 'cash' ||
    sh.includes('cash in hand') ||
    sh.includes('cash-in-hand')
  );
}

export function isBankRecord(r, bankLedgers = []) {
  if (!r || isExpenseOrLiability(r)) return false;
  const sh = (r.sh || r.lGroup || '').trim().toLowerCase();
  const lg = r.lg || r.lName;

  if (Array.isArray(bankLedgers) && bankLedgers.length > 0 && bankLedgers.includes(lg)) {
    return true;
  }

  // Strictly check that Sub Head is Bank Accounts / Bank Account / Bank OD / Bank OCC
  return (
    sh === 'bank accounts' ||
    sh === 'bank account' ||
    sh.includes('bank account') ||
    sh.includes('bank accounts') ||
    sh.includes('bank od') ||
    sh.includes('bank occ')
  );
}

export function isStockRecord(r) {
  if (!r || isExpenseOrLiability(r)) return false;

  // Direct stock object check (closing stock items with val/qty/opVal)
  if (r.val !== undefined || r.value !== undefined || r.qty !== undefined || r.opVal !== undefined) {
    return true;
  }

  // Exclude explicit Cash & Bank ledgers from stock
  if (isCashRecord(r) || isBankRecord(r)) return false;

  const mh = (r.mh || r.mainGroup || '').toLowerCase();
  const sh = (r.sh || r.stockGroup || r.lGroup || '').toLowerCase();
  const lg = (r.lg || r.itemName || r.lName || '').toLowerCase();
  const as = (r.as || r.assetSubType || '').toLowerCase();
  const at = (r.at || r.assetType || '').toLowerCase();
  const cat = (r.cat || '').toLowerCase();

  const stockKeywords = [
    'stock-in-hand', 'stock in hand', 'closing stock', 'opening stock', 'stock', 'inventory',
    'diesel', 'petrol', 'hsd', 'ms', 'speed', 'lubricant', 'oil',
    'atp cpc', '5% products', '0% products', '12% products', '18% products',
    '28% products', '40% products'
  ];

  return stockKeywords.some(s =>
    mh.includes(s) ||
    sh.includes(s) ||
    lg.includes(s) ||
    as.includes(s) ||
    at.includes(s) ||
    cat.includes(s)
  );
}

export function isUnitMatch(recordUnit, filterUnit) {
  if (!filterUnit || filterUnit === 'All') return true;
  if (!recordUnit) return true;
  const rU = String(recordUnit).trim().toLowerCase();
  const fU = String(filterUnit).trim().toLowerCase();
  if (rU === fU) return true;

  // Strip financial year patterns like 2025-26, 2024-25, 2025, etc.
  const rClean = rU.replace(/20\d{2}-\d{2,4}|20\d{2}/g, '').trim();
  const fClean = fU.replace(/20\d{2}-\d{2,4}|20\d{2}/g, '').trim();

  if (rClean && fClean && (rClean === fClean || rU.includes(fClean) || fU.includes(rClean))) {
    return true;
  }
  return false;
}

export function isAssetMatch(record, filterAsset) {
  if (!filterAsset || filterAsset === 'All') return true;
  if (!record) return false;
  const rAs = (record.as || record.at || record.u || record.c || '').trim();
  if (!rAs) return false;
  if (filterAsset.toLowerCase() === 'general' && rAs.toLowerCase() !== 'general') {
    return false;
  }
  return isUnitMatch(rAs, filterAsset);
}

export function filterBalanceData(data = [], type, bankLedgers = []) {
  if (!Array.isArray(data)) return [];
  if (type === 'cash') return data.filter(isCashRecord);
  if (type === 'bank') return data.filter(r => isBankRecord(r, bankLedgers));
  if (type === 'stock') return data.filter(isStockRecord);
  return [];
}

export function filterBalanceOB(effOB = [], type, bankLedgers = []) {
  if (!Array.isArray(effOB)) return [];
  if (type === 'cash') return effOB.filter(isCashRecord);
  if (type === 'bank') return effOB.filter(ob => isBankRecord(ob, bankLedgers));
  if (type === 'stock') return effOB.filter(isStockRecord);
  return [];
}
