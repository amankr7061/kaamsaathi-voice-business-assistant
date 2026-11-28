import { IconBook, IconBox, IconClock, IconHome, IconMic } from './Icons.jsx';

const items = [
  { id: 'home', label: 'Home', Icon: IconHome },
  { id: 'khata', label: 'Khata', Icon: IconBook },
  { id: 'talk', label: 'Bol', talk: true },
  { id: 'stock', label: 'Stock', Icon: IconBox },
  { id: 'history', label: 'History', Icon: IconClock },
];

export default function BottomNav({ view, onNavigate, onTalk }) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      {items.map((item) => {
        if (item.talk) {
          return (
            <button
              key="talk"
              type="button"
              className="talk-fab"
              onClick={onTalk}
              aria-label="Speak a command"
            >
              <IconMic size={28} />
              <span>Bol</span>
            </button>
          );
        }
        const active = view === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item${active ? ' active' : ''}`}
            onClick={() => onNavigate(item.id)}
            aria-current={active ? 'page' : undefined}
          >
            <item.Icon size={22} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
