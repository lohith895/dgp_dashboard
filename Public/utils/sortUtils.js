/**
 * Utility functions for robust, crash-free sorting across the dashboard.
 */

/**
 * Safely parses a date string or value into a comparable timestamp/number.
 * Handles formats: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, ISO strings, Date objects, numbers.
 */
export function parseSortableDate(val) {
  if (val == null || val === '') return -Infinity;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;

  const str = String(val).trim();
  if (!str) return -Infinity;

  // YYYY-MM-DD or YYYY/MM/DD
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(str)) {
    const t = Date.parse(str);
    if (!isNaN(t)) return t;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d.getTime();
  }

  // Fallback to standard Date.parse
  const parsed = Date.parse(str);
  return isNaN(parsed) ? -Infinity : parsed;
}

/**
 * Robust comparative function for sorting values (numbers, dates, strings, nulls/undefined).
 * Always returns -1, 0, or 1 (never NaN).
 *
 * @param {*} va First value
 * @param {*} vb Second value
 * @param {boolean} asc True for ascending, false for descending
 * @param {boolean} isNumeric Force numeric comparison
 * @param {boolean} isDate Force date comparison
 */
export function compareValues(va, vb, asc = true, isNumeric = false, isDate = false) {
  // Handle undefined/null/empty
  const aEmpty = va == null || va === '' || (typeof va === 'number' && isNaN(va));
  const bEmpty = vb == null || vb === '' || (typeof vb === 'number' && isNaN(vb));

  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1; // Empty values placed at the end
  if (bEmpty) return -1;

  let res = 0;

  if (isDate) {
    const da = parseSortableDate(va);
    const db = parseSortableDate(vb);
    res = da < db ? -1 : da > db ? 1 : 0;
  } else if (isNumeric || typeof va === 'number' || typeof vb === 'number') {
    const na = Number(va);
    const nb = Number(vb);
    if (isNaN(na) && isNaN(nb)) res = 0;
    else if (isNaN(na)) res = 1;
    else if (isNaN(nb)) res = -1;
    else res = na < nb ? -1 : na > nb ? 1 : 0;
  } else {
    // String natural comparison
    const sa = String(va);
    const sb = String(vb);
    res = sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
  }

  return asc ? res : -res;
}

/**
 * Sorts an array of objects safely.
 */
export function safeSort(arr, sortCol, asc = true, numericCols = [], dateCols = []) {
  if (!Array.isArray(arr) || !sortCol) return arr || [];
  const isNum = numericCols.includes(sortCol);
  const isDate = dateCols.includes(sortCol);
  return [...arr].sort((a, b) => compareValues(a[sortCol], b[sortCol], asc, isNum, isDate));
}
