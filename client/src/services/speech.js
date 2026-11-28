export function getSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isSpeechSupported() {
  return Boolean(getSpeechRecognition());
}

export function createRecognizer({ lang = 'hi-IN', onInterim, onFinal, onError, onEnd } = {}) {
  const Recognition = getSpeechRecognition();
  if (!Recognition) return null;

  const recognizer = new Recognition();
  recognizer.lang = lang;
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
    onInterim?.((finalText + interim).trim());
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

export function speak(text, lang = 'hi-IN') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = 0.95;
  window.speechSynthesis.speak(utterance);
}

export function speechErrorMessage(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied. Type your command instead.';
    case 'no-speech':
      return 'Kuch sunai nahi diya. Try again or type it.';
    case 'audio-capture':
      return 'No microphone found. Type your command instead.';
    case 'network':
      return 'Speech recognition needs a network connection in this browser.';
    default:
      return 'Voice input is not available right now. Type your command instead.';
  }
}
