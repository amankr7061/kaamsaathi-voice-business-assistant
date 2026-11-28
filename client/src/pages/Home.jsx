import { useState } from 'react';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import Modal from '../components/Modal.jsx';
import EmptyState from '../components/EmptyState.jsx';
import TrendChart from '../components/TrendChart.jsx';
import TransactionRow from '../components/TransactionRow.jsx';
import {
  IconAlert,
  IconBell,
  IconChevron,
  IconMic,
  IconPlus,
  IconTrend,
  IconWallet,
} from '../components/Icons.jsx';
import { formatPaise } from '../utils/money.js';
import { formatDate, formatDateTime } from '../utils/date.js';

const RANGES = [
  { id: 'today', label: 'Aaj' },
  { id: '7d', label: '7 din' },
  { id: '30d', label: '30 din' },
];

export default function Home({ refreshKey, onNavigate, onTalk, notify }) {
  const [range, setRange] = useState('today');
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderDue, setReminderDue] = useState('');
  const [saving, setSaving] = useState(false);
  const [reminderError, setReminderError] = useState('');

  const { data, loading, error, reload } = useApi(
    () => api.dashboard(range),
    [range, refreshKey],
  );

  async function completeReminder(id) {
    try {
      await api.updateReminder(id, { completed: true });
      notify?.('Reminder complete ho gaya.');
      reload();
    } catch (err) {
      notify?.(err.message, 'error');
    }
  }

  async function saveReminder(event) {
    event.preventDefault();
    if (!reminderTitle.trim()) {
      setReminderError('Reminder likho.');
      return;
    }
    setSaving(true);
    setReminderError('');
    try {
      await api.createReminder({
        title: reminderTitle.trim(),
        dueAt: reminderDue ? new Date(reminderDue).toISOString() : null,
      });
      notify?.('Reminder save ho gaya.');
      setReminderOpen(false);
      setReminderTitle('');
      setReminderDue('');
      reload();
    } catch (err) {
      setReminderError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="page">
        <div className="skeleton skeleton-hero" />
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="card error-card">
          <p className="empty-title">API se connect nahi ho paya</p>
          <p className="muted small">{error.message}</p>
          <p className="muted small">
            Server chalu hai? <code>npm run dev</code> root folder mein chalayein.
          </p>
          <button type="button" className="btn btn-primary" onClick={reload}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const profitTone = data.profitPaise >= 0 ? 'profit' : 'loss';

  return (
    <div className="page">
      <section className="hero">
        <p className="hero-eyebrow">Namaste 👋</p>
        <h1>{data.shopName}</h1>
        <p className="muted small">{formatDate(new Date(), { weekday: 'long' })} · Sample data</p>
      </section>

      <div className="range-switch" role="group" aria-label="Date range">
        {RANGES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`range-btn${range === item.id ? ' active' : ''}`}
            onClick={() => setRange(item.id)}
            aria-pressed={range === item.id}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="stats" aria-label="Summary">
        <article className="stat stat-sales">
          <span className="stat-icon"><IconTrend size={18} /></span>
          <p className="stat-label">Sale</p>
          <p className="stat-value">{formatPaise(data.salesPaise)}</p>
          <p className="stat-foot">{range === 'today' ? 'Aaj' : `${RANGES.find((r) => r.id === range).label}`}</p>
        </article>
        <article className="stat stat-expense">
          <span className="stat-icon"><IconWallet size={18} /></span>
          <p className="stat-label">Kharcha</p>
          <p className="stat-value">{formatPaise(data.expensesPaise)}</p>
          <p className="stat-foot">Expenses</p>
        </article>
        <article className={`stat stat-${profitTone}`}>
          <span className="stat-icon"><IconTrend size={18} /></span>
          <p className="stat-label">Est. profit</p>
          <p className="stat-value">{formatPaise(data.profitPaise)}</p>
          <p className="stat-foot">Sale − kharcha − cost</p>
        </article>
        <article className="stat stat-credit">
          <span className="stat-icon"><IconWallet size={18} /></span>
          <p className="stat-label">Udhaar baaki</p>
          <p className="stat-value">{formatPaise(data.pendingCreditPaise)}</p>
          <p className="stat-foot">Kul khata</p>
        </article>
      </section>

      <button type="button" className="talk-banner" onClick={onTalk}>
        <span className="talk-banner-icon"><IconMic size={22} /></span>
        <span className="talk-banner-text">
          <strong>Bol kar likho</strong>
          <small>“Ramesh ne 500 udhaar liya”</small>
        </span>
        <IconChevron size={18} />
      </button>

      <section className="card">
        <header className="card-head">
          <h2>Sale aur kharcha</h2>
          <span className="muted small">Last {data.trend.length} din</span>
        </header>
        <TrendChart data={data.trend} />
        <p className="card-note">
          Profit estimate hai: sale − recorded kharcha − item cost (jahan cost diya hai).
        </p>
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Udhaar baaki</h2>
          <button type="button" className="link-button" onClick={() => onNavigate('khata')}>
            Sab dekho
          </button>
        </header>
        {data.dues.length === 0 ? (
          <EmptyState title="Koi udhaar baaki nahi" text="Sab customers ka hisaab clear hai." />
        ) : (
          <div className="list">
            {data.dues.map((due) => (
              <button
                key={due.customerId}
                type="button"
                className="row row-button"
                onClick={() => onNavigate('khata')}
              >
                <span className="avatar">{due.name.charAt(0)}</span>
                <div className="row-main">
                  <p className="row-title">{due.name}</p>
                  <p className="row-sub">Khata</p>
                </div>
                <span className="amount amount-credit">{formatPaise(due.balancePaise)}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Stock khatam ho raha hai</h2>
          <button type="button" className="link-button" onClick={() => onNavigate('stock')}>
            Stock
          </button>
        </header>
        {data.lowStock.length === 0 ? (
          <EmptyState title="Stock theek hai" text="Koi item low-stock threshold se neeche nahi." />
        ) : (
          <div className="list">
            {data.lowStock.map((item) => (
              <div key={item.id} className="row">
                <span className="row-dot dot-expense" aria-hidden="true" />
                <div className="row-main">
                  <p className="row-title">{item.name}</p>
                  <p className="row-sub">Threshold {item.lowStockThreshold} {item.unit}</p>
                </div>
                <span className="badge badge-warn">
                  <IconAlert size={14} /> {item.stockQty} {item.unit}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Reminders</h2>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setReminderOpen(true)}>
            <IconPlus size={16} /> Add
          </button>
        </header>
        {data.reminders.upcoming.length === 0 ? (
          <EmptyState
            title="Koi reminder nahi"
            text="“Kal supplier ko call yaad dilana” bol kar banao."
            icon={IconBell}
          />
        ) : (
          <div className="list">
            {data.reminders.upcoming.map((reminder) => (
              <div key={reminder.id} className="row">
                <button
                  type="button"
                  className="check-btn"
                  aria-label={`Mark ${reminder.title} complete`}
                  onClick={() => completeReminder(reminder.id)}
                >
                  <span className="check-circle" />
                </button>
                <div className="row-main">
                  <p className="row-title">{reminder.title}</p>
                  <p className="row-sub">
                    {reminder.dueAt ? formatDateTime(reminder.dueAt) : 'No date'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <header className="card-head">
          <h2>Recent activity</h2>
          <button type="button" className="link-button" onClick={() => onNavigate('history')}>
            Sab dekho
          </button>
        </header>
        {data.recent.length === 0 ? (
          <EmptyState title="Abhi koi entry nahi" text="Pehli sale ya kharcha record karo." />
        ) : (
          <div className="list">
            {data.recent.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} />
            ))}
          </div>
        )}
      </section>

      {reminderOpen ? (
        <Modal
          title="Naya reminder"
          onClose={() => setReminderOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setReminderOpen(false)}>
                Cancel
              </button>
              <button type="submit" form="reminder-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          }
        >
          <form id="reminder-form" onSubmit={saveReminder} className="form">
            <div className="field">
              <label className="label" htmlFor="reminder-title">Kya yaad dilana hai?</label>
              <input
                id="reminder-title"
                className="input"
                value={reminderTitle}
                onChange={(event) => setReminderTitle(event.target.value)}
                placeholder="Supplier ko call karna"
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="reminder-due">Kab (optional)</label>
              <input
                id="reminder-due"
                className="input"
                type="datetime-local"
                value={reminderDue}
                onChange={(event) => setReminderDue(event.target.value)}
              />
            </div>
            {reminderError ? <p className="form-error">{reminderError}</p> : null}
            <p className="muted small">
              Browser notifications optional hain aur har browser mein reliable nahi hoti.
            </p>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
