import React from 'react';

const months = [
  { m: 4, label: 'Apr' },
  { m: 5, label: 'May' },
  { m: 6, label: 'Jun' },
  { m: 7, label: 'Jul' },
  { m: 8, label: 'Aug' },
  { m: 9, label: 'Sep' },
  { m: 10, label: 'Oct' },
  { m: 11, label: 'Nov' },
  { m: 12, label: 'Dec' },
  { m: 1, label: 'Jan' },
  { m: 2, label: 'Feb' },
  { m: 3, label: 'Mar' },
];

export default function MonthRow({ activeMonth, fySelect, onSetMonth, onSetFY }) {
  return (
    <div className="month-row">
      <label>Month:</label>
      {months.map(({ m, label }) => (
        <button
          key={m}
          className={`month-btn ${activeMonth === m ? 'active' : ''}`}
          data-month={m}
          onClick={() => onSetMonth(m)}
        >
          {label}
        </button>
      ))}

      <label style={{ marginLeft: '15px' }}>FY:</label>
      <select
        className="fy-select"
        id="fySelect"
        value={fySelect}
        onChange={(e) => onSetFY(e.target.value)}
      >
        <option value="2023-24">2023-24</option>
        <option value="2024-25">2024-25</option>
        <option value="2025-26">2025-26</option>
        <option value="2026-27">2026-27</option>
      </select>
    </div>
  );
}
