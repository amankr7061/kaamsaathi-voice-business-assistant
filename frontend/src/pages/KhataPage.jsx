import { useState } from 'react';
import EmptyState from '../components/EmptyState.jsx';
import Modal from '../components/Modal.jsx';
import { api, newRequestId } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { formatDate, formatDateTime } from '../utils/date.js';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';

export default function KhataPage({ refreshKey, onBack, onSaved, notify }) {
  const [search, setSearch] = useState('');
  const { data: customers, loading, error, reload } = useApi(
    () => api.customers(search),
    [search, refreshKey],
  );

  const [newOpen, setNewOpen] = useState(false);
  const [custForm, setCustForm] = useState({ name: '', phone: '', locality: '', notes: '', dueDate: '' });
  const [selectedId, setSelectedId] = useState(null);
  const { data: ledgerData, reload: reloadLedger } = useApi(
    () => (selectedId ? api.customerLedger(selectedId) : Promise.resolve(null)),
    [selectedId, refreshKey],
  );

  const [entryMode, setEntryMode] = useState('credit'); // 'credit' | 'payment'
  const [amountRupees, setAmountRupees] = useState('');
  const [entryNote, setEntryNote] = useState('');
  const [allowOverpayment, setAllowOverpayment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [reqKey, setReqKey] = useState(() => newRequestId());

  async function handleCreateCustomer(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const created = await api.createCustomer(custForm);
      notify?.(`Added customer ${created.name}.`);
      setNewOpen(false);
      setCustForm({ name: '', phone: '', locality: '', notes: '', dueDate: '' });
      reload();
      onSaved?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLedgerSubmit(e) {
    e.preventDefault();
    const paise = parseRupeesToPaise(amountRupees);
    if (!paise) {
      setFormError('Enter an amount greater than ₹0.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      if (entryMode === 'credit') {
        await api.creditSale({
          customerId: selectedId,
          amountPaise: paise,
          note: entryNote.trim(),
          clientRequestId: reqKey,
        });
        notify?.(`Recorded ${formatPaise(paise)} credit sale.`);
      } else {
        await api.payment({
          customerId: selectedId,
          amountPaise: paise,
          note: entryNote.trim(),
          allowOverpayment,
          clientRequestId: reqKey,
        });
        notify?.(`Recorded ${formatPaise(paise)} payment.`);
      }
      setAmountRupees('');
      setEntryNote('');
      setAllowOverpayment(false);
      setReqKey(newRequestId());
      reloadLedger();
      reload();
      onSaved?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="head-left">
          <button type="button" className="btn btn-sm btn-outline" onClick={onBack}>
            ← Back
          </button>
          <h1>Udhaar Khata</h1>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>
          + Customer
        </button>
      </div>

      <div className="card">
        <input
          type="search"
          className="search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer by name, phone, or locality..."
          aria-label="Search customers"
        />

        {loading && !customers ? <p className="muted small">Loading customers...</p> : null}
        {error ? <p className="inline-error">{error.message}</p> : null}

        {(customers || []).length === 0 && !loading ? (
          <EmptyState
            title="No matching customers"
            description="Add a customer to track credit sales and repayments."
          />
        ) : (
          <ul className="item-list">
            {(customers || []).map((c) => (
              <li key={c.id} className="list-row clickable" onClick={() => { setSelectedId(c.id); setFormError(''); }}>
                <div>
                  <p className="row-title">{c.name}</p>
                  <p className="muted tiny">
                    {[c.phone, c.locality].filter(Boolean).join(' · ') || 'No phone/locality'}
                    {c.dueDate ? ` · Due ${formatDate(c.dueDate)}` : ''}
                  </p>
                </div>
                <div className="row-end">
                  <strong>{formatPaise(c.balancePaise)}</strong>
                  <span className={`status-pill status-${c.statusLabel.toLowerCase().replace(' ', '-')}`}>
                    {c.statusLabel}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {newOpen ? (
        <Modal title="New Customer" onClose={() => setNewOpen(false)}>
          <form className="stack-form" onSubmit={handleCreateCustomer}>
            <label className="field">
              <span>Customer Name *</span>
              <input
                type="text"
                value={custForm.name}
                onChange={(e) => setCustForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Suresh Gupta"
                required
              />
            </label>
            <label className="field">
              <span>Phone (optional)</span>
              <input
                type="tel"
                value={custForm.phone}
                onChange={(e) => setCustForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="10-digit mobile"
              />
            </label>
            <label className="field">
              <span>Locality / Address (optional)</span>
              <input
                type="text"
                value={custForm.locality}
                onChange={(e) => setCustForm((f) => ({ ...f, locality: e.target.value }))}
                placeholder="e.g. Station Road"
              />
            </label>
            <label className="field">
              <span>Optional Due Date</span>
              <input
                type="date"
                value={custForm.dueDate}
                onChange={(e) => setCustForm((f) => ({ ...f, dueDate: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Notes (optional)</span>
              <input
                type="text"
                value={custForm.notes}
                onChange={(e) => setCustForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </label>
            {formError ? <p className="inline-error">{formError}</p> : null}
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setNewOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Create Customer'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {selectedId && ledgerData ? (
        <Modal title={`${ledgerData.customer.name} — Ledger`} onClose={() => setSelectedId(null)}>
          <div className="ledger-banner">
            <div>
              <p className="muted tiny">Current Balance</p>
              <strong className="metric-lg">{formatPaise(ledgerData.customer.balancePaise)}</strong>
            </div>
            <span className={`status-pill status-${ledgerData.customer.statusLabel.toLowerCase().replace(' ', '-')}`}>
              {ledgerData.customer.statusLabel}
            </span>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={`seg-btn${entryMode === 'credit' ? ' active' : ''}`}
              onClick={() => { setEntryMode('credit'); setFormError(''); }}
            >
              + Credit Sale (Udhaar)
            </button>
            <button
              type="button"
              className={`seg-btn${entryMode === 'payment' ? ' active' : ''}`}
              onClick={() => { setEntryMode('payment'); setFormError(''); }}
            >
              Record Payment (Jama)
            </button>
          </div>

          <form className="stack-form" onSubmit={handleLedgerSubmit}>
            <label className="field">
              <span>Amount (₹)</span>
              <input
                type="number"
                min="1"
                step="0.01"
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>Note (optional)</span>
              <input
                type="text"
                value={entryNote}
                onChange={(e) => setEntryNote(e.target.value)}
                placeholder={entryMode === 'credit' ? 'Items taken on credit' : 'Cash / UPI received'}
              />
            </label>
            {entryMode === 'payment' ? (
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={allowOverpayment}
                  onChange={(e) => setAllowOverpayment(e.target.checked)}
                />
                <span>Allow overpayment if amount exceeds balance</span>
              </label>
            ) : null}
            {formError ? <p className="inline-error">{formError}</p> : null}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving...' : entryMode === 'credit' ? 'Save Credit Sale' : 'Save Payment'}
            </button>
          </form>

          <h3 className="section-title">Dated Ledger History</h3>
          <ul className="item-list">
            {ledgerData.entries.map((entry) => (
              <li key={entry.id} className={`list-row${entry.status === 'reversed' ? ' is-muted' : ''}`}>
                <div>
                  <p className="row-title">
                    {entry.direction === 'credit' ? 'Udhaar given' : 'Payment received'}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </p>
                  <p className="muted tiny">
                    {formatDateTime(entry.occurredAt)} · Running: {formatPaise(entry.runningBalancePaise)}
                  </p>
                </div>
                <strong className={entry.direction === 'credit' ? 'text-warn' : 'text-success'}>
                  {entry.direction === 'credit' ? '+' : '-'}{formatPaise(entry.amountPaise)}
                </strong>
              </li>
            ))}
          </ul>
        </Modal>
      ) : null}
    </div>
  );
}
