import { useState } from 'react';
import BusinessVoicePanel from '../components/BusinessVoicePanel.jsx';
import TranslatePanel from '../components/TranslatePanel.jsx';

export default function ChatPage({
  initialMode = 'business',
  initialText = '',
  autoFocusInput = false,
  activeLanguage,
  preferredLanguage,
  autoDetectEnabled,
  voiceReplyEnabled,
  onDetectedLanguage,
  onOpenSubPage,
  onNavigateTab,
  onSaved,
  notify,
}) {
  const [mode, setMode] = useState(initialMode);

  return (
    <div className="page">
      <div className="page-head">
        <h1>{mode === 'business' ? 'AI Shop Assistant' : 'Customer Translator'}</h1>
      </div>

      <div className="segmented" role="tablist" aria-label="Assistant mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'business'}
          className={`seg-btn${mode === 'business' ? ' active' : ''}`}
          onClick={() => setMode('business')}
        >
          Shop Agent (Voice/Chat)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'translate'}
          className={`seg-btn${mode === 'translate' ? ' active' : ''}`}
          onClick={() => setMode('translate')}
        >
          Translate Speech/Text
        </button>
      </div>

      <div className="card">
        {mode === 'business' ? (
          <BusinessVoicePanel
            activeLanguage={activeLanguage}
            autoDetectEnabled={autoDetectEnabled}
            voiceReplyEnabled={voiceReplyEnabled}
            onDetectedLanguage={onDetectedLanguage}
            onOpenSubPage={onOpenSubPage}
            onNavigateTab={onNavigateTab}
            onSaved={onSaved}
            notify={notify}
            initialTranscript={initialText}
            autoFocusInput={autoFocusInput}
          />
        ) : (
          <TranslatePanel
            preferredLanguage={preferredLanguage}
            autoDetectEnabled={autoDetectEnabled}
            onDetectedLanguage={onDetectedLanguage}
            initialText={initialText}
          />
        )}
      </div>
    </div>
  );
}
