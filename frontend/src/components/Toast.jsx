export default function Toast({ message, tone = 'success', onClose }) {
  return (
    <div className={`toast toast-${tone}`} role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" className="toast-close" onClick={onClose} aria-label="Dismiss message">
        ×
      </button>
    </div>
  );
}
