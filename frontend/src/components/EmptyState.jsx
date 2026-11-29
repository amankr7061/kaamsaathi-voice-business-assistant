export default function EmptyState({ title, description, action = null }) {
  return (
    <div className="empty-state">
      <p className="empty-title">{title}</p>
      {description ? <p className="muted small">{description}</p> : null}
      {action}
    </div>
  );
}
