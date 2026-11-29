import { useState } from 'react';
import Modal from './Modal.jsx';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { formatDateTime } from '../utils/date.js';

export default function RemindersModal({ onClose, onSaved, notify }) {
  const { data: reminders, loading, error, reload } = useApi(() => api.reminders(true), []);
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  async function addReminder(e) {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Write a reminder note first.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      await api.createReminder({
        title: title.trim(),
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      });
      setTitle('');
      setDueAt('');
      notify?.('Reminder saved.');
      reload();
      onSaved?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleReminder(item) {
    try {
      await api.updateReminder(item.id, { completed: !item.completedAt });
      reload();
      onSaved?.();
    } catch (err) {
      notify?.(err.message, 'error');
    }
  }

  return (
    <Modal title="Reminders & Alerts" onClose={onClose}>
      <form className="stack-form" onSubmit={addReminder}>
        <label className="field">
          <span>New Reminder</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Call milk supplier at 9 AM"
          />
        </label>
        <label className="field">
          <span>Due Date & Time (optional)</span>
          <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
        </label>
        {formError ? <p className="inline-error">{formError}</p> : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Adding...' : 'Add Reminder'}
        </button>
      </form>

      <p className="muted tiny">
        Note: Reminders are stored in-app. Browser background alarms depend on device/browser permissions.
      </p>

      {loading ? <p className="muted small">Loading reminders...</p> : null}
      {error ? <p className="inline-error">{error.message}</p> : null}

      <ul className="item-list">
        {(reminders || []).map((item) => (
          <li key={item.id} className={`list-row${item.completedAt ? ' is-muted' : ''}`}>
            <div>
              <p className="row-title">{item.title}</p>
              <p className="muted tiny">
                {item.dueAt ? `Due: ${formatDateTime(item.dueAt)}` : 'No due time'}
                {item.completedAt ? ' · Completed' : ''}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => toggleReminder(item)}
            >
              {item.completedAt ? 'Reopen' : 'Done'}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
