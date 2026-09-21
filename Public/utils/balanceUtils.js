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

  const cat  = (r.cat || '').toLowerCase();
  const sh   = (r.sh  || r.lGroup   || '').trim().toLowerCase();
  const mh   = (r.mh  || '').trim().toLowerCase();
  const lg   = (r.lg  || r.lName    || '').trim().toLowerCase();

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

export function isBankRecord(r, bankLedgers = []) {
  if (!r || isExpenseOrLiability(r)) return false;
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
    sh.includes('bank od') ||
    sh.includes('bank occ') ||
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

  const mh  = (r.mh  || r.mainGroup  || '').toLowerCase();
  const sh  = (r.sh  || r.stockGroup || r.lGroup || '').toLowerCase();
  const lg  = (r.lg  || r.itemName   || r.lName  || '').toLowerCase();
  const as  = (r.as  || r.assetSubType || '').toLowerCase();
  const at  = (r.at  || r.assetType  || '').toLowerCase();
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

export function filterBalanceData(data = [], type, bankLedgers = [], cashSubHeads = []) {
  if (!Array.isArray(data)) return [];
  if (type === 'cash') return data.filter(r => isCashRecord(r, cashSubHeads));
  if (type === 'bank') return data.filter(r => isBankRecord(r, bankLedgers));
  if (type === 'stock') return data.filter(isStockRecord);
  return [];
}

export function filterBalanceOB(effOB = [], type, bankLedgers = [], cashSubHeads = []) {
  if (!Array.isArray(effOB)) return [];
  if (type === 'cash') return effOB.filter(r => isCashRecord(r, cashSubHeads));
  if (type === 'bank') return effOB.filter(ob => isBankRecord(ob, bankLedgers));
  if (type === 'stock') return effOB.filter(isStockRecord);
  return [];
}

export function isDistrictExpenseRecord(r) {
  if (!r) return false;
  const c = (r.cat || '').toLowerCase().trim();
  const mh = (r.mh || r.mainGroup || '').toLowerCase().trim();
  const sh = (r.sh || r.lGroup || r.stockGroup || '').toLowerCase().trim();
  const lg = (r.lg || r.lName || r.name || '').toLowerCase().trim();
  const vt = (r.vt || r.vchType || '').toLowerCase().trim();
  const di = (r.di || r.narration || '').toLowerCase().trim();

  // Definite exclusion: Cash or Bank accounts
  if (
    mh.includes('bank') || sh.includes('bank') || lg.includes('bank') ||
    sh.includes('cash in hand') || sh.includes('cash-in-hand') ||
    lg === 'cash' || lg === 'cash in hand' || lg.startsWith('cash-') || lg.startsWith('cash ')
  ) {
    return false;
  }

  // Definite exclusion: Stock / Inventory
  if (sh.includes('stock') || lg.includes('stock-in-hand') || lg.includes('closing stock') || r.val !== undefined || r.value !== undefined) {
    return false;
  }

  // Definite exclusion: Capital funds / corpus
  if (sh.includes('capital fund') || sh.includes('corpus') || sh.includes('share capital')) {
    return false;
  }

  if (c === 'district expenditure') return true;

  const raw = `${c} ${mh} ${sh} ${lg} ${vt} ${di}`;
  const norm = raw.replace(/[\r\n\t._\-\/]/g, ' ').replace(/\s+/g, ' ').toLowerCase();

  return (
    norm.includes('district expenditure') || norm.includes('dist expenditure') ||
    norm.includes('district expense') || norm.includes('dist expense') ||
    norm.includes('district exp') || norm.includes('dist exp') ||
    norm.includes('distexp') ||
    norm.includes('district level') || norm.includes('dist level') ||
    norm.includes('district office') || norm.includes('dist office') ||
    norm.includes('district admin') || norm.includes('dist admin') ||
    norm.includes('district head') || norm.includes('dist head') ||
    norm.includes('district police') || norm.includes('dist police') ||
    norm.includes('district share') || norm.includes('dist share') ||
    norm.includes('district charge') || norm.includes('dist charge') ||
    norm.includes('district fee') || norm.includes('dist fee') ||
    norm.includes('district') ||
    /\bdist\b/i.test(sh) ||
    /\bdist\b/i.test(lg) ||
    /\bdist\b/i.test(vt) ||
    /\bdist\b/i.test(di)
  );
}
