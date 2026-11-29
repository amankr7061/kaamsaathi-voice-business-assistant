import { useState } from 'react';
import { IconHandshake } from '../components/Icons.jsx';
import { api } from '../services/api.js';

export default function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [shopName, setShopName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submitAuth(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res =
        mode === 'login'
          ? await api.login({ username, password })
          : await api.register({ name, username, shopName, password });
      onAuthenticated?.(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function signInDemo() {
    setBusy(true);
    setError('');
    try {
      const res = await api.login({ username: '9800000000', password: 'demo1234' });
      onAuthenticated?.(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="card auth-card">
        <div className="auth-brand">
          <IconHandshake size={42} />
          <div>
            <h1 className="auth-title">KaamSaathi</h1>
            <p className="muted small">Your Business Partner, Just a Conversation Away</p>
          </div>
        </div>

        <p className="muted small">
          Sign in to access your private shop database. Each shop account keeps its own isolated customers, udhaar, inventory, and sales records.
        </p>

        <div className="segmented" role="tablist" aria-label="Account mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`seg-btn${mode === 'login' ? ' active' : ''}`}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`seg-btn${mode === 'register' ? ' active' : ''}`}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Create Shop
          </button>
        </div>

        <form className="stack-form" onSubmit={submitAuth}>
          {mode === 'register' ? (
            <>
              <label className="field">
                <span>Your Name *</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aman Kumar"
                  required
                />
              </label>
              <label className="field">
                <span>Shop Name *</span>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Kumar General Store"
                  required
                />
              </label>
            </>
          ) : null}

          <label className="field">
            <span>Phone Number or Username *</span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. 9800000000"
              autoComplete="username"
              required
            />
          </label>

          <label className="field">
            <span>Password *</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>

          {error ? <p className="inline-error">{error}</p> : null}

          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In to Shop' : 'Create Isolated Shop'}
          </button>
        </form>

        <div className="auth-demo-box">
          <p className="muted tiny">
            Want to test with fictional demo records (<em>Sharma Kirana Store</em>)?
          </p>
          <button
            type="button"
            className="btn btn-soft btn-full"
            onClick={signInDemo}
            disabled={busy}
          >
            Sign In to Demo Shop (9800000000 / demo1234)
          </button>
        </div>
      </div>
    </div>
  );
}
