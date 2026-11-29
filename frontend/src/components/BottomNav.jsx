import { IconChart, IconChat, IconHome, IconUser } from './Icons.jsx';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', Icon: IconHome },
  { id: 'reports', label: 'Reports', Icon: IconChart },
  { id: 'chat', label: 'Chat', Icon: IconChat },
  { id: 'profile', label: 'Profile', Icon: IconUser },
];

export default function BottomNav({ activeTab, onSelect }) {
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {NAV_ITEMS.map(({ id, label, Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            className={`nav-item${active ? ' active' : ''}`}
            onClick={() => onSelect(id)}
            aria-current={active ? 'page' : undefined}
          >
            <Icon size={22} />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
