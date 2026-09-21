import React, { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import { fmtINR, fmtINRShort } from '../utils/formatters';
import { parseSortableDate } from '../utils/sortUtils';

export default function UnitComparison({
  rawData,
  units,
  cmpUnit1,
  setCmpUnit1,
  cmpUnit2,
  setCmpUnit2,
  filterFrom,
  filterTo,
  computeUnitKPIs
}) {
  const unitCmpRef = useRef(null);
  const dailyTrendRef = useRef(null);
  const chartsRef = useRef({});

  useEffect(() => {
    if (!rawData || !cmpUnit1 || !cmpUnit2) return;

    const d1 = rawData.filter(
      (r) =>
        r.u === cmpUnit1 &&
        (!filterFrom || r.d >= filterFrom) &&
        (!filterTo || r.d <= filterTo)
    );
    const d2 = rawData.filter(
      (r) =>
        r.u === cmpUnit2 &&
        (!filterFrom || r.d >= filterFrom) &&
        (!filterTo || r.d <= filterTo)
    );

    const k1 = computeUnitKPIs(d1, cmpUnit1);
    const k2 = computeUnitKPIs(d2, cmpUnit2);

    const cmpLabels = ['Revenue Income', 'Revenue Expenditure', 'Net Profit'];
    const v1 = [k1.revIncome, k1.revExp + k1.distExp, k1.netProfit];
    const v2 = [k2.revIncome, k2.revExp + k2.distExp, k2.netProfit];

    // 1. Unit Comparison Chart
    if (chartsRef.current.unitCmp) chartsRef.current.unitCmp.destroy();
    if (unitCmpRef.current) {
      chartsRef.current.unitCmp = new Chart(unitCmpRef.current, {
        type: 'bar',
        data: {
          labels: cmpLabels,
          datasets: [
            { label: cmpUnit1, data: v1, backgroundColor: 'rgba(59,130,246,0.7)', borderColor: '#3b82f6', borderWidth: 1 },
            { label: cmpUnit2, data: v2, backgroundColor: 'rgba(139,92,246,0.7)', borderColor: '#8b5cf6', borderWidth: 1 }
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

    // 2. Daily Revenue Trend Chart
    const allDates = [...new Set([...d1.map((r) => r.d), ...d2.map((r) => r.d)])].filter(Boolean).sort((a, b) => parseSortableDate(a) - parseSortableDate(b));
    const labels = allDates.map((d) => {
      let p = d.split('-');
      return p[2] + '/' + p[1];
    });
    const t1 = allDates.map((d) =>
      d1
        .filter((r) => r.d === d && r.cat === 'Revenue Income')
        .reduce((s, r) => s + r.cr, 0)
    );
    const t2 = allDates.map((d) =>
      d2
        .filter((r) => r.d === d && r.cat === 'Revenue Income')
        .reduce((s, r) => s + r.cr, 0)
    );

    if (chartsRef.current.dailyTrend) chartsRef.current.dailyTrend.destroy();
    if (dailyTrendRef.current) {
      chartsRef.current.dailyTrend = new Chart(dailyTrendRef.current, {
        type: 'line',
        data: {
          labels,
          datasets: [
            { label: cmpUnit1, data: t1, borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.1)', fill: true, tension: 0.3 },
            { label: cmpUnit2, data: t2, borderColor: '#8b5cf6', backgroundColor: 'rgba(139,92,246,0.1)', fill: true, tension: 0.3 }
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

    return () => {
      Object.values(chartsRef.current).forEach((c) => c && c.destroy());
    };
  }, [rawData, units, cmpUnit1, cmpUnit2, filterFrom, filterTo, computeUnitKPIs]);

  return (
    <>
      <div className="section-title">Unit Comparison</div>
      <div className="comparison-controls">
        <div className="filter-group">
          <label>Unit 1</label>
          <select
            id="cmpUnit1"
            value={cmpUnit1}
            onChange={(e) => setCmpUnit1(e.target.value)}
          >
            {units
              .filter((u) => u && String(u).trim().toUpperCase() !== 'CITY POLICE SERVICE STATION')
              .map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
          </select>
        </div>

        <div className="filter-group">
          <label>Unit 2</label>
          <select
            id="cmpUnit2"
            value={cmpUnit2}
            onChange={(e) => setCmpUnit2(e.target.value)}
          >
            {units
              .filter((u) => u && String(u).trim().toUpperCase() !== 'CITY POLICE SERVICE STATION')
              .map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
          </select>
        </div>
      </div>

      <div className="charts-grid">
        <div className="chart-card">
          <h3>Unit-to-Unit Comparison</h3>
          <canvas ref={unitCmpRef}></canvas>
        </div>
        <div className="chart-card">
          <h3>Daily Revenue Trend by Unit</h3>
          <canvas ref={dailyTrendRef}></canvas>
        </div>
      </div>
    </>
  );
}
