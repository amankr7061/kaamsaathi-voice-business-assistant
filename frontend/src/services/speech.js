import { LANGUAGE_BY_CODE } from '../utils/languageDetector.js';

export function getSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported() {
  return Boolean(getSpeechRecognition());
}

export function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function hasVoiceForLanguage(code) {
  if (!isSpeechSynthesisSupported()) return false;
  const bcp47 = LANGUAGE_BY_CODE[code]?.bcp47 || 'hi-IN';
  const voices = window.speechSynthesis.getVoices?.() || [];
  if (voices.length === 0) return true; // Browser voices load lazily on first speak()
  const prefix = bcp47.split('-')[0].toLowerCase();
  return voices.some((v) => v.lang?.toLowerCase().startsWith(prefix));
}

export function createSpeechRecognizer({
  languageCode = 'hi',
  onInterim,
  onFinal,
  onError,
  onEnd,
} = {}) {
  const Recognition = getSpeechRecognition();
  if (!Recognition) return null;

  const recognizer = new Recognition();
  recognizer.lang = LANGUAGE_BY_CODE[languageCode]?.bcp47 || 'hi-IN';
  recognizer.continuous = false;
  recognizer.interimResults = true;
  recognizer.maxAlternatives = 1;

  let finalText = '';

  recognizer.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else interim += result[0].transcript;
    }
    const combined = (finalText + interim).trim();
    onInterim?.(combined);
    if (finalText.trim()) onFinal?.(finalText.trim());
  };

  recognizer.onerror = (event) => {
    onError?.(event.error || 'speech_error');
  };

  recognizer.onend = () => {
    onEnd?.();
  };

  return recognizer;
}

export function speakText(text, languageCode = 'hi') {
  if (!isSpeechSynthesisSupported() || !text) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = LANGUAGE_BY_CODE[languageCode]?.bcp47 || 'hi-IN';
  utterance.rate = 0.96;
  window.speechSynthesis.speak(utterance);
  return true;
}

export function speechErrorMessage(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was denied. You can type your command or sentence anytime below.';
    case 'no-speech':
      return 'No speech detected. Try tapping the mic again or type directly.';
    case 'audio-capture':
      return 'No microphone was found on this device. Please use typed input.';
    case 'network':
      return 'Browser speech recognition needs an internet connection. Typed input works offline.';
    default:
      return 'Voice capture is unavailable on this browser right now. Use typed input below.';
  }
}
