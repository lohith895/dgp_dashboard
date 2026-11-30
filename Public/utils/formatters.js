export function fmtINR(n) {
  if (n == null || isNaN(n)) return "₹0.00";
  let neg = n < 0;
  n = Math.abs(n);
  let parts = n.toFixed(2).split('.');
  let intPart = parts[0];
  let dec = parts[1];
  let lastThree = intPart.substring(intPart.length - 3);
  let otherNums = intPart.substring(0, intPart.length - 3);
  if (otherNums !== '') lastThree = ',' + lastThree;
  let formatted = otherNums.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + lastThree;
  return (neg ? "-₹" : "₹") + formatted + "." + dec;
}

export function fmtINRShort(n) {
  if (n == null || isNaN(n)) return "₹0";
  let neg = n < 0;
  let abs = Math.abs(n);
  let s;
  if (abs >= 10000000) s = (abs / 10000000).toFixed(2) + " Cr";
  else if (abs >= 100000) s = (abs / 100000).toFixed(2) + " L";
  else if (abs >= 1000) s = (abs / 1000).toFixed(1) + " K";
  else s = abs.toFixed(0);
  return (neg ? "-₹" : "₹") + s;
}

export function formatDate(dStr) {
  if (!dStr) return '-';
  const parts = String(dStr).split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dStr;
}

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function cleanXmlEntities(s) {
  if (!s) return '';
  return String(s)
    .replace(/&amp;#\d+;?/gi, '')
    .replace(/&#\d+;?/gi, '')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/^[,\s•\-]+|[,\s•\-]+$/g, '')
    .trim();
}

export function cleanText(str) {
  if (!str) return '';
  return cleanXmlEntities(str);
}

export function cleanUom(uom) {
  if (!uom) return '';
  return cleanXmlEntities(uom)
    .replace(/quantity\s*,?\s*/gi, '')
    .replace(/qty\s*,?\s*/gi, '')
    .trim();
}

export function fmtQty(q, uom) {
  if (q == null || isNaN(q) || Number(q) === 0) return '-';
  const numStr = Number(q).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cleaned = cleanUom(uom);
  return cleaned ? `${numStr} ${cleaned}`.trim() : numStr;
}

export function fmtRate(r, uom) {
  if (r == null || isNaN(r) || Number(r) === 0) return '-';
  const formatted = fmtINR(r);
  const cleaned = cleanUom(uom);
  return cleaned ? `${formatted} / ${cleaned}` : formatted;
}
