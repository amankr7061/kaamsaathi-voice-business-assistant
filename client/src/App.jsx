import { useCallback, useEffect, useState } from 'react';
import BottomNav from './components/BottomNav.jsx';
import VoiceSheet from './components/VoiceSheet.jsx';
import Toast from './components/Toast.jsx';
import Home from './pages/Home.jsx';
import Khata from './pages/Khata.jsx';
import Stock from './pages/Stock.jsx';
import History from './pages/History.jsx';

export default function App() {
  const [view, setView] = useState('home');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const notify = useCallback((message, tone = 'success') => {
    setToast({ message, tone, id: Date.now() });
  }, []);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">क</span>
          <div>
            <p className="brand-name">KaamSaathi</p>
            <p className="brand-sub">Your business partner</p>
          </div>
        </div>
        <span className="demo-chip">Demo data</span>
      </header>

      <main id="main" className="main">
        {view === 'home' ? (
          <Home
            refreshKey={refreshKey}
            onNavigate={setView}
            onTalk={() => setVoiceOpen(true)}
            notify={notify}
          />
        ) : null}
        {view === 'khata' ? <Khata refreshKey={refreshKey} notify={notify} /> : null}
        {view === 'stock' ? <Stock refreshKey={refreshKey} notify={notify} /> : null}
        {view === 'history' ? <History refreshKey={refreshKey} notify={notify} /> : null}
      </main>

      <BottomNav view={view} onNavigate={setView} onTalk={() => setVoiceOpen(true)} />

      {voiceOpen ? (
        <VoiceSheet
          onClose={() => setVoiceOpen(false)}
          onSaved={refresh}
          notify={notify}
        />
      ) : null}

      {toast ? (
        <Toast
          key={toast.id}
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      ) : null}
    </div>
  );
}
