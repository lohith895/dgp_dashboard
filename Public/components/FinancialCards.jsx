import React from 'react';
import { fmtINR, fmtINRShort } from '../utils/formatters';

export default function FinancialCards({ kpis, onOpenDrilldown }) {
  const profitPct = kpis.revIncome ? ((kpis.netProfit / kpis.revIncome) * 100).toFixed(1) + '%' : '—';
  const nwPctBase = kpis.capExp + Math.abs(kpis.curAssets) + kpis.capFunds;
  const nwPct = nwPctBase ? ((kpis.netWorth / nwPctBase) * 100).toFixed(1) + '%' : '—';
  const wcPctBase = kpis.curAssets + kpis.curLiab;
  const wcPct = Math.abs(wcPctBase)
    ? ((kpis.workingCapital / (Math.abs(kpis.curAssets) + Math.abs(kpis.curLiab))) * 100).toFixed(1) + '%'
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
        title="Click for breakdown"
      >
        <div className="stmt-title">Income &amp; Expenditure</div>
        <div className="stmt-components">
          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('Revenue Income');
            }}
          >
            <div className="comp-label">Revenue Income</div>
            <div className={getValueClass(kpis.revIncome)} title={fmtINR(kpis.revIncome)}>
              {fmtINRShort(kpis.revIncome)}
            </div>
          </div>

          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('Revenue Expenditure');
            }}
          >
            <div className="comp-label">Revenue Expenditure</div>
            <div className={getValueClass(kpis.revExp)} title={fmtINR(kpis.revExp)}>
              {fmtINRShort(kpis.revExp)}
            </div>
          </div>

          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('District Expenditure');
            }}
          >
            <div className="comp-label">Dist Expenditure</div>
            <div className={getValueClass(kpis.distExp)} title={fmtINR(kpis.distExp)}>
              {fmtINRShort(kpis.distExp)}
            </div>
          </div>
        </div>

        <div className="stmt-result">
          <div className="res-label">Net Profit</div>
          <div className={getResultClass(kpis.netProfit)} title={fmtINR(kpis.netProfit)}>
            {fmtINRShort(kpis.netProfit)}
          </div>
          <div className={getPctClass(kpis.netProfit)}>{profitPct}</div>
        </div>
      </div>

      {/* Net Worth Card */}
      <div
        className="stmt-card networth-card"
        onClick={() => onOpenDrilldown('Net Worth')}
        title="Click for breakdown"
      >
        <div className="stmt-title">Net Worth</div>
        <div className="stmt-components">
          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('Capital Expenditure');
            }}
          >
            <div className="comp-label">Capital Expenditure (Fixed Assets)</div>
            <div className={getValueClass(kpis.capExp)} title={fmtINR(kpis.capExp)}>
              {fmtINRShort(kpis.capExp)}
            </div>
          </div>

          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('Current Assets');
            }}
          >
            <div className="comp-label">Current Assets</div>
            <div className={getValueClass(kpis.curAssets)} title={fmtINR(kpis.curAssets)}>
              {fmtINRShort(kpis.curAssets)}
            </div>
          </div>

          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('Capital Funds');
            }}
          >
            <div className="comp-label">Liabilities</div>
            <div className={getValueClass(kpis.capFunds)} title={fmtINR(kpis.capFunds)}>
              {fmtINRShort(kpis.capFunds)}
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
        title="Click for breakdown"
      >
        <div className="stmt-title">Working Capital</div>
        <div className="stmt-components">
          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('Current Assets');
            }}
          >
            <div className="comp-label">Current Assets</div>
            <div className={getValueClass(kpis.curAssets)} title={fmtINR(kpis.curAssets)}>
              {fmtINRShort(kpis.curAssets)}
            </div>
          </div>

          <div
            className="stmt-comp"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDrilldown('Current Liabilities');
            }}
          >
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
