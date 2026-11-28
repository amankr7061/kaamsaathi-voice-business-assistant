import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import Modal from '../components/Modal.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { IconBook, IconChevron, IconPlus, IconSearch } from '../components/Icons.jsx';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';
import { formatDate } from '../utils/date.js';

export default function Khata({ refreshKey, notify }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const { data, loading, error, reload } = useApi(
    () => api.customers(debounced),
    [debounced, refreshKey],
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Khata</h1>
          <p className="muted small">Customer udhaar aur payment</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>
          <IconPlus size={16} /> Naya
        </button>
      </header>

      <div className="search-box">
        <IconSearch size={18} />
        <input
          className="search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Customer ka naam dhoondo"
          aria-label="Search customers"
        />
      </div>

      {loading && !data ? <div className="skeleton skeleton-card" /> : null}

      {error ? (
        <div className="card error-card">
          <p className="muted small">{error.message}</p>
          <button type="button" className="btn btn-soft" onClick={reload}>Retry</button>
        </div>
      ) : null}

      {data && data.length === 0 ? (
        <EmptyState
          icon={IconBook}
          title={debounced ? 'Koi customer nahi mila' : 'Abhi koi customer nahi'}
          text={debounced ? 'Doosra naam try karo.' : 'Naya customer banao aur udhaar likhna shuru karo.'}
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}>
              <IconPlus size={16} /> Naya customer
            </button>
          }
        />
      ) : null}

      {data && data.length > 0 ? (
        <div className="list card list-card">
          {data.map((customer) => (
            <button
              key={customer.id}
              type="button"
              className="row row-button"
              onClick={() => setSelectedId(customer.id)}
            >
              <span className="avatar">{customer.name.charAt(0)}</span>
              <div className="row-main">
                <p className="row-title">{customer.name}</p>
                <p className="row-sub">{customer.phone || 'No phone'}</p>
              </div>
              <div className="row-end">
                <span className={`amount ${customer.balancePaise > 0 ? 'amount-credit' : 'amount-muted'}`}>
                  {formatPaise(customer.balancePaise)}
                </span>
                <span className="row-sub">{customer.balancePaise > 0 ? 'baaki' : 'clear'}</span>
              </div>
              <IconChevron size={16} />
            </button>
          ))}
        </div>
      ) : null}

      {newOpen ? (
        <NewCustomerSheet
          onClose={() => setNewOpen(false)}
          onSaved={(created) => {
            notify?.(`${created.name} add ho gaya.`);
            setNewOpen(false);
            reload();
            setSelectedId(created.id);
          }}
        />
      ) : null}

      {selectedId ? (
        <CustomerSheet
          customerId={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={reload}
          notify={notify}
        />
      ) : null}
    </div>
  );
}

function NewCustomerSheet({ onClose, onSaved }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Naam daalo.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await api.createCustomer({ name: name.trim(), phone: phone.trim() || null });
      onSaved(created);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Naya customer"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="customer-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id="customer-form" className="form" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="customer-name">Naam</label>
          <input
            id="customer-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ramesh Kumar"
            autoFocus
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="customer-phone">Phone (optional)</label>
          <input
            id="customer-phone"
            className="input"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="98765 43210"
            inputMode="tel"
          />
        </div>
        {error ? <p className="form-error">{error}</p> : null}
      </form>
    </Modal>
  );
}

function CustomerSheet({ customerId, onClose, onChanged, notify }) {
  const { data, loading, error, reload } = useApi(() => api.ledger(customerId), [customerId]);
  const [action, setAction] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const paise = parseRupeesToPaise(amount);
    if (!paise || paise <= 0) {
      setFormError('Sahi amount daalo.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      if (action === 'credit') {
        await api.creditSale({ customerId, amountPaise: paise, note: note.trim() || null });
        notify?.(`${formatPaise(paise)} udhaar likh diya.`);
      } else {
        await api.payment({ customerId, amountPaise: paise, note: note.trim() || null });
        notify?.(`${formatPaise(paise)} payment jama ho gaya.`);
      }
      setAction(null);
      setAmount('');
      setNote('');
      reload();
      onChanged?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={data?.customer?.name ?? 'Customer'}
      subtitle={data?.customer?.phone ?? undefined}
      onClose={onClose}
      wide
    >
      {loading && !data ? <div className="skeleton skeleton-card" /> : null}
      {error ? <p className="form-error">{error.message}</p> : null}

      {data ? (
        <>
          <div className="balance-banner">
            <p className="muted small">Baaki balance</p>
            <p className={`balance-value ${data.balancePaise > 0 ? 'due' : 'clear'}`}>
              {formatPaise(data.balancePaise)}
            </p>
          </div>

          <div className="row-actions">
            <button
              type="button"
              className="btn btn-soft"
              onClick={() => { setAction('credit'); setFormError(''); }}
            >
              Udhaar do
            </button>
            <button
              type="button"
              className="btn btn-soft"
              onClick={() => { setAction('payment'); setFormError(''); }}
            >
              Payment lo
            </button>
          </div>

          {action ? (
            <form className="inline-form" onSubmit={submit}>
              <div className="field">
                <label className="label" htmlFor="khata-amount">Amount (₹)</label>
                <input
                  id="khata-amount"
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
              <div className="field">
                <label className="label" htmlFor="khata-note">Note (optional)</label>
                <input
                  id="khata-note"
                  className="input"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Grocery, monthly, etc."
                />
              </div>
              {formError ? <p className="form-error">{formError}</p> : null}
              <div className="row-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setAction(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : action === 'credit' ? 'Udhaar likho' : 'Payment lo'}
                </button>
              </div>
            </form>
          ) : null}

          <h3 className="section-title">Ledger</h3>
          {data.entries.length === 0 ? (
            <EmptyState title="Koi entry nahi" text="Pehla udhaar ya payment likho." />
          ) : (
            <div className="list">
              {data.entries.map((entry) => (
                <div key={entry.id} className="row">
                  <span className={`row-dot dot-${entry.direction === 'credit' ? 'credit' : 'payment'}`} />
                  <div className="row-main">
                    <p className="row-title">
                      {entry.direction === 'credit' ? 'Udhaar' : 'Payment'}
                      {entry.note ? <span className="muted"> · {entry.note}</span> : null}
                    </p>
                    <p className="row-sub">{formatDate(entry.occurredAt, { year: 'numeric' })}</p>
                  </div>
                  <span className={`amount amount-${entry.direction}`}>
                    {entry.direction === 'credit' ? '+' : '−'}
                    {formatPaise(entry.amountPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}
    </Modal>
  );
}
