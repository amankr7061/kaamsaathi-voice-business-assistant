import { useCallback, useEffect, useState } from 'react';
import BottomNav from './components/BottomNav.jsx';
import CalculatorModal from './components/CalculatorModal.jsx';
import Modal from './components/Modal.jsx';
import QuickSaleModal from './components/QuickSaleModal.jsx';
import RemindersModal from './components/RemindersModal.jsx';
import Toast from './components/Toast.jsx';
import TranslatePanel from './components/TranslatePanel.jsx';
import { IconBell, IconGlobe, IconHandshake } from './components/Icons.jsx';
import AuthPage from './pages/AuthPage.jsx';
import ChatPage from './pages/ChatPage.jsx';
import HomePage from './pages/HomePage.jsx';
import KhataPage from './pages/KhataPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import StockPage from './pages/StockPage.jsx';
import { api, setUnauthorizedHandler } from './services/api.js';
import { LANGUAGE_BY_CODE, SUPPORTED_LANGUAGES } from './utils/languageDetector.js';

export default function App() {
  const [authState, setAuthState] = useState('checking'); // 'checking' | 'unauthenticated' | 'authenticated'
  const [authInfo, setAuthInfo] = useState(null);

  const [activeTab, setActiveTab] = useState('home');
  const [subPage, setSubPage] = useState(null);
  const [chatConfig, setChatConfig] = useState({ mode: 'business', text: '', autoFocus: false });

  const [settings, setSettings] = useState(null);
  const [health, setHealth] = useState(null);
  const [activeLanguage, setActiveLanguage] = useState('hi');
  const [autoDetectedBadge, setAutoDetectedBadge] = useState('');
  const [pendingRemindersCount, setPendingRemindersCount] = useState(0);

  const [calcOpen, setCalcOpen] = useState(false);
  const [quickSaleOpen, setQuickSaleOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [translateModalOpen, setTranslateModalOpen] = useState(false);
  const [translateSeedText, setTranslateSeedText] = useState('');

  const [toast, setToast] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const notify = useCallback((message, tone = 'success') => {
    setToast({ message, tone, id: Date.now() });
  }, []);

  const refreshAll = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthState('unauthenticated');
      setAuthInfo(null);
      setSettings(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setAuthInfo(res);
        setAuthState('authenticated');
      })
      .catch(() => {
        setAuthInfo(null);
        setAuthState('unauthenticated');
      });
  }, []);

  useEffect(() => {
    if (authState !== 'authenticated') return;
    Promise.all([api.settings(), api.health(), api.reminders(false)])
      .then(([s, h, rem]) => {
        setSettings(s);
        setActiveLanguage(s.preferredLanguage || 'hi');
        setHealth(h);
        setPendingRemindersCount((rem || []).length);
      })
      .catch(() => {});
  }, [authState, refreshKey]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  async function handleLogout() {
    await api.logout().catch(() => {});
    setAuthInfo(null);
    setSettings(null);
    setSubPage(null);
    setActiveTab('home');
    setAuthState('unauthenticated');
    notify('Signed out safely.');
  }

  function handleAuthenticated(res) {
    setAuthInfo(res);
    setAuthState('authenticated');
    setSubPage(null);
    setActiveTab('home');
    refreshAll();
    notify(`Signed in to ${res.shop.name}.`);
  }

  async function handleLanguageSelect(nextValue) {
    if (nextValue === 'auto') {
      setAutoDetectedBadge('Auto');
      if (settings) {
        const updated = await api.updateSettings({ autoDetectLanguage: true }).catch(() => null);
        if (updated) setSettings(updated);
      }
      return;
    }
    setActiveLanguage(nextValue);
    setAutoDetectedBadge('');
    try {
      const updated = await api.updateSettings({ preferredLanguage: nextValue });
      setSettings(updated);
      notify(`Language set to ${LANGUAGE_BY_CODE[nextValue]?.name || nextValue}.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function handleDetectedLanguage(code) {
    if (!code || !LANGUAGE_BY_CODE[code]) return;
    setActiveLanguage(code);
    setAutoDetectedBadge(`Auto: ${LANGUAGE_BY_CODE[code].nativeName}`);
  }

  async function handleUpdateSettings(patch) {
    const updated = await api.updateSettings(patch);
    setSettings(updated);
    if (updated.preferredLanguage) setActiveLanguage(updated.preferredLanguage);
    refreshAll();
  }

  function navigateTab(tab) {
    setSubPage(null);
    setActiveTab(tab);
  }

  function launchVoiceCommand(text = '', autoFocus = false) {
    setSubPage(null);
    setChatConfig({ mode: 'business', text, autoFocus });
    setActiveTab('chat');
  }

  function openTranslate(seedText = '') {
    setTranslateSeedText(seedText);
    setTranslateModalOpen(true);
  }

  if (authState === 'checking') {
    return (
      <div className="auth-shell">
        <div className="card auth-card">
          <p className="muted">Checking secure session...</p>
        </div>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <>
        <AuthPage onAuthenticated={handleAuthenticated} />
        {toast ? (
          <Toast
            key={toast.id}
            message={toast.message}
            tone={toast.tone}
            onClose={() => setToast(null)}
          />
        ) : null}
      </>
    );
  }

  const autoDetectEnabled = settings?.autoDetectLanguage ?? true;
  const voiceReplyEnabled = settings?.voiceReply ?? true;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="top-header">
        <div className="brand-block">
          <IconHandshake size={34} />
          <div>
            <p className="brand-title">{settings?.shopName || authInfo?.shop?.name || 'KaamSaathi'}</p>
            <p className="brand-tagline">Your Business Partner, Just a Conversation Away</p>
          </div>
        </div>

        <div className="header-controls">
          <label className="lang-select-pill" aria-label="Preferred or auto-detected language">
            <IconGlobe size={16} />
            <select
              value={autoDetectedBadge === 'Auto' ? 'auto' : activeLanguage}
              onChange={(e) => handleLanguageSelect(e.target.value)}
            >
              <option value="auto">Auto</option>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="bell-btn"
            onClick={() => setRemindersOpen(true)}
            aria-label={`Notifications and reminders (${pendingRemindersCount} pending)`}
          >
            <IconBell size={20} />
            {pendingRemindersCount > 0 ? (
              <span className="bell-dot" aria-hidden="true">
                {pendingRemindersCount > 9 ? '9+' : pendingRemindersCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            className="btn btn-sm btn-outline logout-pill"
            onClick={handleLogout}
          >
            Logout
          </button>
        </div>
      </header>

      {autoDetectedBadge && autoDetectedBadge !== 'Auto' ? (
        <div className="auto-lang-banner" role="status">
          <span>Language auto-selected from speech/text: <strong>{autoDetectedBadge.replace('Auto: ', '')}</strong></span>
        </div>
      ) : null}

      <div className="app-layout">
        <main id="main-content" className="main-content">
          {subPage === 'khata' ? (
            <KhataPage
              refreshKey={refreshKey}
              onBack={() => setSubPage(null)}
              onSaved={refreshAll}
              notify={notify}
            />
          ) : subPage === 'stock' ? (
            <StockPage
              refreshKey={refreshKey}
              onBack={() => setSubPage(null)}
              onSaved={refreshAll}
              notify={notify}
            />
          ) : activeTab === 'home' ? (
            <HomePage
              refreshKey={refreshKey}
              activeLanguage={activeLanguage}
              autoDetectEnabled={autoDetectEnabled}
              onDetectedLanguage={handleDetectedLanguage}
              onNavigateTab={navigateTab}
              onOpenSubPage={setSubPage}
              onOpenCalculator={() => setCalcOpen(true)}
              onOpenQuickSale={() => setQuickSaleOpen(true)}
              onOpenTranslate={openTranslate}
              onLaunchVoiceCommand={launchVoiceCommand}
            />
          ) : activeTab === 'reports' ? (
            <ReportsPage
              refreshKey={refreshKey}
              notify={notify}
              onSaved={refreshAll}
            />
          ) : activeTab === 'chat' ? (
            <ChatPage
              key={`${chatConfig.mode}-${chatConfig.text}`}
              initialMode={chatConfig.mode}
              initialText={chatConfig.text}
              autoFocusInput={chatConfig.autoFocus}
              activeLanguage={activeLanguage}
              preferredLanguage={settings?.preferredLanguage || activeLanguage}
              autoDetectEnabled={autoDetectEnabled}
              voiceReplyEnabled={voiceReplyEnabled}
              onDetectedLanguage={handleDetectedLanguage}
              onOpenSubPage={setSubPage}
              onNavigateTab={navigateTab}
              onSaved={refreshAll}
              notify={notify}
            />
          ) : (
            <ProfilePage
              auth={authInfo}
              settings={settings}
              health={health}
              onUpdateSettings={handleUpdateSettings}
              onLogout={handleLogout}
              onOpenSubPage={setSubPage}
              onOpenCalculator={() => setCalcOpen(true)}
              notify={notify}
            />
          )}
        </main>

        <BottomNav activeTab={activeTab} onSelect={navigateTab} />
      </div>

      {calcOpen ? <CalculatorModal onClose={() => setCalcOpen(false)} /> : null}
      {quickSaleOpen ? (
        <QuickSaleModal
          onClose={() => setQuickSaleOpen(false)}
          onSaved={refreshAll}
          notify={notify}
        />
      ) : null}
      {remindersOpen ? (
        <RemindersModal
          onClose={() => setRemindersOpen(false)}
          onSaved={refreshAll}
          notify={notify}
        />
      ) : null}
      {translateModalOpen ? (
        <Modal title="Language Translator" onClose={() => setTranslateModalOpen(false)}>
          <TranslatePanel
            preferredLanguage={settings?.preferredLanguage || activeLanguage}
            autoDetectEnabled={autoDetectEnabled}
            onDetectedLanguage={handleDetectedLanguage}
            initialText={translateSeedText}
          />
        </Modal>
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
