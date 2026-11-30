import { useEffect, useRef, useState } from 'react';
import CompactSparkChart from '../components/CompactSparkChart.jsx';
import EmptyState from '../components/EmptyState.jsx';
import {
  IconBook,
  IconBox,
  IconCalculator,
  IconCart,
  IconChart,
  IconKeyboard,
  IconMic,
  IconSettings,
  IconTranslate,
  IconTrend,
  IconWave,
} from '../components/Icons.jsx';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import {
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
  speechErrorMessage,
} from '../services/speech.js';
import { detectSpokenLanguage, LANGUAGE_BY_CODE } from '../utils/languageDetector.js';
import { formatPaise } from '../utils/money.js';

export default function HomePage({
  refreshKey,
  activeLanguage,
  autoDetectEnabled,
  onDetectedLanguage,
  onNavigateTab,
  onOpenSubPage,
  onOpenCalculator,
  onOpenQuickSale,
  onOpenTranslate,
  onLaunchVoiceCommand,
}) {
  const { data, loading, error, reload } = useApi(
    () => api.dashboard('today'),
    [refreshKey],
  );

  const [listening, setListening] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceStatusNote, setVoiceStatusNote] = useState('');
  const [detectedCode, setDetectedCode] = useState('');
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const recognizerRef = useRef(null);
  const dragStartYRef = useRef(0);
  const dragMovedRef = useRef(false);

  useEffect(() => {
    return () => {
      try {
        recognizerRef.current?.abort?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  function handleHomeMic() {
    setVoiceStatusNote('');
    if (!isSpeechRecognitionSupported()) {
      setVoiceStatusNote('Browser speech recognition is unavailable here — opening typed command mode.');
      onLaunchVoiceCommand('');
      return;
    }
    if (listening) {
      recognizerRef.current?.stop?.();
      setListening(false);
      if (liveTranscript.trim()) {
        onLaunchVoiceCommand(liveTranscript.trim());
      }
      return;
    }

    setVoiceStatusNote('Microphone permission is used only while listening. Audio is not stored.');
    const recognizer = createSpeechRecognizer({
      languageCode: activeLanguage,
      onInterim: (text) => {
        setLiveTranscript(text);
        if (autoDetectEnabled && text.trim()) {
          const det = detectSpokenLanguage(text, activeLanguage);
          setDetectedCode(det.code);
          onDetectedLanguage?.(det.code);
        }
      },
      onFinal: (text) => {
        setLiveTranscript(text);
        if (autoDetectEnabled && text.trim()) {
          const det = detectSpokenLanguage(text, activeLanguage);
          setDetectedCode(det.code);
          onDetectedLanguage?.(det.code);
        }
        setListening(false);
        onLaunchVoiceCommand(text);
      },
      onError: (code) => {
        setVoiceStatusNote(speechErrorMessage(code));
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
      setVoiceStatusNote('Could not start microphone. Use Type to enter your command.');
    }
  }

  function handleSheetPointerDown(e) {
    dragStartYRef.current = e.clientY;
    dragMovedRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function handleSheetPointerMove(e) {
    if (!isDragging) return;
    const rawDelta = e.clientY - dragStartYRef.current;
    if (Math.abs(rawDelta) > 6) dragMovedRef.current = true;
    const clamped = sheetExpanded
      ? Math.max(-40, Math.min(340, rawDelta))
      : Math.max(-340, Math.min(40, rawDelta));
    setDragOffsetY(clamped);
  }

  function handleSheetPointerUp() {
    if (!isDragging) return;
    setIsDragging(false);
    if (!dragMovedRef.current) {
      setSheetExpanded((prev) => !prev);
      setDragOffsetY(0);
      return;
    }
    if (!sheetExpanded && dragOffsetY < -52) {
      setSheetExpanded(true);
    } else if (sheetExpanded && dragOffsetY > 52) {
      setSheetExpanded(false);
    }
    setDragOffsetY(0);
  }

  if (loading && !data) {
    return (
      <div className="page">
        <div className="skeleton skeleton-orb" />
        <div className="skeleton skeleton-strip" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="card error-card">
          <EmptyState
            title="Could not load shop summary"
            description={`${error.message}. Check that the backend API is running.`}
            action={
              <button type="button" className="btn btn-primary" onClick={reload}>
                Retry
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const trendText =
    data.salesTrendPct === null
      ? 'Today'
      : `${data.salesTrendPct >= 0 ? '↑' : '↓'} ${data.salesTrendPct >= 0 ? '+' : ''}${data.salesTrendPct}%`;
  const trendTone = data.salesTrendPct !== null && data.salesTrendPct < 0 ? 'warn' : 'success';
  const orbStateClass = listening ? 'orb-listening' : liveTranscript ? 'orb-active' : 'orb-idle';

  return (
    <div className={`home-stage-root${sheetExpanded ? ' sheet-is-expanded' : ''}`}>
      {/* Minimal Futuristic Voice Stage */}
      <section className="voice-stage" aria-label="Voice assistant stage">
        <div className="voice-stage-top">
          <span className="glass-pill stage-status-pill">
            <IconWave size={15} />
            <span>{listening ? 'Listening...' : 'Ready to assist'}</span>
          </span>

          <button
            type="button"
            className="glass-pill stage-metric-pill"
            onClick={() => setSheetExpanded(true)}
            aria-label="Open business dashboard"
          >
            <span>{formatPaise(data.todaySalesPaise)}</span>
            <span className="pill-sep" aria-hidden="true">·</span>
            <span>{data.totalProducts} items</span>
          </button>

          <span className="glass-pill stage-lang-pill">
            {detectedCode
              ? `Auto: ${LANGUAGE_BY_CODE[detectedCode]?.name}`
              : autoDetectEnabled
                ? 'Auto Lang'
                : LANGUAGE_BY_CODE[activeLanguage]?.nativeName}
          </span>
        </div>

        {/* Floating Liquid-Glass Orb */}
        <div className="orb-centerpiece">
          <button
            type="button"
            className={`liquid-orb-trigger ${orbStateClass}`}
            onClick={handleHomeMic}
            aria-label={listening ? 'Stop listening' : 'Tap glowing orb to speak a command'}
          >
            <span className="orb-aura" aria-hidden="true" />
            <span className="liquid-orb" aria-hidden="true">
              <span className="orb-liquid-layer orb-layer-a" />
              <span className="orb-liquid-layer orb-layer-b" />
              <span className="orb-glass-highlight" />
              <span className="orb-rim-reflection" />
            </span>
          </button>

          <p className="voice-transcript-preview">
            {liveTranscript || '“Mujhe 5 kilo chawal ka daam bataye?”'}
          </p>
          <p className="voice-hint muted tiny">
            {voiceStatusNote || 'Tap the mic or orb to speak — swipe up below for tools'}
          </p>
        </div>

        {/* Bottom-Center Microphone Dock with Surrounding Waves */}
        <div className="mic-dock">
          <button
            type="button"
            className="glass-action-pill"
            onClick={() => onLaunchVoiceCommand(liveTranscript, true)}
          >
            <IconKeyboard size={18} />
            <span>Type</span>
          </button>

          <div className={`mic-wave-shell${listening ? ' is-listening' : ''}`}>
            <span className="mic-wave wave-1" aria-hidden="true" />
            <span className="mic-wave wave-2" aria-hidden="true" />
            <button
              type="button"
              className={`voice-mic-fab${listening ? ' is-listening' : ''}`}
              onClick={handleHomeMic}
              aria-label={listening ? 'Stop voice input' : 'Tap microphone to speak'}
            >
              <IconMic size={26} />
            </button>
          </div>

          <button
            type="button"
            className="glass-action-pill"
            onClick={() => onOpenTranslate(liveTranscript)}
          >
            <IconTranslate size={18} />
            <span>Translate</span>
          </button>
        </div>
      </section>

      {/* Backdrop when sheet is expanded on mobile */}
      {sheetExpanded ? (
        <div
          className="sheet-backdrop"
          aria-hidden="true"
          onClick={() => setSheetExpanded(false)}
        />
      ) : null}

      {/* Draggable Glass Bottom Sheet Dashboard */}
      <section
        className={`dashboard-sheet${sheetExpanded ? ' expanded' : ' collapsed'}${isDragging ? ' dragging' : ''}`}
        style={
          dragOffsetY !== 0
            ? { '--sheet-drag-y': `${dragOffsetY}px` }
            : undefined
        }
        aria-label="Shop dashboard sheet"
      >
        <div
          className="sheet-grab-area"
          onPointerDown={handleSheetPointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerUp}
          onPointerCancel={handleSheetPointerUp}
        >
          <span className="sheet-grab-bar" aria-hidden="true" />
          <div className="sheet-handle-row">
            <button
              type="button"
              className="sheet-toggle-btn"
              aria-expanded={sheetExpanded}
              onClick={(e) => {
                e.stopPropagation();
                setSheetExpanded((v) => !v);
              }}
            >
              <span>{sheetExpanded ? 'Swipe down to minimize' : 'Swipe up for Dashboard & Tools'}</span>
              <span className="sheet-chevron" aria-hidden="true">
                {sheetExpanded ? '⌄' : '⌃'}
              </span>
            </button>
          </div>
        </div>

        <div className="sheet-scroll-content">
          {/* Business Summary Strip */}
          <section className="card glass-card summary-strip" aria-label="Business summary">
            <div className="strip-col">
              <div className="strip-icon">
                <IconTrend size={20} />
              </div>
              <div>
                <p className="muted tiny">
                  Today&apos;s Business {data.isDemoData ? '· Sample data' : ''}
                </p>
                <div className="strip-metric-row">
                  <strong className="metric-lg">{formatPaise(data.todaySalesPaise)}</strong>
                  <span className={`trend-badge trend-${trendTone}`}>{trendText}</span>
                </div>
              </div>
            </div>

            <div className="strip-divider" aria-hidden="true" />

            <div className="strip-col strip-stock">
              <div>
                <p className="muted tiny">Stock Items</p>
                <strong className="metric-lg">{data.totalProducts}</strong>
              </div>
              <button
                type="button"
                className="link-pill"
                onClick={() => onOpenSubPage('stock')}
              >
                View →
              </button>
            </div>
          </section>

          {/* 3-Column Tool Grid */}
          <section className="quick-grid" aria-label="Quick actions">
            <button type="button" className="quick-tile" onClick={onOpenCalculator}>
              <span className="tile-icon tone-blue">
                <IconCalculator size={22} />
              </span>
              <strong>Calculator</strong>
              <span className="muted tiny">Price &amp; Weight</span>
            </button>

            <button type="button" className="quick-tile" onClick={() => onNavigateTab('reports')}>
              <span className="tile-icon tone-purple">
                <IconChart size={22} />
              </span>
              <strong>Sales Graph</strong>
              <span className="muted tiny">Daily Reports</span>
            </button>

            <button type="button" className="quick-tile" onClick={() => onOpenSubPage('khata')}>
              <span className="tile-icon tone-lavender">
                <IconBook size={22} />
              </span>
              <strong>Udhaar Khata</strong>
              <span className="muted tiny">Customer Ledger</span>
            </button>

            <button type="button" className="quick-tile" onClick={() => onOpenSubPage('stock')}>
              <span className="tile-icon tone-sky">
                <IconBox size={22} />
              </span>
              <strong>Stock Details</strong>
              <span className="muted tiny">Inventory</span>
            </button>

            <button type="button" className="quick-tile" onClick={onOpenQuickSale}>
              <span className="tile-icon tone-violet">
                <IconCart size={22} />
              </span>
              <strong>Quick Sale</strong>
              <span className="muted tiny">Bill &amp; Purchase</span>
            </button>

            <button type="button" className="quick-tile" onClick={() => onNavigateTab('profile')}>
              <span className="tile-icon tone-slate">
                <IconSettings size={22} />
              </span>
              <strong>Settings</strong>
              <span className="muted tiny">More Options</span>
            </button>
          </section>

          {/* Sales Overview & Customer Summary */}
          <section className="summary-cards-grid" aria-label="Sales and Customer summary">
            <article className="card glass-card summary-card">
              <div className="summary-card-head">
                <span className="summary-card-title">
                  <IconTrend size={16} />
                  <span>Sales Overview</span>
                </span>
                <button
                  type="button"
                  className="chevron-btn"
                  onClick={() => onNavigateTab('reports')}
                  aria-label="Open full sales reports"
                >
                  ›
                </button>
              </div>
              <div className="strip-metric-row">
                <strong className="metric-md">{formatPaise(data.todaySalesPaise)}</strong>
                <span className={`trend-badge trend-${trendTone}`}>{trendText}</span>
              </div>
              <CompactSparkChart data={data.dailyTrend} />
            </article>

            <article className="card glass-card summary-card">
              <div className="summary-card-head">
                <span className="summary-card-title">
                  <IconBook size={16} />
                  <span>Customer Summary</span>
                </span>
                <button
                  type="button"
                  className="chevron-btn"
                  onClick={() => onOpenSubPage('khata')}
                  aria-label="Open Udhaar Khata"
                >
                  ›
                </button>
              </div>
              <div className="udhaar-figures">
                <div>
                  <p className="muted tiny">Total Due</p>
                  <strong className="metric-md">{formatPaise(data.outstandingUdhaarPaise)}</strong>
                </div>
                <div>
                  <p className="muted tiny">This Week</p>
                  <strong className="metric-md">{formatPaise(data.thisWeekUdhaarPaise)}</strong>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-soft btn-full"
                onClick={() => onOpenSubPage('khata')}
              >
                View Details →
              </button>
            </article>
          </section>
        </div>
      </section>
    </div>
  );
}
