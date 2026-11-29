import { useEffect, useState } from 'react';
import { SUPPORTED_LANGUAGES } from '../utils/languageDetector.js';

export default function ProfilePage({
  auth,
  settings,
  health,
  onUpdateSettings,
  onLogout,
  onOpenSubPage,
  onOpenCalculator,
  notify,
}) {
  const [shopName, setShopName] = useState(settings?.shopName || auth?.shop?.name || 'Sharma Kirana Store');
  const [preferredLanguage, setPreferredLanguage] = useState(settings?.preferredLanguage || 'hi');
  const [autoDetectLanguage, setAutoDetectLanguage] = useState(settings?.autoDetectLanguage ?? true);
  const [voiceReply, setVoiceReply] = useState(settings?.voiceReply ?? true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setShopName(settings.shopName);
    setPreferredLanguage(settings.preferredLanguage);
    setAutoDetectLanguage(settings.autoDetectLanguage);
    setVoiceReply(settings.voiceReply);
  }, [settings]);

  async function savePreferences(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await onUpdateSettings({
        shopName,
        preferredLanguage,
        autoDetectLanguage,
        voiceReply,
      });
      notify?.('Shop settings saved.');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Profile &amp; Settings</h1>
        <button type="button" className="btn btn-sm btn-outline" onClick={onLogout}>
          Logout
        </button>
      </div>

      <section className="card">
        <h2 className="section-title">Signed-in Account</h2>
        <p className="row-title">{auth?.user?.name || 'Shop Owner'}</p>
        <p className="muted small">
          Username: <strong>{auth?.user?.username}</strong> · Shop ID #{auth?.shop?.id} ({auth?.shop?.role})
        </p>
        <div style={{ marginTop: '10px' }}>
          <button type="button" className="btn btn-outline btn-full" onClick={onLogout}>
            Sign Out (Logout)
          </button>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">Shop &amp; Language Preferences</h2>
        <form className="stack-form" onSubmit={savePreferences}>
          <label className="field">
            <span>Shop Name</span>
            <input
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Preferred Language (7 supported)</span>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.nativeName})
                </option>
              ))}
            </select>
          </label>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={autoDetectLanguage}
              onChange={(e) => setAutoDetectLanguage(e.target.checked)}
            />
            <span>Auto-select language when speaking or typing</span>
          </label>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={voiceReply}
              onChange={(e) => setVoiceReply(e.target.checked)}
            />
            <span>Speak short confirmation after saving or querying</span>
          </label>

          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      </section>

      <section className="card">
        <h2 className="section-title">AI &amp; Voice Service Status</h2>
        <div className="status-panel">
          <p>
            <strong>Gemini Backend Service:</strong>{' '}
            {health?.aiConfigured ? (
              <span className="text-success">Configured &amp; ready</span>
            ) : (
              <span className="text-warn">AI service is not configured (running in offline fallback mode)</span>
            )}
          </p>
          <p className="muted tiny">
            Core shop billing, udhaar khata, inventory, calculator, and deterministic voice parsing always work without an API key.
          </p>
        </div>

        <div className="btn-row">
          <button type="button" className="btn btn-outline" onClick={() => onOpenSubPage('khata')}>
            Open Udhaar Khata
          </button>
          <button type="button" className="btn btn-outline" onClick={() => onOpenSubPage('stock')}>
            Open Stock Details
          </button>
          <button type="button" className="btn btn-outline" onClick={onOpenCalculator}>
            Price Calculator
          </button>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">Database Security &amp; Isolation</h2>
        <p className="muted small">
          All business endpoints require a verified HttpOnly session cookie, and every customer, product, transaction, and reminder query is isolated by your shop ID.
        </p>
      </section>
    </div>
  );
}
