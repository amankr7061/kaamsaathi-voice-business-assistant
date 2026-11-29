import { useEffect, useRef, useState } from 'react';
import { api, newRequestId } from '../services/api.js';
import {
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  speechErrorMessage,
} from '../services/speech.js';
import { detectSpokenLanguage, LANGUAGE_BY_CODE, SUPPORTED_LANGUAGES } from '../utils/languageDetector.js';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';
import { IconMic, IconSpeaker } from './Icons.jsx';

const AGENT_EXAMPLES = [
  { label: 'Compound Sale', text: 'Mohan ne 5 kilo chawal liya, rate 50 rupaye kilo hai aur 100 rupaye de diye' },
  { label: 'Ramu Payment', text: 'Ramesh ke khate mein 200 rupaye jama hue' },
  { label: 'Udhaar Balance', text: 'Ramesh ke khate mein kitna udhaar hai?' },
  { label: 'Unit Calc', text: 'Ek kilo cheeni 45 rupaye ki hai, toh 250 gram kitne ka hoga?' },
  { label: 'Pending List', text: 'Show customers with pending balances' },
  { label: 'Product Sales', text: 'Display product-wise sales' },
];

const EMPTY_ITEM = () => ({
  productId: '',
  productName: '',
  quantity: '1',
  unit: 'kg',
  rateRupees: '',
});

