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
  const mh = (r.mh || '').toLowerCase();
  const sh = (r.sh || '').toLowerCase();
  const lg = (r.lg || '').toLowerCase();

  return (
    mh.includes('cash') ||
    sh.includes('cash') ||
    lg.includes('cash')
  );
}

export function isBankRecord(r, bankLedgers = []) {
  if (!r || isExpenseOrLiability(r)) return false;
  const mh = (r.mh || '').toLowerCase();
  const sh = (r.sh || '').toLowerCase();
  const lg = (r.lg || '').toLowerCase();

  if (Array.isArray(bankLedgers) && bankLedgers.includes(r.lg)) {
    return true;
  }

  const bankKeywords = [
    'sbi', 'icici', 'hdfc', 'axis', 'pnb', 'canara', 'bob', 'kotak',
    'union bank', 'indian bank', 'bank of baroda', 'state bank', 'bank'
  ];

  return (
    mh.includes('bank') ||
    sh.includes('bank') ||
    bankKeywords.some(b => lg.includes(b) || sh.includes(b))
  );
}

export function isStockRecord(r) {
  if (!r) return false;
  const mh = (r.mh || '').toLowerCase();
  const sh = (r.sh || '').toLowerCase();
  const lg = (r.lg || '').toLowerCase();
  const as = (r.as || '').toLowerCase();
  const at = (r.at || '').toLowerCase();
  const cat = (r.cat || '').toLowerCase();

  const stockKeywords = [
    'stock', 'inventory', 'diesel', 'petrol', 'hsd', 'ms', 'speed', 'lubricant', 'oil'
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
