import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import EmptyState from '../components/EmptyState.jsx';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { formatDateTime } from '../utils/date.js';
import { formatPaise } from '../utils/money.js';

export default function ReportsPage({ refreshKey, notify, onSaved }) {
  const [range, setRange] = useState('7d');
  const [typeFilter, setTypeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const { data: dash, loading: dashLoading, error: dashError, reload: reloadDash } = useApi(
    () => api.dashboard(range),
    [range, refreshKey],
  );

  const { data: txList, loading: txLoading, reload: reloadTx } = useApi(
    () =>
      api.transactions({
        type: typeFilter,
        from: fromDate ? new Date(`${fromDate}T00:00:00`).toISOString() : '',
        to: toDate ? new Date(`${toDate}T23:59:59`).toISOString() : '',
      }),
    [typeFilter, fromDate, toDate, refreshKey],
  );

  async function handleReverse(tx) {
    const confirmed = window.confirm(
      `Reverse transaction #${tx.id} (${tx.type} ${formatPaise(tx.amountPaise)})? Original entry stays in history.`,
    );
    if (!confirmed) return;
    try {
      await api.reverseTransaction(tx.id, 'Shopkeeper correction');
      notify?.(`Transaction #${tx.id} reversed cleanly.`);
      reloadDash();
      reloadTx();
      onSaved?.();
    } catch (err) {
      notify?.(err.message, 'error');
    }
  }

  if (dashLoading && !dash) {
    return (
      <div className="page">
        <div className="skeleton skeleton-strip" />
        <div className="skeleton skeleton-grid" />
      </div>
    );
  }

  if (dashError) {
    return (
      <div className="page">
        <div className="card error-card">
          <EmptyState
            title="Could not load reports"
            description={dashError.message}
            action={<button type="button" className="btn btn-primary" onClick={reloadDash}>Retry</button>}
          />
        </div>
      </div>
    );
  }

  const chartData = (dash.dailyTrend || []).map((d) => ({
    label: d.label,
    Sales: Math.round(d.salesPaise / 100),
    Expenses: Math.round(d.expensesPaise / 100),
  }));

  return (
    <div className="page">
      <div className="page-head">
        <h1>Sales Reports &amp; History</h1>
        <div className="segmented compact" role="group" aria-label="Report period">
          {[
            { id: 'today', label: 'Today' },
            { id: '7d', label: '7 Days' },
            { id: '30d', label: '30 Days' },
          ].map((r) => (
            <button
              key={r.id}
              type="button"
              className={`seg-btn${range === r.id ? ' active' : ''}`}
              onClick={() => setRange(r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Distinct Financial Metrics */}
      <section className="metrics-grid" aria-label="Financial breakdown">
        <div className="card metric-box">
          <span className="muted tiny">Total Sales (Cash + Credit)</span>
          <strong className="metric-lg">{formatPaise(dash.salesPaise)}</strong>
          <span className="muted tiny">
            Cash: {formatPaise(dash.cashSalesPaise)} · Credit: {formatPaise(dash.creditSalesPaise)}
          </span>
        </div>

        <div className="card metric-box">
          <span className="muted tiny">Cash Collected (Sales + Repayments)</span>
          <strong className="metric-lg">{formatPaise(dash.cashCollectedPaise)}</strong>
          <span className="muted tiny">Repayments do not double-count sales</span>
        </div>

        <div className="card metric-box">
          <span className="muted tiny">Shop Expenses</span>
          <strong className="metric-lg">{formatPaise(dash.expensesPaise)}</strong>
          <span className="muted tiny">Recorded posted expenses</span>
        </div>

        <div className="card metric-box">
          <span className="muted tiny">{dash.profitSummary.label}</span>
          <strong className="metric-lg">{formatPaise(dash.profitSummary.amountPaise)}</strong>
          <span className="muted tiny">{dash.profitSummary.formulaExplanation}</span>
        </div>
      </section>

      {/* Sales vs Expenses Bar Chart */}
      <section className="card">
        <h2 className="section-title">
          {range === '30d' ? '30-Day' : '7-Day'} Actual Trend (Sales vs Expenses)
        </h2>
        <div className="report-chart">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EFE8F8" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6F6878' }} />
              <YAxis tick={{ fontSize: 11, fill: '#6F6878' }} />
              <Tooltip formatter={(v) => [`₹${v}`, '']} />
              <Bar dataKey="Sales" fill="#38205F" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Expenses" fill="#E58A3A" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Transaction History + Filters */}
      <section className="card">
        <h2 className="section-title">Transaction History (Correction via Reversal)</h2>
        <div className="filter-bar">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by type">
            <option value="">All Types</option>
            <option value="sale">Cash Sales</option>
            <option value="credit">Credit Sales (Udhaar)</option>
            <option value="payment">Udhaar Payments</option>
            <option value="expense">Expenses</option>
            <option value="reversal">Reversals</option>
          </select>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="From date" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="To date" />
        </div>

        {txLoading ? <p className="muted small">Loading transactions...</p> : null}

        {(txList || []).length === 0 ? (
          <EmptyState title="No matching transactions" description="Try clearing filters or record a new entry." />
        ) : (
          <ul className="item-list">
            {(txList || []).map((tx) => (
              <li key={tx.id} className={`list-row${tx.status === 'reversed' ? ' is-muted' : ''}`}>
                <div>
                  <p className="row-title">
                    <span className={`type-tag tag-${tx.type}`}>{tx.type}</span>{' '}
                    {tx.customerName ? `${tx.customerName} · ` : ''}
                    {tx.note || tx.category || 'Entry'}
                  </p>
                  <p className="muted tiny">
                    #{tx.id} · {formatDateTime(tx.occurredAt)}
                    {tx.status === 'reversed' ? ' · Reversed' : ''}
                  </p>
                </div>
                <div className="row-end">
                  <strong>{formatPaise(tx.amountPaise)}</strong>
                  {tx.status === 'posted' && tx.type !== 'reversal' ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => handleReverse(tx)}
                    >
                      Reverse
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
