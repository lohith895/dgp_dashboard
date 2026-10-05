/**
 * Universal balance utility functions to identify Cash, Bank, and Stock records
 * across cards, charts, summaries, and drilldown levels.
 */

export function isExpenseOrLiability(r) {
  if (!r) return false;
  const cat = (r.cat || '').toLowerCase().trim();
  const sh = (r.sh || r.lGroup || '').toLowerCase().trim();
  const lg = (r.lg || r.lName || r.name || '').toLowerCase().trim();

  // Definitive category-based exclusion
  if (
    cat === 'revenue expenditure' ||
    cat === 'district expenditure' ||
    cat === 'revenue income' ||
    cat === 'income' ||
    cat === 'sales' ||
    cat === 'indirect expenses' ||
    cat === 'direct expenses' ||
    cat === 'indirect incomes' ||
    cat === 'direct incomes' ||
    cat === 'current liabilities' ||
    cat === 'capital funds' ||
    cat.includes('expenditure') ||
    cat.includes('income') ||
    cat.includes('liability') ||
    cat.includes('liabilities')
  ) {
    return true;
  }

  // Sub-head level exclusion
  if (
    sh.includes('indirect expense') ||
    sh.includes('direct expense') ||
    sh.includes('operating expense') ||
    sh.includes('revenue expenditure') ||
    sh.includes('district expenditure') ||
    sh.includes('duties & taxes') ||
    sh.includes('sundry creditor') ||
    sh.includes('provisions') ||
    sh.includes('indirect income') ||
    sh.includes('direct income') ||
    sh.includes('sales account') ||
    sh.includes('sales income') ||
    sh.includes('interest received')
  ) {
    return true;
  }

  // Ledger name level exclusion for income / expense / charge accounts
  if (
    lg.includes('interest received') ||
    lg.includes('interest on') ||
    lg.includes('bank interest') ||
    lg.includes('interest a/c') ||
    lg.includes('bank charge') ||
    lg.includes('bank charges') ||
    lg.includes('service charge') ||
    lg.includes('audit fee') ||
    lg.includes('commission received') ||
    lg.includes('discount received') ||
    lg.includes('rent received')
  ) {
    return true;
  }

  return false;
}

export function isCashRecord(r, cashSubHeads = []) {
  if (!r) return false;

  const cat = (r.cat || '').toLowerCase();
  const sh = (r.sh || r.lGroup || '').trim().toLowerCase();
  const mh = (r.mh || '').trim().toLowerCase();
  const lg = (r.lg || r.lName || '').trim().toLowerCase();

  // If explicitly tagged as an expenditure/liability/income category, never treat as cash
  if (isExpenseOrLiability(r)) return false;

  // Server-confirmed cash sub-heads (from meta.cashSubHeads built in server.js)
  if (Array.isArray(cashSubHeads) && cashSubHeads.length > 0 && cashSubHeads.includes(r.sh || r.lGroup)) {
    return true;
  }

  // Check sub-head (primary signal)
  if (
    sh === 'cash in hand' || sh === 'cash-in-hand' || sh === 'cash' ||
    sh.includes('cash in hand') || sh.includes('cash-in-hand')
  ) return true;

  // Check main group (secondary signal — some setups put cash directly under main group)
  if (
    mh === 'cash in hand' || mh === 'cash-in-hand' ||
    mh.includes('cash in hand') || mh.includes('cash-in-hand')
  ) return true;

  // Check cat + ledger name (tertiary — cat=Current Assets and ledger name is clearly cash)
  if (
    (cat === 'current assets' || cat === '') &&
    (lg === 'cash' || lg === 'cash in hand' || lg === 'petty cash' ||
      lg.startsWith('cash -') || lg.startsWith('cash-'))
  ) return true;

  return false;
}

