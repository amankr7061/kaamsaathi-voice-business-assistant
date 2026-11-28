import { IconX } from './Icons.jsx';

export default function Toast({ message, tone = 'success', onClose }) {
  return (
    <div className={`toast toast-${tone}`} role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" className="btn btn-icon toast-close" onClick={onClose} aria-label="Dismiss">
        <IconX size={16} />
      </button>
    </div>
  );
}
