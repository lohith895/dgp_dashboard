import React from 'react';
import { fmtINR, fmtINRShort } from '../utils/formatters';

export default function FinancialCards({ kpis, onOpenDrilldown }) {
  const netProfitBefore = kpis.netProfitBeforeDist !== undefined ? kpis.netProfitBeforeDist : (kpis.revIncome + (kpis.closingStockVal || 0) - (kpis.openingStockVal || 0) - kpis.revExp);
  const netProfitWith = kpis.netProfitWithDist !== undefined ? kpis.netProfitWithDist : (kpis.revIncome + (kpis.closingStockVal || 0) - (kpis.openingStockVal || 0) - kpis.revExp - kpis.distExp);
  
  const totalIncome = (kpis.revIncome || 0) + (kpis.closingStockVal || 0);
  const profitBeforePct = totalIncome ? ((netProfitBefore / totalIncome) * 100).toFixed(1) + '%' : '—';
  const profitWithPct = totalIncome ? ((netProfitWith / totalIncome) * 100).toFixed(1) + '%' : '—';
  const curAssetsVal = kpis.curAssetsWithStock !== undefined ? kpis.curAssetsWithStock : ((kpis.curAssets || 0) + (kpis.closingStockVal || 0));
  const nwPctBase = kpis.capExp + Math.abs(curAssetsVal) + Math.abs(kpis.curLiab || 0) + (kpis.capFunds || 0);
  const nwPct = nwPctBase ? ((kpis.netWorth / nwPctBase) * 100).toFixed(1) + '%' : '—';
  const wcPctBase = Math.abs(curAssetsVal) + Math.abs(kpis.curLiab);
  const wcPct = Math.abs(wcPctBase)
    ? ((kpis.workingCapital / wcPctBase) * 100).toFixed(1) + '%'
    : '—';

  const getValueClass = (val) => {
    if (val < 0) return 'comp-val neg';
    if (val > 0) return 'comp-val pos';
    return 'comp-val';
  };

  const getResultClass = (val) => {
    if (val < 0) return 'res-val neg';
    if (val > 0) return 'res-val pos';
    return 'res-val';
  };

  const getPctClass = (val) => {
    if (val > 0) return 'res-pct pos';
    if (val < 0) return 'res-pct neg';
    return 'res-pct';
  };

  return (
    <div className="stmt-row">
      {/* Income & Expenditure Card */}
      <div
        className="stmt-card profit-card"
        onClick={() => onOpenDrilldown('Net Profit')}
        title="Click for Net Profit Breakdown"
      >
        <div className="stmt-title">Income &amp; Expenditure</div>
        <div className="stmt-comp-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px 8px', marginBottom: '14px' }}>
          {/* Row 1 */}
          <div className="stmt-comp" style={{ textAlign: 'left' }}>
            <div className="comp-label">Revenue Income</div>
            <div className="comp-val pos" style={{ color: '#059669', fontSize: '15px', fontWeight: 700, textDecorationColor: 'rgba(5, 150, 105, 0.4)' }} title={fmtINR(kpis.revIncome)}>
              {fmtINRShort(kpis.revIncome)}
            </div>
          </div>

          <div></div>

          <div className="stmt-comp" style={{ textAlign: 'right' }}>
            <div className="comp-label">Revenue Expenditure</div>
            <div className="comp-val neg" style={{ color: '#dc2626', fontSize: '15px', fontWeight: 700, textDecorationColor: 'rgba(220, 38, 38, 0.4)' }} title={fmtINR(kpis.revExp)}>
              {fmtINRShort(kpis.revExp)}
            </div>
          </div>

          {/* Row 2 */}
          <div className="stmt-comp" style={{ textAlign: 'left' }}>
            <div className="comp-label">Closing Stock</div>
            <div className="comp-val pos" style={{ color: '#059669', fontSize: '15px', fontWeight: 700, textDecorationColor: 'rgba(5, 150, 105, 0.4)' }} title={fmtINR(kpis.closingStockVal || 0)}>
              {fmtINRShort(kpis.closingStockVal || 0)}
            </div>
          </div>

          <div className="stmt-comp" style={{ textAlign: 'center' }}>
            <div className="comp-label">Opening Stock</div>
            <div className="comp-val neg" style={{ color: '#dc2626', fontSize: '15px', fontWeight: 700, textDecorationColor: 'rgba(220, 38, 38, 0.4)' }} title={fmtINR(kpis.openingStockVal || 0)}>
              {fmtINRShort(kpis.openingStockVal || 0)}
            </div>
          </div>

          <div className="stmt-comp" style={{ textAlign: 'right' }}>
            <div className="comp-label">Dist. Expenditure</div>
            <div className="comp-val neg" style={{ color: '#dc2626', fontSize: '15px', fontWeight: 700, textDecorationColor: 'rgba(220, 38, 38, 0.4)' }} title={fmtINR(kpis.distExp)}>
              {fmtINRShort(kpis.distExp)}
            </div>
          </div>
        </div>

        <div className="stmt-result-split" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', paddingTop: '12px', borderTop: '1px dashed #cbd5e1', marginTop: 'auto' }}>
          <div className="stmt-result-item" style={{ textAlign: 'left' }}>
            <div className="res-label" style={{ fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', lineHeight: '1.2', marginBottom: '4px' }}>
              NET PROFIT (DIST EXP)
            </div>
            <div className={getResultClass(netProfitBefore)} style={{ fontSize: '18px', fontWeight: 800 }} title={fmtINR(netProfitBefore)}>
              {fmtINRShort(netProfitBefore)}
            </div>
            <div className={getPctClass(netProfitBefore)}>{profitBeforePct}</div>
          </div>
          <div className="stmt-result-item" style={{ textAlign: 'right' }}>
            <div className="res-label" style={{ fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', lineHeight: '1.2', marginBottom: '4px' }}>
              NET PROFIT
            </div>
            <div className={getResultClass(netProfitWith)} style={{ fontSize: '18px', fontWeight: 800 }} title={fmtINR(netProfitWith)}>
              {fmtINRShort(netProfitWith)}
            </div>
            <div className={getPctClass(netProfitWith)}>{profitWithPct}</div>
          </div>
        </div>
      </div>

      {/* Net Worth Card */}
      <div
        className="stmt-card networth-card"
        onClick={() => onOpenDrilldown('Net Worth')}
        title="Click for Net Worth Breakdown"
      >
        <div className="stmt-title">Net Worth</div>
        <div
          className="stmt-comp-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '12px 16px',
            marginBottom: '14px'
          }}
        >
          {/* Top Left: Capital Fund (purple) */}
          <div className="stmt-comp" style={{ textAlign: 'left' }}>
            <div className="comp-label">Capital Fund</div>
            <div
              className="comp-val"
              style={{
                color: '#8b5cf6',
                fontSize: '15px',
                fontWeight: 700,
                textDecorationColor: 'rgba(139, 92, 246, 0.4)'
              }}
              title={fmtINR(kpis.capFunds)}
            >
              {fmtINRShort(kpis.capFunds)}
            </div>
          </div>

          {/* Top Right: Fixed Assets (green if pos, red if neg) */}
          <div className="stmt-comp" style={{ textAlign: 'right' }}>
            <div className="comp-label">Fixed Assets</div>
            <div
              className={`comp-val ${kpis.capExp >= 0 ? 'pos' : 'neg'}`}
              style={{
                color: kpis.capExp >= 0 ? '#059669' : '#dc2626',
                fontSize: '15px',
                fontWeight: 700,
                textDecorationColor:
                  kpis.capExp >= 0 ? 'rgba(5, 150, 105, 0.4)' : 'rgba(220, 38, 38, 0.4)'
              }}
              title={fmtINR(kpis.capExp)}
            >
              {fmtINRShort(kpis.capExp)}
            </div>
          </div>

          {/* Bottom Left: Other Liabilities (green) */}
          <div className="stmt-comp" style={{ textAlign: 'left' }}>
            <div className="comp-label">Other Liabilities</div>
            <div
              className="comp-val pos"
              style={{
                color: '#059669',
                fontSize: '15px',
                fontWeight: 700,
                textDecorationColor: 'rgba(5, 150, 105, 0.4)'
              }}
              title={fmtINR(kpis.curLiab)}
            >
              {fmtINRShort(kpis.curLiab)}
            </div>
          </div>

          {/* Bottom Right: Current Assets (Current Assets + Closing Stock Value, green) */}
          <div className="stmt-comp" style={{ textAlign: 'right' }}>
            <div className="comp-label">Current Assets</div>
            <div
              className="comp-val pos"
              style={{
                color: '#059669',
                fontSize: '15px',
                fontWeight: 700,
                textDecorationColor: 'rgba(5, 150, 105, 0.4)'
              }}
              title={fmtINR(curAssetsVal)}
            >
              {fmtINRShort(curAssetsVal)}
            </div>
          </div>
        </div>

        <div className="stmt-result">
          <div className="res-label">Net Worth</div>
          <div className={getResultClass(kpis.netWorth)} title={fmtINR(kpis.netWorth)}>
            {fmtINRShort(kpis.netWorth)}
          </div>
          <div className={getPctClass(kpis.netWorth)}>{nwPct}</div>
        </div>
      </div>

      {/* Working Capital Card */}
      <div
        className="stmt-card working-card"
        onClick={() => onOpenDrilldown('Working Capital')}
        title="Click for Working Capital Breakdown"
      >
        <div className="stmt-title">Working Capital</div>
        <div className="stmt-components">
          <div className="stmt-comp">
            <div className="comp-label">Current Assets</div>
            <div className={getValueClass(kpis.curAssets)} title={fmtINR(kpis.curAssets)}>
              {fmtINRShort(kpis.curAssets)}
            </div>
          </div>

          <div className="stmt-comp">
            <div className="comp-label">Current Liabilities</div>
            <div className={getValueClass(kpis.curLiab)} title={fmtINR(kpis.curLiab)}>
              {fmtINRShort(kpis.curLiab)}
            </div>
          </div>
        </div>

        <div className="stmt-result">
          <div className="res-label">Working Capital</div>
          <div className={getResultClass(kpis.workingCapital)} title={fmtINR(kpis.workingCapital)}>
            {fmtINRShort(kpis.workingCapital)}
          </div>
          <div className={getPctClass(kpis.workingCapital)}>{wcPct}</div>
        </div>
      </div>
    </div>
  );
}
