import { dayLabel, formatTime } from '../utils/date.js';
import { formatPaise } from '../utils/money.js';

const META = {
  sale: { label: 'Sale', tone: 'sale', sign: '+' },
  credit: { label: 'Udhaar', tone: 'credit', sign: '+' },
  payment: { label: 'Payment', tone: 'payment', sign: '+' },
  expense: { label: 'Kharcha', tone: 'expense', sign: '−' },
  reversal: { label: 'Reversal', tone: 'muted', sign: '' },
};

export default function TransactionRow({ tx, onReverse }) {
  const meta = META[tx.type] ?? { label: tx.type, tone: 'muted', sign: '' };
  const canReverse = onReverse && tx.status === 'posted' && tx.type !== 'reversal';

  return (
    <div className="row">
      <span className={`row-dot dot-${meta.tone}`} aria-hidden="true" />
      <div className="row-main">
        <p className="row-title">
          {meta.label}
          {tx.customerName ? <span className="muted"> · {tx.customerName}</span> : null}
        </p>
        <p className="row-sub">
          {dayLabel(tx.occurredAt)} · {formatTime(tx.occurredAt)}
          {tx.category ? ` · ${tx.category}` : ''}
          {tx.status === 'reversed' ? ' · reversed' : ''}
        </p>
      </div>
      <div className="row-end">
        <span className={`amount amount-${meta.tone}`}>
          {meta.sign}
          {formatPaise(tx.amountPaise)}
        </span>
        {canReverse ? (
          <button type="button" className="link-button small" onClick={() => onReverse(tx)}>
            Reverse
          </button>
        ) : null}
      </div>
    </div>
  );
}
