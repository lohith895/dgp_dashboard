import React, { useState, useMemo } from 'react';
import { fmtINR } from '../utils/formatters';

const TXN_PAGE_SIZE = 200;

export default function LedgerTable({ filteredData }) {
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState('d');
  const [sortAsc, setSortAsc] = useState(true);
  const [txnPage, setTxnPage] = useState(0);

  const handleSort = (col) => {
    if (sortCol === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(col);
      setSortAsc(true);
    }
    setTxnPage(0);
  };

  const processedData = useMemo(() => {
    let data = filteredData || [];
    const searchLower = search.toLowerCase();

    if (searchLower) {
      data = data.filter((r) =>
        Object.values(r).some((v) => String(v).toLowerCase().includes(searchLower))
      );
    }

    return [...data].sort((a, b) => {
      let va = a[sortCol];
      let vb = b[sortCol];
      if (typeof va === 'number') {
        return sortAsc ? va - vb : vb - va;
      }
      return sortAsc
        ? String(va || '').localeCompare(String(vb || ''))
        : String(vb || '').localeCompare(String(va || ''));
    });
  }, [filteredData, search, sortCol, sortAsc]);

  const totalPages = Math.ceil(processedData.length / TXN_PAGE_SIZE);
  const start = txnPage * TXN_PAGE_SIZE;
  const end = Math.min(start + TXN_PAGE_SIZE, processedData.length);
  const shownRows = processedData.slice(start, end);

  let rowInfo = `Showing ${processedData.length > 0 ? start + 1 : 0}–${end} of ${
    processedData.length
  } transactions`;
  if (processedData.length < (filteredData ? filteredData.length : 0)) {
    rowInfo += ` (filtered from ${filteredData.length})`;
  }

  const getHeaderClass = (col) => {
    if (sortCol === col) {
      return sortAsc ? 'sort-asc' : 'sort-desc';
    }
    return '';
  };

  return (
    <>
      <div className="section-title">Detailed Ledger Transactions</div>
      <div className="table-container">
        <div className="table-controls">
          <input
            type="text"
            id="tableSearch"
            placeholder="Search transactions..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setTxnPage(0);
            }}
          />
          <div className="row-count" id="rowCount">
            {rowInfo}
          </div>
        </div>

        <table id="ledgerTable">
          <thead>
            <tr>
              <th className={getHeaderClass('d')} onClick={() => handleSort('d')}>
                Date
              </th>
              <th className={getHeaderClass('u')} onClick={() => handleSort('u')}>
                Unit
              </th>
              <th className={getHeaderClass('as')} onClick={() => handleSort('as')}>
                Asset
              </th>
              <th className={getHeaderClass('l')} onClick={() => handleSort('l')}>
                Location
              </th>
              <th className={getHeaderClass('mh')} onClick={() => handleSort('mh')}>
                Main Head
              </th>
              <th className={getHeaderClass('sh')} onClick={() => handleSort('sh')}>
                Sub Head
              </th>
              <th className={getHeaderClass('lg')} onClick={() => handleSort('lg')}>
                Ledger
              </th>
              <th className={getHeaderClass('vt')} onClick={() => handleSort('vt')}>
                Voucher Type
              </th>
              <th className={getHeaderClass('dr')} onClick={() => handleSort('dr')}>
                Debit (₹)
              </th>
              <th className={getHeaderClass('cr')} onClick={() => handleSort('cr')}>
                Credit (₹)
              </th>
              <th className={getHeaderClass('cat')} onClick={() => handleSort('cat')}>
                Category
              </th>
            </tr>
          </thead>
          <tbody id="ledgerBody">
            {shownRows.map((r, idx) => (
              <tr key={idx}>
                <td>{r.d}</td>
                <td>{r.u}</td>
                <td>{r.as}</td>
                <td>{r.l}</td>
                <td>{r.mh}</td>
                <td>{r.sh}</td>
                <td>{r.lg}</td>
                <td>{r.vt}</td>
                <td className="amt-dr">{r.dr ? fmtINR(r.dr) : '-'}</td>
                <td className="amt-cr">{r.cr ? fmtINR(r.cr) : '-'}</td>
                <td>{r.cat}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div
            id="txnPagination"
            style={{
              display: 'flex',
              gap: '8px',
              alignItems: 'center',
              marginTop: '10px',
              justifyContent: 'center',
              flexWrap: 'wrap'
            }}
          >
            {txnPage > 0 && (
              <button
                onClick={() => setTxnPage(0)}
                style={{
                  padding: '4px 10px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: '12px'
                }}
              >
                &laquo; First
              </button>
            )}
            {txnPage > 0 && (
              <button
                onClick={() => setTxnPage(txnPage - 1)}
                style={{
                  padding: '4px 10px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: '12px'
                }}
              >
                &larr; Previous {TXN_PAGE_SIZE}
              </button>
            )}
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>
              Page {txnPage + 1} of {totalPages}
            </span>
            {txnPage < totalPages - 1 && (
              <button
                onClick={() => setTxnPage(txnPage + 1)}
                style={{
                  padding: '4px 10px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: '12px'
                }}
              >
                Next {TXN_PAGE_SIZE} &rarr;
              </button>
            )}
            {txnPage < totalPages - 1 && (
              <button
                onClick={() => setTxnPage(totalPages - 1)}
                style={{
                  padding: '4px 10px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: '12px'
                }}
              >
                Last &raquo;
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