export function isBankODRecord(r, bankODLedgers = []) {
  if (!r) return false;
  const cat = (r.cat || '').toLowerCase().trim();
  const sh = (r.sh || r.lGroup || '').toLowerCase().trim();
  const lg = (r.lg || r.lName || r.name || '').toLowerCase().trim();
  const mh = (r.mh || r.mainGroup || '').toLowerCase().trim();

  // Exclude actual expenditure, income and charges
  if (
    cat.includes('expenditure') ||
    cat.includes('income') ||
    cat === 'revenue expenditure' ||
    cat === 'revenue income' ||
    cat === 'indirect expenses' ||
    cat === 'direct expenses' ||
    sh.includes('indirect expense') ||
    sh.includes('direct expense') ||
    sh.includes('revenue expenditure') ||
    sh.includes('operating expense') ||
    lg.includes('bank charge') ||
    lg.includes('bank charges') ||
    lg.includes('interest received') ||
    lg.includes('audit fee') ||
    lg.includes('commission received')
  ) {
    return false;
  }

  // Server-confirmed bank OD ledgers (from meta.bankODLedgers built in server.js)
  if (Array.isArray(bankODLedgers) && bankODLedgers.length > 0 && bankODLedgers.includes(r.lg || r.lName || r.name)) {
    return true;
  }

  // Pattern matching for OD / OCC / Overdraft accounts
  const isODPattern = (str) => {
    if (!str) return false;
    const s = str.toLowerCase().trim();
    return (
      s === 'bank od a/c' ||
      s === 'bank occ a/c' ||
      s === 'bank od' ||
      s === 'bank occ' ||
      s.includes('bank od') ||
      s.includes('bank occ') ||
      s.includes('overdraft') ||
      s.includes('bank overdraft') ||
      s.includes('cash credit') ||
      s.includes('od a/c') ||
      s.includes('occ a/c') ||
      s.includes('od ac') ||
      s.includes('occ ac') ||
      s.includes('od account') ||
      s.includes('occ account') ||
      s.includes('o.d. a/c') ||
      s.includes('o.c.c. a/c') ||
      s.includes('c/c a/c') ||
      s.includes('cc a/c') ||
      s.includes('cc limit') ||
      s.includes('od limit') ||
      s.includes('bank limit') ||
      s.includes('credit limit') ||
      s.includes('cash credit limit') ||
      /\b(od|occ)\b/i.test(s) ||
      (/\b(c\/c|cc)\b/i.test(s) && (s.includes('bank') || s.includes('loan') || s.includes('limit') || s.includes('a/c') || s.includes('ac')))
    );
  };

  return isODPattern(sh) || isODPattern(mh) || isODPattern(lg) || isODPattern(cat);
}

