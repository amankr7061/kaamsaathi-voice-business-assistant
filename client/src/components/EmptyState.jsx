export default function EmptyState({ title, text, action, icon: Icon }) {
  return (
    <div className="empty">
      {Icon ? (
        <span className="empty-icon">
          <Icon size={26} />
        </span>
      ) : null}
      <p className="empty-title">{title}</p>
      {text ? <p className="muted small">{text}</p> : null}
      {action ?? null}
    </div>
  );
}
