import React from 'react';

export default function Filters({
  units,
  activities,
  filterUnit,
  setFilterUnit,
  filterActivity,
  setFilterActivity,
  filterFrom,
  setFilterFrom,
  filterTo,
  setFilterTo,
  onReset,
  onPrevDay,
  onNextDay,
  user
}) {
  const isIndividualUnitUser = user && user.unitName && user.accountType !== 'admin' && user.role !== 'admin';

  return (
    <div className="filters">
      {!isIndividualUnitUser && (
        <div className="filter-group">
          <label>Unit</label>
          <select
            id="filterUnit"
            value={filterUnit}
            onChange={(e) => setFilterUnit(e.target.value)}
          >
            <option value="All">All Units</option>
            {units
              .filter((u) => u && String(u).trim().toUpperCase() !== 'CITY POLICE SERVICE STATION')
              .map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
          </select>
        </div>
      )}

      <div className="filter-group">
        <label>Asset</label>
        <select
          id="filterActivity"
          value={filterActivity}
          onChange={(e) => setFilterActivity(e.target.value)}
        >
          <option value="All">All Assets</option>
          {activities.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label>From Date</label>
        <input
          type="date"
          id="filterFrom"
          value={filterFrom}
          onChange={(e) => setFilterFrom(e.target.value)}
        />
      </div>

      <div className="filter-group">
        <label>To Date</label>
        <input
          type="date"
          id="filterTo"
          value={filterTo}
          onChange={(e) => setFilterTo(e.target.value)}
        />
      </div>

      <div className="filter-group">
        <label>&nbsp;</label>
        <button
          onClick={onReset}
          style={{
            padding: '8px 18px',
            background: '#3b82f6',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '13px',
            fontWeight: 600
          }}
        >
          Reset
        </button>
      </div>

      <div className="filter-group">
        <label>&nbsp;</label>
        <button className="nav-btn" onClick={onPrevDay}>
          &#9664; Prev Day
        </button>
      </div>

      <div className="filter-group">
        <label>&nbsp;</label>
        <button className="nav-btn" onClick={onNextDay}>
          Next Day &#9654;
        </button>
      </div>
    </div>
  );
}
