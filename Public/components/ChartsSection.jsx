import React, { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import { fmtINR, fmtINRShort } from '../utils/formatters';

const bankSubHeads = ["Bank Accounts", "Gnt Sbi Bank Account"];

export default function ChartsSection({
  filteredData,
  chartPeriod,
  setChartPeriod,
  cashSubHeads
}) {
  const revExpRef = useRef(null);
  const cashFlowRef = useRef(null);
  const revPieRef = useRef(null);
  const expPieRef = useRef(null);

  const chartsRef = useRef({});

  useEffect(() => {
    if (!filteredData) return;

    const getDates = (data) => [...new Set(data.map((r) => r.d))].sort();

    const getWeekKey = (d) => {
      const dt = new Date(d);
      const jan1 = new Date(dt.getFullYear(), 0, 1);
      const week = Math.ceil(((dt - jan1) / 86400000 + jan1.getDay() + 1) / 7);
      return dt.getFullYear() + '-W' + String(week).padStart(2, '0');
    };

    const getMonthKey = (d) => d.substring(0, 7);

    const aggregateByPeriod = (data, dates, period) => {
      if (period === 'day') {
        return {
          keys: dates,
          labels: dates.map((d) => {
            let p = d.split('-');
            return p[2] + '/' + p[1];
          })
        };
      }
      const map = {};
      dates.forEach((d) => {
        let key = period === 'week' ? getWeekKey(d) : getMonthKey(d);
        if (!map[key]) map[key] = [];
        map[key].push(d);
      });
      const keys = Object.keys(map).sort();
      const labels = keys.map((k) => {
        if (period === 'week') return k;
        const parts = k.split('-');
        const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return monthNames[parseInt(parts[1])] + ' ' + parts[0].slice(2);
      });
      return { keys, labels, dateMap: map };
    };

    const sumByPeriod = (data, agg, filterFn, field) => {
      if (!agg.dateMap) {
        return agg.keys.map((d) =>
          data.filter((r) => r.d === d && filterFn(r)).reduce((s, r) => s + r[field], 0)
        );
      }
      return agg.keys.map((k) =>
        agg.dateMap[k].reduce(
          (s, d) =>
            s + data.filter((r) => r.d === d && filterFn(r)).reduce((s2, r) => s2 + r[field], 0),
          0
        )
      );
    };

    const dates = getDates(filteredData);
    const agg = aggregateByPeriod(filteredData, dates, chartPeriod);
    const labels = agg.labels;

    // 1. Revenue vs Expenditure
    const revByPeriod = sumByPeriod(filteredData, agg, (r) => r.cat === 'Revenue Income', 'cr');
    const expByPeriod = sumByPeriod(filteredData, agg, (r) => r.cat === 'Revenue Expenditure', 'dr');

    if (chartsRef.current.revExp) chartsRef.current.revExp.destroy();
    if (revExpRef.current) {
      chartsRef.current.revExp = new Chart(revExpRef.current, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Revenue Income', data: revByPeriod, backgroundColor: 'rgba(16,185,129,0.7)', borderColor: '#10b981', borderWidth: 1 },
            { label: 'Revenue Expenditure', data: expByPeriod, backgroundColor: 'rgba(239,68,68,0.7)', borderColor: '#ef4444', borderWidth: 1 }
          ]
        },
        options: {
          responsive: true,
          plugins: {
            legend: { position: 'bottom' },
            tooltip: { callbacks: { label: (ctx) => ctx.dataset.label + ': ' + fmtINR(ctx.raw) } }
          },
          scales: { y: { ticks: { callback: (v) => fmtINRShort(v) } } }
        }
      });
    }

    // 2. Cash Flow
    const cashBankSH = [...(cashSubHeads || []), ...bankSubHeads];
    const cfIn = sumByPeriod(filteredData, agg, (r) => cashBankSH.includes(r.sh), 'dr');
    const cfOut = sumByPeriod(filteredData, agg, (r) => cashBankSH.includes(r.sh), 'cr');

    if (chartsRef.current.cashFlow) chartsRef.current.cashFlow.destroy();
    if (cashFlowRef.current) {
      chartsRef.current.cashFlow = new Chart(cashFlowRef.current, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Inflow', data: cfIn, backgroundColor: 'rgba(16,185,129,0.7)', borderColor: '#10b981', borderWidth: 1 },
            { label: 'Outflow', data: cfOut, backgroundColor: 'rgba(239,68,68,0.7)', borderColor: '#ef4444', borderWidth: 1 }
          ]
        },
        options: {
          responsive: true,
          plugins: {
            legend: { position: 'bottom' },
            tooltip: { callbacks: { label: (ctx) => ctx.dataset.label + ': ' + fmtINR(ctx.raw) } }
          },
          scales: { y: { ticks: { callback: (v) => fmtINRShort(v) } } }
        }
      });
    }

    // 3. Revenue Pie
    const revSH = {};
    filteredData
      .filter((r) => r.cat === 'Revenue Income')
      .forEach((r) => {
        revSH[r.sh] = (revSH[r.sh] || 0) + r.cr;
      });
    const revLabels = Object.keys(revSH).sort((a, b) => revSH[b] - revSH[a]);
    const revVals = revLabels.map((k) => revSH[k]);
    const pieColors = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316'];

    if (chartsRef.current.revPie) chartsRef.current.revPie.destroy();
    if (revPieRef.current) {
      chartsRef.current.revPie = new Chart(revPieRef.current, {
        type: 'doughnut',
        data: { labels: revLabels, datasets: [{ data: revVals, backgroundColor: pieColors }] },
        options: {
          responsive: true,
          plugins: {
            legend: { position: 'bottom', labels: { font: { size: 11 } } },
            tooltip: { callbacks: { label: (ctx) => ctx.label + ': ' + fmtINR(ctx.raw) } }
          }
        }
      });
    }

    // 4. Expenditure Pie
    const expSH = {};
    filteredData
      .filter((r) => r.cat === 'Revenue Expenditure')
      .forEach((r) => {
        expSH[r.sh] = (expSH[r.sh] || 0) + r.dr;
      });
    const expLabels = Object.keys(expSH).sort((a, b) => expSH[b] - expSH[a]);
    const expVals = expLabels.map((k) => expSH[k]);
    const pieColors2 = ['#ef4444', '#f97316', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#84cc16', '#3b82f6'];

    if (chartsRef.current.expPie) chartsRef.current.expPie.destroy();
    if (expPieRef.current) {
      chartsRef.current.expPie = new Chart(expPieRef.current, {
        type: 'doughnut',
        data: { labels: expLabels, datasets: [{ data: expVals, backgroundColor: pieColors2 }] },
        options: {
          responsive: true,
          plugins: {
            legend: { position: 'bottom', labels: { font: { size: 11 } } },
            tooltip: { callbacks: { label: (ctx) => ctx.label + ': ' + fmtINR(ctx.raw) } }
          }
        }
      });
    }

    return () => {
      Object.values(chartsRef.current).forEach((c) => c && c.destroy());
    };
  }, [filteredData, chartPeriod, cashSubHeads]);

  const periodLabel = chartPeriod === 'day' ? 'Daily' : chartPeriod === 'week' ? 'Weekly' : 'Monthly';

  return (
    <>
      <div className="section-title">Revenue &amp; Expense Analysis</div>
      <div style={{ display: 'flex', gap: '6px', marginBottom: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', marginRight: '4px' }}>PERIOD:</span>
        <button
          className={`period-btn ${chartPeriod === 'day' ? 'active' : ''}`}
          onClick={() => setChartPeriod('day')}
        >
          Day
        </button>
        <button
          className={`period-btn ${chartPeriod === 'week' ? 'active' : ''}`}
          onClick={() => setChartPeriod('week')}
        >
          Week
        </button>
        <button
          className={`period-btn ${chartPeriod === 'month' ? 'active' : ''}`}
          onClick={() => setChartPeriod('month')}
        >
          Month
        </button>
      </div>

      <div className="charts-grid">
        <div className="chart-card">
          <h3>Revenue Income vs Expenditure ({periodLabel} Trend)</h3>
          <canvas ref={revExpRef}></canvas>
        </div>
        <div className="chart-card">
          <h3>Cash Flow ({periodLabel}: Inflows vs Outflows)</h3>
          <canvas ref={cashFlowRef}></canvas>
        </div>
        <div className="chart-card">
          <h3>Revenue Income Breakdown by Sub Head</h3>
          <canvas ref={revPieRef}></canvas>
        </div>
        <div className="chart-card">
          <h3>Expenditure Breakdown by Sub Head</h3>
          <canvas ref={expPieRef}></canvas>
        </div>
      </div>
    </>
  );
}