export function isBankRecord(r, bankLedgers = [], bankODLedgers = []) {
  if (!r || isExpenseOrLiability(r)) return false;
  if (isBankODRecord(r, bankODLedgers)) return false; // Handled separately under Bank OD
  const sh = (r.sh || r.lGroup || '').trim().toLowerCase();
  const lg = (r.lg || r.lName || '').trim();
  const lgLower = lg.toLowerCase();
  const mh = (r.mh || r.mainGroup || '').trim().toLowerCase();
  const cat = (r.cat || '').toLowerCase().trim();

  // Explicitly reject if it is an income/expense/charge/interest/received/fee ledger
  if (
    cat === 'revenue income' ||
    cat === 'revenue expenditure' ||
    cat.includes('income') ||
    cat.includes('expense') ||
    lgLower.includes('interest') ||
    lgLower.includes('received') ||
    lgLower.includes('charge') ||
    lgLower.includes('charges') ||
    lgLower.includes('commission') ||
    lgLower.includes('fee') ||
    lgLower.includes('tax') ||
    lgLower.includes('tds') ||
    lgLower.includes('gst')
  ) {
    return false;
  }

  // Server-confirmed bank ledgers (from meta.bankLedgers built in server.js)
  if (Array.isArray(bankLedgers) && bankLedgers.length > 0 && bankLedgers.includes(lg)) {
    return true;
  }

  // Exclude if it also matches as a cash record
  if (isCashRecord(r)) return false;

  return (
    sh === 'bank accounts' ||
    sh === 'bank account' ||
    sh.includes('bank account') ||
    sh.includes('bank accounts') ||
    sh === 'bank' ||
    mh === 'bank accounts' ||
    mh === 'bank account' ||
    (cat === 'current assets' && (
      lgLower.includes('bank') ||
      lgLower.includes('bnak') ||
      lgLower.startsWith('sbi ') ||
      lgLower.startsWith('hdfc ') ||
      lgLower.startsWith('icici ') ||
      lgLower.startsWith('axis ') ||
      lgLower.startsWith('canara ') ||
      lgLower.startsWith('pnb ') ||
      lgLower.startsWith('bob ') ||
      lgLower.startsWith('kotak ') ||
      lgLower.startsWith('union bank') ||
      lgLower.includes(' a/c') ||
      lgLower.includes(' ac ') ||
      lgLower.endsWith(' a/c')
    ))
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
  const rAs = (record.as || record.at || '').trim();
  if (!rAs) {
    return filterAsset.toLowerCase() === 'general' || filterAsset.toLowerCase() === 'all';
  }
  if (filterAsset.toLowerCase() === 'general' && rAs.toLowerCase() !== 'general') {
    return false;
  }
  return isUnitMatch(rAs, filterAsset);
}

export function filterBalanceData(data = [], type, bankLedgers = [], cashSubHeads = [], bankODLedgers = []) {
  if (!Array.isArray(data)) return [];
  if (type === 'cash') return data.filter(r => isCashRecord(r, cashSubHeads));
  if (type === 'bank') return data.filter(r => isBankRecord(r, bankLedgers, bankODLedgers));
  if (type === 'bankod' || type === 'bank_od' || type === 'od') return data.filter(r => isBankODRecord(r, bankODLedgers));
  if (type === 'stock') return data.filter(isStockRecord);
  return [];
}

export function filterBalanceOB(effOB = [], type, bankLedgers = [], cashSubHeads = [], bankODLedgers = []) {
  if (!Array.isArray(effOB)) return [];
  if (type === 'cash') return effOB.filter(r => isCashRecord(r, cashSubHeads));
  if (type === 'bank') return effOB.filter(ob => isBankRecord(ob, bankLedgers, bankODLedgers));
  if (type === 'bankod' || type === 'bank_od' || type === 'od') return effOB.filter(ob => isBankODRecord(ob, bankODLedgers));
  if (type === 'stock') return effOB.filter(isStockRecord);
  return [];
}

export function isDistrictExpenseRecord(r) {
  if (!r) return false;
  const c = (r.cat || '').toLowerCase().trim();
  const mh = (r.mh || r.mainGroup || r.mainHead || '').toLowerCase().trim();

  // Definite exclusion: Cash, Bank, Stock, Capital Funds in Main Head
  if (
    mh.includes('bank') || mh.includes('cash') || mh.includes('stock') ||
    mh.includes('capital fund') || mh.includes('corpus')
  ) {
    return false;
  }

  if (c === 'district expenditure' || c === 'dist expenditure') return true;

  // Check and depend on Main Head (mh) ONLY
  const mNorm = mh.replace(/[\r\n\t._\-\/]/g, ' ').replace(/\s+/g, ' ');

  return (
    mNorm.includes('district expenditure') || mNorm.includes('dist expenditure') ||
    mNorm.includes('district expense') || mNorm.includes('dist expense') ||
    mNorm.includes('district exp') || mNorm.includes('dist exp') ||
    mNorm.includes('distexp') ||
    mNorm.includes('district level') || mNorm.includes('dist level') ||
    mNorm.includes('district office') || mNorm.includes('dist office') ||
    mNorm.includes('district admin') || mNorm.includes('dist admin') ||
    mNorm.includes('district head') || mNorm.includes('dist head') ||
    mNorm.includes('district police') || mNorm.includes('dist police') ||
    mNorm.includes('district share') || mNorm.includes('dist share') ||
    mNorm.includes('district charge') || mNorm.includes('dist charge') ||
    mNorm.includes('district fee') || mNorm.includes('dist fee') ||
    mNorm.includes('district') ||
    /\bdist\b/i.test(mh)
  );
}
