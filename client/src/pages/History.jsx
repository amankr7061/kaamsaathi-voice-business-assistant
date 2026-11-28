import { useState } from 'react';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import Modal from '../components/Modal.jsx';
import EmptyState from '../components/EmptyState.jsx';
import TransactionRow from '../components/TransactionRow.jsx';
import { IconClock, IconPlus } from '../components/Icons.jsx';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';

const FILTERS = [
  { id: '', label: 'Sab' },
  { id: 'sale', label: 'Sale' },
  { id: 'credit', label: 'Udhaar' },
  { id: 'payment', label: 'Payment' },
  { id: 'expense', label: 'Kharcha' },
];

export default function History({ refreshKey, notify }) {
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [entryKind, setEntryKind] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [reversing, setReversing] = useState(false);

  const { data, loading, error, reload } = useApi(
    () =>
      api.transactions({
        type: type || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
    [type, from, to, refreshKey],
  );

  async function confirmReverse() {
    if (!reverseTarget) return;
    setReversing(true);
    try {
      await api.reverse(reverseTarget.id);
      notify?.(`Entry #${reverseTarget.id} reverse ho gayi.`);
      setReverseTarget(null);
      reload();
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setReversing(false);
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>History</h1>
          <p className="muted small">Saari entries, filter ke saath</p>
        </div>
      </header>

      <section className="card">
        <div className="chips" role="group" aria-label="Filter by type">
          {FILTERS.map((filter) => (
            <button
              key={filter.id || 'all'}
              type="button"
              className={`chip${type === filter.id ? ' active' : ''}`}
              onClick={() => setType(filter.id)}
              aria-pressed={type === filter.id}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="history-from">From</label>
            <input
              id="history-from"
              className="input"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="history-to">To</label>
            <input
              id="history-to"
              className="input"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        </div>

        <div className="row-actions">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setEntryKind('sale')}>
            <IconPlus size={16} /> Sale
          </button>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setEntryKind('expense')}>
            <IconPlus size={16} /> Kharcha
          </button>
        </div>
      </section>

      {loading && !data ? <div className="skeleton skeleton-card" /> : null}

      {error ? (
        <div className="card error-card">
          <p className="muted small">{error.message}</p>
          <button type="button" className="btn btn-soft" onClick={reload}>Retry</button>
        </div>
      ) : null}

      {data && data.length === 0 ? (
        <EmptyState
          icon={IconClock}
          title="Koi entry nahi mili"
          text="Filter badlo, ya nayi sale/kharcha likho."
        />
      ) : null}

      {data && data.length > 0 ? (
        <div className="list card list-card">
          {data.map((tx) => (
            <TransactionRow key={tx.id} tx={tx} onReverse={setReverseTarget} />
          ))}
        </div>
      ) : null}

      {entryKind ? (
        <EntrySheet
          kind={entryKind}
          onClose={() => setEntryKind(null)}
          onSaved={(message) => {
            notify?.(message);
            setEntryKind(null);
            reload();
          }}
        />
      ) : null}

      {reverseTarget ? (
        <Modal
          title="Entry reverse karein?"
          subtitle="Original entry history mein rahegi; ek reversal entry banegi."
          onClose={() => setReverseTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setReverseTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={confirmReverse}
                disabled={reversing}
              >
                {reversing ? 'Reversing…' : 'Reverse'}
              </button>
            </>
          }
        >
          <p>
            #{reverseTarget.id} · {reverseTarget.type} · {formatPaise(reverseTarget.amountPaise)}
          </p>
          <p className="muted small">
            {reverseTarget.customerName ? `${reverseTarget.customerName} · ` : ''}
            {reverseTarget.note || 'No note'}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}

function EntrySheet({ kind, onClose, onSaved }) {
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('General');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const paise = parseRupeesToPaise(amount);
    if (!paise || paise <= 0) {
      setError('Sahi amount daalo.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (kind === 'sale') {
        await api.recordSale({ amountPaise: paise, note: note.trim() || null });
        onSaved(`${formatPaise(paise)} ki sale likh di.`);
      } else {
        await api.recordExpense({
          amountPaise: paise,
          category: category.trim() || 'General',
          note: note.trim() || null,
        });
        onSaved(`${formatPaise(paise)} ka kharcha likh diya.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={kind === 'sale' ? 'Nayi sale' : 'Naya kharcha'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="entry-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id="entry-form" className="form" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="entry-amount">Amount (₹)</label>
          <input
            id="entry-amount"
            className="input"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            autoFocus
          />
        </div>
        {kind === 'expense' ? (
          <div className="field">
            <label className="label" htmlFor="entry-category">Category</label>
            <input
              id="entry-category"
              className="input"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="Transport, bijli, supplier…"
            />
          </div>
        ) : null}
        <div className="field">
          <label className="label" htmlFor="entry-note">Note (optional)</label>
          <input
            id="entry-note"
            className="input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        {error ? <p className="form-error">{error}</p> : null}
      </form>
    </Modal>
  );
}
