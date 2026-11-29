import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';
import {
  createSpeechRecognizer,
  hasVoiceForLanguage,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  speechErrorMessage,
} from '../services/speech.js';
import {
  detectSpokenLanguage,
  LANGUAGE_BY_CODE,
  SUPPORTED_LANGUAGES,
} from '../utils/languageDetector.js';
import { IconMic, IconSpeaker, IconTranslate } from './Icons.jsx';

export default function TranslatePanel({
  preferredLanguage = 'hi',
  autoDetectEnabled = true,
  onDetectedLanguage,
  initialText = '',
}) {
  const [inputText, setInputText] = useState(initialText);
  const [sourceLang, setSourceLang] = useState('auto');
  const [targetLang, setTargetLang] = useState(preferredLanguage);
  const [detectedInfo, setDetectedInfo] = useState(null);
  const [translatedText, setTranslatedText] = useState('');
  const [providerNotice, setProviderNotice] = useState('');
  const [listening, setListening] = useState(false);
  const [micExplain, setMicExplain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const recognizerRef = useRef(null);
  const recognitionSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();

  useEffect(() => {
    setTargetLang(preferredLanguage);
  }, [preferredLanguage]);

  useEffect(() => {
    return () => {
      try {
        recognizerRef.current?.abort?.();
      } catch {
        /* ignore */
      }
      window.speechSynthesis?.cancel?.();
    };
  }, []);

  function handleTextChange(nextValue) {
    setInputText(nextValue);
    if (autoDetectEnabled && sourceLang === 'auto' && nextValue.trim()) {
      const detected = detectSpokenLanguage(nextValue, targetLang);
      setDetectedInfo(detected);
      onDetectedLanguage?.(detected.code);
    }
  }

  function startSpeechCapture() {
    setError('');
    if (!recognitionSupported) {
      setMicExplain('Speech recognition is unavailable in this browser. Type your sentence below.');
      return;
    }
    if (listening) {
      recognizerRef.current?.stop?.();
      setListening(false);
      return;
    }
    setMicExplain('Microphone permission is only used while listening to translate your sentence. Audio is not saved.');
    const hintLang = sourceLang === 'auto' ? (detectedInfo?.code || 'hi') : sourceLang;
    const recognizer = createSpeechRecognizer({
      languageCode: hintLang,
      onInterim: (text) => {
        setInputText(text);
        if (autoDetectEnabled) {
          const det = detectSpokenLanguage(text, hintLang);
          setDetectedInfo(det);
          onDetectedLanguage?.(det.code);
        }
      },
      onFinal: (text) => {
        setInputText(text);
        if (autoDetectEnabled) {
          const det = detectSpokenLanguage(text, hintLang);
          setDetectedInfo(det);
          onDetectedLanguage?.(det.code);
        }
      },
      onError: (code) => {
        setError(speechErrorMessage(code));
        setListening(false);
      },
      onEnd: () => {
        setListening(false);
      },
    });
    if (!recognizer) return;
    recognizerRef.current = recognizer;
    setListening(true);
    try {
      recognizer.start();
    } catch {
      setListening(false);
      setError('Could not start speech recognition. Please use typed input.');
    }
  }

  async function runTranslate(e) {
    e?.preventDefault();
    if (!inputText.trim()) {
      setError('Speak or type a sentence to translate.');
      return;
    }
    setBusy(true);
    setError('');
    setProviderNotice('');
    try {
      const res = await api.translate({
        text: inputText.trim(),
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
      });
      setTranslatedText(res.translatedText || '');
      setDetectedInfo(res.detectedSource);
      if (res.sourceLanguage) onDetectedLanguage?.(res.sourceLanguage);
      if (res.notice) setProviderNotice(res.notice);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function handleSpeakTranslation() {
    if (!translatedText.trim()) return;
    if (!ttsSupported || !hasVoiceForLanguage(targetLang)) {
      setProviderNotice(
        `Text-to-speech voice for ${LANGUAGE_BY_CODE[targetLang]?.name || targetLang} is unavailable on this device. You can still read or copy the text.`,
      );
      return;
    }
    speakText(translatedText, targetLang);
  }

  async function handleCopy() {
    if (!translatedText) return;
    try {
      await navigator.clipboard.writeText(translatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setProviderNotice('Copy failed — select and copy the text box manually.');
    }
  }

  return (
    <div className="translate-panel">
      <div className="isolation-banner" role="note">
        <IconTranslate size={18} />
        <span>
          <strong>Translation only:</strong> Translating a customer sentence never creates or changes any sale, udhaar, or stock record.
        </span>
      </div>

      <form className="stack-form" onSubmit={runTranslate}>
        <div className="form-grid">
          <label className="field">
            <span>Source Language</span>
            <select value={sourceLang} onChange={(e) => setSourceLang(e.target.value)}>
              <option value="auto">
                Auto-detect{detectedInfo?.code ? ` (${LANGUAGE_BY_CODE[detectedInfo.code]?.name})` : ''}
              </option>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.nativeName})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Target Language (1-tap override)</span>
            <select value={targetLang} onChange={(e) => setTargetLang(e.target.value)}>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.nativeName})
                </option>
              ))}
            </select>
          </label>
        </div>

        {detectedInfo && sourceLang === 'auto' ? (
          <p className="muted tiny">
            Detected source: <strong>{LANGUAGE_BY_CODE[detectedInfo.code]?.name}</strong>
            {detectedInfo.needsManualChoice || detectedInfo.needsManualSelection
              ? ' (low confidence — choose source manually if needed)'
              : ''}
          </p>
        ) : null}

        <label className="field">
          <span>Customer or Shopkeeper Sentence</span>
          <textarea
            rows="3"
            value={inputText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Speak or type e.g. Mujhe 5 kilo chawal ka daam bataye?"
          />
        </label>

        {micExplain ? <p className="muted tiny">{micExplain}</p> : null}
        {error ? <p className="inline-error">{error}</p> : null}

        <div className="btn-row">
          <button
            type="button"
            className={`btn btn-outline${listening ? ' is-listening' : ''}`}
            onClick={startSpeechCapture}
          >
            <IconMic size={18} />
            <span>{listening ? 'Stop Mic' : 'Speak'}</span>
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Translating...' : 'Translate'}
          </button>
        </div>
      </form>

      {providerNotice ? (
        <p className="notice-box small" role="status">
          {providerNotice}
        </p>
      ) : null}

      {translatedText ? (
        <div className="translated-card">
          <label className="field">
            <span>Translated Text (editable)</span>
            <textarea
              rows="3"
              value={translatedText}
              onChange={(e) => setTranslatedText(e.target.value)}
            />
          </label>
          <div className="btn-row">
            <button type="button" className="btn btn-outline" onClick={handleCopy}>
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button type="button" className="btn btn-accent" onClick={handleSpeakTranslation}>
              <IconSpeaker size={18} />
              <span>Play Voice</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