export default function BusinessVoicePanel({
  activeLanguage = 'hi',
  autoDetectEnabled = true,
  voiceReplyEnabled = true,
  onDetectedLanguage,
  onOpenSubPage,
  onNavigateTab,
  onSaved,
  notify,
  initialTranscript = '',
  autoFocusInput = false,
}) {
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'agent',
      lang: activeLanguage,
      text: 'Namaste! Bolkar ya likhkar poochein — jaise "Ramesh ne 5 kilo chawal liya, rate 50 rupaye kilo aur 100 rupaye de diye" ya "Ek kilo cheeni 45 rupaye ki hai, toh 250 gram kitne ka hoga?"',
    },
  ]);
  const [context, setContext] = useState({ activeCustomerId: null, activeCustomerName: null, pendingAction: null });
  const [responseLang, setResponseLang] = useState('auto');
  const [transcript, setTranscript] = useState(initialTranscript);
  const [detectedLang, setDetectedLang] = useState(null);
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [micExplain, setMicExplain] = useState('');
  const [error, setError] = useState('');

  // Editable structured form draft state
  const [draft, setDraft] = useState(null);
  const [clarifyMatches, setClarifyMatches] = useState([]);
  const [clarifyText, setClarifyText] = useState('');
  const [busySave, setBusySave] = useState(false);
  const [reqKey, setReqKey] = useState(() => newRequestId());

  const inputRef = useRef(null);
  const recognizerRef = useRef(null);
  const didBootInitialRef = useRef(false);
  const speechSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();

  async function refreshLookups() {
    const [cust, prod] = await Promise.all([api.customers(), api.products()]);
    setCustomers(cust);
    setProducts(prod);
    return { cust, prod };
  }

  useEffect(() => {
    refreshLookups()
      .then(() => {
        if (initialTranscript.trim() && !autoFocusInput && !didBootInitialRef.current) {
          didBootInitialRef.current = true;
          sendToAgent(initialTranscript.trim());
        }
      })
      .catch((err) => setError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (autoFocusInput) inputRef.current?.focus();
  }, [autoFocusInput]);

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

  function updateTranscriptAndDetect(nextText) {
    setTranscript(nextText);
    if (autoDetectEnabled && nextText.trim()) {
      const det = detectSpokenLanguage(nextText, activeLanguage);
      setDetectedLang(det);
      onDetectedLanguage?.(det.code);
    }
  }

  function handleMicTap() {
    setError('');
    if (!speechSupported) {
      setMicExplain('Browser speech recognition is unavailable here. Type your command below.');
      inputRef.current?.focus();
      return;
    }
    if (listening) {
      recognizerRef.current?.stop?.();
      setListening(false);
      return;
    }
    setMicExplain('Microphone permission is used only while listening. Audio is never saved.');
    const recognizer = createSpeechRecognizer({
      languageCode: detectedLang?.code || activeLanguage,
      onInterim: (text) => updateTranscriptAndDetect(text),
      onFinal: (text) => {
        updateTranscriptAndDetect(text);
        setListening(false);
        sendToAgent(text);
      },
      onError: (code) => {
        setError(speechErrorMessage(code));
        setListening(false);
      },
      onEnd: () => setListening(false),
    });
    if (!recognizer) return;
    recognizerRef.current = recognizer;
    setListening(true);
    try {
      recognizer.start();
    } catch {
      setListening(false);
      setError('Could not start microphone. Type below instead.');
    }
  }

  function pushMessage(msg) {
    setMessages((prev) => [...prev.slice(-14), { id: `${Date.now()}-${Math.random()}`, ...msg }]);
  }

  async function sendToAgent(customText = null) {
    const text = String(customText ?? transcript).trim();
    if (!text) {
      setError('Speak or type a command or question first.');
      return;
    }
    setError('');
    setClarifyMatches([]);
    setProcessing(true);
    setReqKey(newRequestId());

    pushMessage({ role: 'user', text });
    if (!customText) setTranscript('');

    try {
      const res = await api.agentMessage({
        text,
        responseLanguage: responseLang,
        context: {
          ...context,
          pendingAction: draft,
        },
      });

      if (res.detectedLanguage && autoDetectEnabled) {
        setDetectedLang(res.detectedLanguage);
        onDetectedLanguage?.(res.detectedLanguage.code);
      }

      setContext(res.context || context);

      if (res.actionType === 'confirm_pending' && draft) {
        pushMessage({ role: 'agent', text: res.replyText, lang: res.replyLanguage });
        await confirmDraftSave();
        return;
      }

      if (res.actionType === 'cancel_pending') {
        setDraft(null);
        pushMessage({ role: 'agent', text: res.replyText, lang: res.replyLanguage });
        if (voiceReplyEnabled) speakText(res.replyText, res.replyLanguage);
        return;
      }

      if (res.actionType === 'clarify' && res.matches?.length > 1) {
        setClarifyMatches(res.matches);
        setClarifyText(res.originalText || text);
      }

      if (res.formDraft) {
        setDraft(res.formDraft);
      } else if (res.actionType === 'read' || res.actionType === 'navigate') {
        setDraft(null);
      }

      pushMessage({
        role: 'agent',
        text: res.replyText,
        lang: res.replyLanguage,
        calculation: res.calculation || null,
        reportData: res.reportData || null,
        navigateTo: res.navigateTo || null,
      });

      if (voiceReplyEnabled) {
        speakText(res.replyText, res.replyLanguage || activeLanguage);
      }
    } catch (err) {
      setError(err.message);
      pushMessage({ role: 'agent', text: err.message, isError: true });
    } finally {
      setProcessing(false);
    }
  }

  function computeCompoundTotals(d) {
    const items = d.items || [];
    const itemsSubtotal = items.reduce((sum, item) => {
      const q = Number(item.quantity) || 0;
      const r = Number(item.rateRupees) || 0;
      return sum + Math.round(q * r * 100);
    }, 0);
    const totalPaise = itemsSubtotal > 0 ? itemsSubtotal : parseRupeesToPaise(d.totalRupees) || 0;
    const paidPaise = Math.round((Number(d.paidRupees) || 0) * 100);
    const remainingPaise = Math.max(0, totalPaise - paidPaise);
    return { totalPaise, paidPaise, remainingPaise };
  }

  async function quickCreateSpokenCustomer() {
    const nameToCreate = (draft?.spokenCustomerName || '').trim();
    if (!nameToCreate) return;
    setBusySave(true);
    try {
      const created = await api.createCustomer({ name: nameToCreate });
      await refreshLookups();
      setDraft((d) => (d ? { ...d, customerId: String(created.id), spokenCustomerName: '' } : d));
      notify?.(`Added customer ${created.name}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusySave(false);
    }
  }

  async function confirmDraftSave() {
    if (!draft) return;
    setBusySave(true);
    setError('');
    try {
      let confirmMsg = '';
      const intent = draft.intent;

      if (intent === 'compound_sale') {
        const { totalPaise, paidPaise, remainingPaise } = computeCompoundTotals(draft);
        if (totalPaise <= 0) {
          throw new Error('Enter valid quantity & rate (or total amount) before confirming.');
        }
        if (remainingPaise > 0 && !draft.customerId) {
          throw new Error('Select or create a customer for unpaid/udhaar balance.');
        }
        const itemsPayload = (draft.items || [])
          .filter((it) => Number(it.quantity) > 0 && Number(it.rateRupees) > 0)
          .map((it) => ({
            productId: it.productId ? Number(it.productId) : null,
            productName: it.productName || 'Item',
            quantity: Number(it.quantity),
            unit: it.unit || 'kg',
            unitPricePaise: Math.round(Number(it.rateRupees) * 100),
          }));

        const saved = await api.compoundSale({
          customerId: draft.customerId ? Number(draft.customerId) : null,
          items: itemsPayload,
          totalAmountPaise: totalPaise,
          paidAmountPaise: paidPaise,
          note: draft.note,
          clientRequestId: reqKey,
        });
        confirmMsg = saved.customerName
          ? `Saved ${formatPaise(saved.totalPaise)} purchase for ${saved.customerName}. Paid: ${formatPaise(saved.paidPaise)}. Balance: ${formatPaise(saved.customerBalancePaise)}.`
          : `Saved cash sale of ${formatPaise(saved.totalPaise)}.`;
      } else if (intent === 'credit_sale') {
        const amt = parseRupeesToPaise(draft.amountRupees);
        if (!draft.customerId || !amt) throw new Error('Select a customer and valid amount.');
        const res = await api.creditSale({
          customerId: Number(draft.customerId),
          amountPaise: amt,
          note: draft.note,
          clientRequestId: reqKey,
        });
        confirmMsg = `Saved ${formatPaise(amt)} udhaar for ${res.customerName}. New balance: ${formatPaise(res.balancePaise)}.`;
      } else if (intent === 'payment_received') {
        const amt = parseRupeesToPaise(draft.amountRupees);
        if (!draft.customerId || !amt) throw new Error('Select a customer and valid payment amount.');
        const res = await api.payment({
          customerId: Number(draft.customerId),
          amountPaise: amt,
          note: draft.note,
          allowOverpayment: Boolean(draft.allowOverpayment),
          clientRequestId: reqKey,
        });
        confirmMsg = `Recorded ${formatPaise(amt)} payment from ${res.customerName}. Remaining balance: ${formatPaise(res.balancePaise)}.`;
      } else if (intent === 'sale') {
        const amt = parseRupeesToPaise(draft.amountRupees);
        if (!amt) throw new Error('Enter a valid sale amount.');
        await api.createSale({
          amountPaise: amt,
          category: draft.category || 'Counter Sales',
          note: draft.note,
          clientRequestId: reqKey,
        });
        confirmMsg = `Cash sale of ${formatPaise(amt)} saved.`;
      } else if (intent === 'expense') {
        const amt = parseRupeesToPaise(draft.amountRupees);
        if (!amt) throw new Error('Enter a valid expense amount.');
        await api.createExpense({
          amountPaise: amt,
          category: draft.category || 'General',
          note: draft.note,
          clientRequestId: reqKey,
        });
        confirmMsg = `Saved ${draft.category || 'General'} expense of ${formatPaise(amt)}.`;
      } else if (intent === 'stock_in') {
        const qty = Number(draft.quantity);
        if (!draft.productId || !Number.isInteger(qty) || qty <= 0) {
          throw new Error('Select a product and positive whole quantity.');
        }
        const res = await api.recordStockMovement({
          productId: Number(draft.productId),
          quantityDelta: qty,
          reason: 'restock',
          clientRequestId: reqKey,
        });
        confirmMsg = `Added ${qty} ${res.unit} to ${res.productName}. Stock is now ${res.stockQty}.`;
      } else if (intent === 'customer_create') {
        const res = await api.createCustomer(draft);
        confirmMsg = `Customer ${res.name} added to Khata.`;
      } else if (intent === 'customer_update') {
        const res = await api.updateCustomer(Number(draft.customerId), draft);
        confirmMsg = `Updated details for ${res.name}.`;
      } else if (intent === 'product_create') {
        const sellPaise = parseRupeesToPaise(draft.sellingRupees);
        if (!draft.name?.trim() || !sellPaise) throw new Error('Enter product name and selling price.');
        const res = await api.createProduct({
          name: draft.name.trim(),
          unit: draft.unit || 'kg',
          sellingPricePaise: sellPaise,
          stockQty: Number(draft.stockQty) || 0,
        });
        confirmMsg = `Added product ${res.name} at ${formatPaise(sellPaise)}/${res.unit}.`;
      } else if (intent === 'reminder_create') {
        if (!draft.title?.trim()) throw new Error('Enter reminder text.');
        await api.createReminder({ title: draft.title.trim() });
        confirmMsg = `Reminder saved: ${draft.title.trim()}.`;
      }

      setDraft(null);
      setContext((c) => ({ ...c, pendingAction: null }));
      await refreshLookups();
      pushMessage({ role: 'agent', text: confirmMsg, lang: activeLanguage, isSuccess: true });
      notify?.(confirmMsg);
      if (voiceReplyEnabled) speakText(confirmMsg, activeLanguage);
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusySave(false);
    }
  }

  const compoundSummary = draft?.intent === 'compound_sale' ? computeCompoundTotals(draft) : null;

  return (
    <div className="agent-panel">
      {/* Response Language Switcher */}
      <div className="agent-toolbar">
        <label className="tiny-select">
          <span>Reply Language:</span>
          <select value={responseLang} onChange={(e) => setResponseLang(e.target.value)}>
            <option value="auto">Same as spoken (Auto)</option>
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.nativeName})
              </option>
            ))}
          </select>
        </label>
        {detectedLang?.code ? (
          <span className="detected-pill">
            Detected: {LANGUAGE_BY_CODE[detectedLang.code]?.name}
          </span>
        ) : null}
      </div>

      {/* Quick Voice Examples */}
      <div className="chip-row" aria-label="Sample voice commands">
        {AGENT_EXAMPLES.map((ex) => (
          <button
            key={ex.label}
            type="button"
            className="chip"
            onClick={() => sendToAgent(ex.text)}
          >
            {ex.label}
          </button>
        ))}
      </div>

      {/* Conversational Thread */}
      <div className="chat-thread" aria-live="polite">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`chat-bubble bubble-${m.role}${m.isError ? ' bubble-error' : ''}${m.isSuccess ? ' bubble-success' : ''}`}
          >
            <p className="bubble-text">{m.text}</p>

            {m.calculation ? (
              <p className="bubble-math">
                {m.calculation.formula}
              </p>
            ) : null}

            {m.reportData?.pending ? (
              <ul className="mini-report-list">
                {m.reportData.pending.slice(0, 6).map((p) => (
                  <li key={p.id}>
                    <span>{p.name}</span>
                    <strong>{formatPaise(p.balancePaise)}</strong>
                  </li>
                ))}
              </ul>
            ) : null}

            {m.reportData?.products && m.intent !== 'stock_check' ? (
              <ul className="mini-report-list">
                {m.reportData.products.slice(0, 6).map((p) => (
                  <li key={p.productId}>
                    <span>{p.productName} ({p.totalQuantity} {p.unit})</span>
                    <strong>{formatPaise(p.totalRevenuePaise)}</strong>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="bubble-actions">
              {m.role === 'agent' && ttsSupported ? (
                <button
                  type="button"
                  className="btn-link tiny"
                  onClick={() => speakText(m.text, m.lang || activeLanguage)}
                >
                  <IconSpeaker size={14} /> Listen
                </button>
              ) : null}
              {m.navigateTo === 'khata' || m.navigateTo === 'stock' ? (
                <button
                  type="button"
                  className="btn-link tiny"
                  onClick={() => onOpenSubPage?.(m.navigateTo)}
                >
                  Open {m.navigateTo === 'khata' ? 'Udhaar Khata' : 'Stock Details'} →
                </button>
              ) : null}
            </div>
          </div>
        ))}

        {processing ? (
          <div className="chat-bubble bubble-agent">
            <p className="muted small">AI is understanding your request...</p>
          </div>
        ) : null}
      </div>

      {/* Ambiguous Customer Selection */}
      {clarifyMatches.length > 1 ? (
        <div className="preview-card">
          <p className="row-title">Select the right customer:</p>
          <div className="chip-row">
            {clarifyMatches.map((c) => (
              <button
                key={c.id}
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setClarifyMatches([]);
                  setContext((ctx) => ({ ...ctx, activeCustomerId: c.id, activeCustomerName: c.name }));
                  sendToAgent(`${c.name}: ${clarifyText}`);
                }}
              >
                {c.name} ({formatPaise(c.balancePaise)})
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Editable Automatic Structured Form */}
      {draft ? (
        <div className="preview-card" role="region" aria-label="Editable transaction form">
          <div className="preview-head">
            <span className="preview-badge">Editable Preview — Confirm Before Saving</span>
            <select
              className="compact-select"
              value={draft.intent}
              onChange={(e) => {
                const nextIntent = e.target.value;
                setDraft((d) => ({
                  ...d,
                  intent: nextIntent,
                  items: d.items || [EMPTY_ITEM()],
                }));
              }}
            >
              <option value="compound_sale">Purchase + Partial/Full Pay</option>
              <option value="credit_sale">Credit Sale (Udhaar)</option>
              <option value="payment_received">Payment Received (Jama)</option>
              <option value="sale">Cash Sale</option>
              <option value="expense">Expense / Payment Made</option>
              <option value="stock_in">Stock In (+ Add)</option>
              <option value="customer_create">Add Customer</option>
              <option value="customer_update">Update Customer</option>
              <option value="product_create">Add Product</option>
              <option value="reminder_create">Create Reminder</option>
            </select>
          </div>

          {/* Customer Selector + Quick Add for unknown spoken name */}
          {['compound_sale', 'credit_sale', 'payment_received', 'customer_update'].includes(draft.intent) ? (
            <div className="field">
              <span>Customer</span>
              <select
                value={draft.customerId || ''}
                onChange={(e) => setDraft((d) => ({ ...d, customerId: e.target.value }))}
              >
                <option value="">Walk-in / Choose customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} (Due: {formatPaise(c.balancePaise)})
                  </option>
                ))}
              </select>
              {!draft.customerId && draft.spokenCustomerName ? (
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={quickCreateSpokenCustomer}
                  disabled={busySave}
                >
                  + Create new customer &ldquo;{draft.spokenCustomerName}&rdquo;
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Compound Purchase Item Lines */}
          {draft.intent === 'compound_sale' ? (
            <>
              <div className="line-items-list">
                {(draft.items || []).map((item, idx) => (
                  <div key={idx} className="line-item-row">
                    <select
                      aria-label={`Product line ${idx + 1}`}
                      value={item.productId || ''}
                      onChange={(e) => {
                        const prod = products.find((p) => String(p.id) === e.target.value);
                        setDraft((d) => ({
                          ...d,
                          items: d.items.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  productId: e.target.value,
                                  productName: prod?.name || row.productName,
                                  unit: prod?.unit || row.unit,
                                  rateRupees: prod ? String(prod.sellingPricePaise / 100) : row.rateRupees,
                                }
                              : row,
                          ),
                        }));
                      }}
                    >
                      <option value="">Select product...</option>
                      {products.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.name} (₹{p.sellingPricePaise / 100}/{p.unit})
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      aria-label="Quantity"
                      value={item.quantity}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          items: d.items.map((row, i) => (i === idx ? { ...row, quantity: e.target.value } : row)),
                        }))
                      }
                      placeholder="Qty"
                    />

                    <select
                      aria-label="Unit"
                      value={item.unit}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          items: d.items.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row)),
                        }))
                      }
                    >
                      <option value="kg">kg</option>
                      <option value="g">g</option>
                      <option value="litre">litre</option>
                      <option value="ml">ml</option>
                      <option value="packet">packet</option>
                      <option value="pcs">pcs</option>
                    </select>

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label="Rate in rupees"
                      value={item.rateRupees}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          items: d.items.map((row, i) => (i === idx ? { ...row, rateRupees: e.target.value } : row)),
                        }))
                      }
                      placeholder="Rate ₹"
                    />

                    {(draft.items || []).length > 1 ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          setDraft((d) => ({ ...d, items: d.items.filter((_, i) => i !== idx) }))
                        }
                      >
                        ✕
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setDraft((d) => ({ ...d, items: [...(d.items || []), EMPTY_ITEM()] }))}
              >
                + Add Product Line
              </button>

              <div className="form-grid">
                <label className="field">
                  <span>Payment Received (₹)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.paidRupees ?? '0'}
                    onChange={(e) => setDraft((d) => ({ ...d, paidRupees: e.target.value }))}
                  />
                </label>

                <div className="calc-summary-box">
                  <p className="tiny muted">Total: <strong>{formatPaise(compoundSummary.totalPaise)}</strong></p>
                  <p className="tiny muted">Paid: <strong>{formatPaise(compoundSummary.paidPaise)}</strong></p>
                  <p className="tiny text-warn">Remaining Udhaar: <strong>{formatPaise(compoundSummary.remainingPaise)}</strong></p>
                </div>
              </div>
            </>
          ) : null}

          {/* Simple Money Fields */}
          {['credit_sale', 'payment_received', 'sale', 'expense'].includes(draft.intent) ? (
            <div className="form-grid">
              <label className="field">
                <span>Amount (₹)</span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={draft.amountRupees || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, amountRupees: e.target.value }))}
                />
              </label>
              {draft.intent === 'expense' || draft.intent === 'sale' ? (
                <label className="field">
                  <span>Category</span>
                  <input
                    type="text"
                    value={draft.category || ''}
                    onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                  />
                </label>
              ) : null}
              {draft.intent === 'payment_received' ? (
                <label className="checkbox-field field-span">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.allowOverpayment)}
                    onChange={(e) => setDraft((d) => ({ ...d, allowOverpayment: e.target.checked }))}
                  />
                  <span>Allow advance/overpayment beyond current due</span>
                </label>
              ) : null}
            </div>
          ) : null}

          {/* Stock In Fields */}
          {draft.intent === 'stock_in' ? (
            <div className="form-grid">
              <label className="field">
                <span>Product</span>
                <select
                  value={draft.productId || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, productId: e.target.value }))}
                >
                  <option value="">Choose product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.stockQty} {p.unit})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Quantity ({draft.unit})</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={draft.quantity || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, quantity: e.target.value }))}
                />
              </label>
            </div>
          ) : null}

          {/* Customer Create / Update Fields */}
          {['customer_create', 'customer_update'].includes(draft.intent) ? (
            <div className="form-grid">
              <label className="field">
                <span>Customer Name</span>
                <input
                  type="text"
                  value={draft.name || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </label>
              <label className="field">
                <span>Phone</span>
                <input
                  type="text"
                  value={draft.phone || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
                />
              </label>
              <label className="field field-span">
                <span>Locality / Notes</span>
                <input
                  type="text"
                  value={draft.locality || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, locality: e.target.value }))}
                />
              </label>
            </div>
          ) : null}

          {/* Product Create Fields */}
          {draft.intent === 'product_create' ? (
            <div className="form-grid">
              <label className="field">
                <span>Product Name</span>
                <input
                  type="text"
                  value={draft.name || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </label>
              <label className="field">
                <span>Selling Price (₹)</span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={draft.sellingRupees || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, sellingRupees: e.target.value }))}
                />
              </label>
            </div>
          ) : null}

          {/* Reminder Fields */}
          {draft.intent === 'reminder_create' ? (
            <label className="field">
              <span>Reminder Note</span>
              <input
                type="text"
                value={draft.title || ''}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              />
            </label>
          ) : null}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setDraft(null);
                setContext((c) => ({ ...c, pendingAction: null }));
              }}
              disabled={busySave}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={confirmDraftSave}
              disabled={busySave}
            >
              {busySave ? 'Saving...' : 'Confirm Transaction'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Voice / Text Input Composer */}
      {micExplain ? <p className="muted tiny">{micExplain}</p> : null}
      {error ? <p className="inline-error">{error}</p> : null}

      <form
        className="agent-composer"
        onSubmit={(e) => {
          e.preventDefault();
          sendToAgent();
        }}
      >
        <button
          type="button"
          className={`voice-mic-inline${listening ? ' is-listening' : ''}`}
          onClick={handleMicTap}
          aria-label={listening ? 'Stop listening' : 'Tap microphone to speak'}
        >
          <IconMic size={20} />
        </button>
        <input
          ref={inputRef}
          type="text"
          value={transcript}
          onChange={(e) => updateTranscriptAndDetect(e.target.value)}
          placeholder={listening ? 'Listening...' : 'Speak or type any shop command...'}
          aria-label="Voice or typed shop command"
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={processing}>
          Send
        </button>
      </form>
    </div>
  );
}
