import { useEffect, useRef, useState } from 'react';
import { api, newRequestId } from '../services/api.js';
import {
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
  speakText,
  speechErrorMessage,
} from '../services/speech.js';
import { parseIntent, VOICE_EXAMPLES } from '../utils/intentParser.js';
import { detectSpokenLanguage, LANGUAGE_BY_CODE } from '../utils/languageDetector.js';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';
import { IconMic } from './Icons.jsx';

const WRITE_INTENTS = new Set([
  'credit_sale',
  'payment_received',
  'sale',
  'expense',
  'stock_in',
  'stock_out',
  'reminder_create',
]);

export default function BusinessVoicePanel({
  activeLanguage = 'hi',
  autoDetectEnabled = true,
  voiceReplyEnabled = true,
  onDetectedLanguage,
  onSaved,
  notify,
  initialTranscript = '',
  autoFocusInput = false,
}) {
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [transcript, setTranscript] = useState(initialTranscript);
  const [detectedLang, setDetectedLang] = useState(null);
  const [listening, setListening] = useState(false);
  const [micExplain, setMicExplain] = useState('');
  const [interpreting, setInterpreting] = useState(false);
  const [preview, setPreview] = useState(null);
  const [editingPreview, setEditingPreview] = useState(false);
  const [form, setForm] = useState({
    intent: 'unknown',
    customerId: '',
    productId: '',
    amountRupees: '',
    quantity: '',
    unit: 'pcs',
    category: 'General',
    title: '',
    allowOverpayment: false,
  });
  const [queryAnswer, setQueryAnswer] = useState('');
  const [aiNotice, setAiNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reqKey, setReqKey] = useState(() => newRequestId());

  const inputRef = useRef(null);
  const recognizerRef = useRef(null);
  const speechSupported = isSpeechRecognitionSupported();

  const didAutoInterpretRef = useRef(false);

  useEffect(() => {
    Promise.all([api.customers(), api.products()])
      .then(([cust, prod]) => {
        setCustomers(cust);
        setProducts(prod);
        if (initialTranscript.trim() && !autoFocusInput && !didAutoInterpretRef.current) {
          didAutoInterpretRef.current = true;
          const local = parseIntent(initialTranscript.trim(), { customers: cust, products: prod });
          if (local.detectedLanguage) {
            setDetectedLang(local.detectedLanguage);
            if (autoDetectEnabled) onDetectedLanguage?.(local.detectedLanguage.code);
          }
          setForm({
            intent: local.intent,
            customerId: local.customerId,
            productId: local.productId,
            amountRupees: local.amountRupees,
            quantity: local.quantity,
            unit: local.unit || 'pcs',
            category: local.category || 'General',
            title: local.title || initialTranscript.trim(),
            allowOverpayment: false,
          });
          setPreview(local);
          setEditingPreview(local.intent === 'unknown');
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
    setQueryAnswer('');
    if (!speechSupported) {
      setMicExplain('Web Speech API is not supported on this browser. Use the editable text box below.');
      inputRef.current?.focus();
      return;
    }
    if (listening) {
      recognizerRef.current?.stop?.();
      setListening(false);
      return;
    }
    setMicExplain(
      'Microphone permission is used only to transcribe your shop command. Raw audio is never saved.',
    );

    const recognizer = createSpeechRecognizer({
      languageCode: detectedLang?.code || activeLanguage,
      onInterim: (text) => updateTranscriptAndDetect(text),
      onFinal: (text) => updateTranscriptAndDetect(text),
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
      setError('Unable to open microphone. Type your command below.');
    }
  }

  async function handleInterpret(customText = null) {
    const text = String(customText ?? transcript).trim();
    if (!text) {
      setError('Speak or type a business command first.');
      return;
    }
    setInterpreting(true);
    setError('');
    setQueryAnswer('');
    setAiNotice('');
    setPreview(null);
    setReqKey(newRequestId());

    const local = parseIntent(text, { customers, products });
    let resolved = local;

    try {
      const serverRes = await api.interpret(text);
      if (serverRes.notice) setAiNotice(serverRes.notice);
      if (serverRes.detectedLanguage) {
        setDetectedLang(serverRes.detectedLanguage);
        if (autoDetectEnabled) onDetectedLanguage?.(serverRes.detectedLanguage.code);
      }
      if (serverRes.intent && serverRes.intent !== 'unknown') {
        resolved = {
          intent: serverRes.intent,
          customerMatches: serverRes.fields.customerMatches || local.customerMatches,
          productMatches: serverRes.fields.productMatches || local.productMatches,
          customerId: serverRes.fields.customerId ? String(serverRes.fields.customerId) : local.customerId,
          productId: serverRes.fields.productId ? String(serverRes.fields.productId) : local.productId,
          amountRupees: serverRes.fields.amountRupees ? String(serverRes.fields.amountRupees) : local.amountRupees,
          quantity: serverRes.fields.quantity ? String(serverRes.fields.quantity) : local.quantity,
          unit: serverRes.fields.unit || local.unit || 'pcs',
          category: serverRes.fields.category || local.category,
          title: serverRes.fields.title || local.title,
        };
      }
    } catch {
      // Keep local deterministic parse if backend interpret endpoint is temporarily unreachable.
    } finally {
      setInterpreting(false);
    }

    if (resolved.intent === 'balance_query') {
      if (resolved.customerMatches.length > 1) {
        setQueryAnswer('Multiple matching customers found. Pick one from the preview below to view exact balance.');
      } else if (resolved.customerMatches.length === 1) {
        const cust = resolved.customerMatches[0];
        const msg = `${cust.name} has ${formatPaise(cust.balancePaise)} outstanding balance.`;
        setQueryAnswer(msg);
        if (voiceReplyEnabled) speakText(msg, detectedLang?.code || activeLanguage);
        return;
      } else {
        setQueryAnswer('Could not find that customer name. Select a customer or check Udhaar Khata.');
        return;
      }
    }

    if (resolved.intent === 'sales_query') {
      try {
        const dash = await api.dashboard('today');
        const msg = `Today's total sales: ${formatPaise(dash.todaySalesPaise)}. Cash collected: ${formatPaise(dash.cashCollectedPaise)}.`;
        setQueryAnswer(msg);
        if (voiceReplyEnabled) speakText(msg, detectedLang?.code || activeLanguage);
      } catch (err) {
        setError(err.message);
      }
      return;
    }

    setForm({
      intent: resolved.intent,
      customerId: resolved.customerId,
      productId: resolved.productId,
      amountRupees: resolved.amountRupees,
      quantity: resolved.quantity,
      unit: resolved.unit || 'pcs',
      category: resolved.category || 'General',
      title: resolved.title || text,
      allowOverpayment: false,
    });
    setPreview(resolved);
    setEditingPreview(resolved.intent === 'unknown');
  }

  const selectedCustomer = customers.find((c) => String(c.id) === form.customerId) || null;
  const selectedProduct = products.find((p) => String(p.id) === form.productId) || null;
  const amountPaise = parseRupeesToPaise(form.amountRupees);
  const quantityNum = Number(form.quantity);

  const missingFields = [];
  if (form.intent === 'credit_sale' || form.intent === 'payment_received') {
    if (!selectedCustomer) missingFields.push('customer');
    if (!amountPaise) missingFields.push('amount');
  } else if (form.intent === 'sale' || form.intent === 'expense') {
    if (!amountPaise) missingFields.push('amount');
  } else if (form.intent === 'stock_in' || form.intent === 'stock_out') {
    if (!selectedProduct) missingFields.push('product');
    if (!Number.isInteger(quantityNum) || quantityNum <= 0) missingFields.push('quantity (whole number)');
  } else if (form.intent === 'reminder_create') {
    if (!form.title.trim()) missingFields.push('reminder text');
  }

  async function confirmAndSave() {
    if (!WRITE_INTENTS.has(form.intent)) {
      setError('Select a valid action before confirming.');
      return;
    }
    if (missingFields.length > 0) {
      setError(`Please clarify: ${missingFields.join(', ')}.`);
      setEditingPreview(true);
      return;
    }

    setBusy(true);
    setError('');
    try {
      let confirmMsg = '';
      if (form.intent === 'credit_sale') {
        const res = await api.creditSale({
          customerId: selectedCustomer.id,
          amountPaise,
          note: transcript.trim(),
          clientRequestId: reqKey,
        });
        confirmMsg = `Saved ${formatPaise(amountPaise)} udhaar for ${selectedCustomer.name}. Balance: ${formatPaise(res.balancePaise)}.`;
      } else if (form.intent === 'payment_received') {
        const res = await api.payment({
          customerId: selectedCustomer.id,
          amountPaise,
          note: transcript.trim(),
          allowOverpayment: form.allowOverpayment,
          clientRequestId: reqKey,
        });
        confirmMsg = `Recorded ${formatPaise(amountPaise)} payment from ${selectedCustomer.name}. Remaining: ${formatPaise(res.balancePaise)}.`;
      } else if (form.intent === 'sale') {
        await api.createSale({
          amountPaise,
          category: form.category,
          note: transcript.trim(),
          clientRequestId: reqKey,
        });
        confirmMsg = `Saved cash sale of ${formatPaise(amountPaise)}.`;
      } else if (form.intent === 'expense') {
        await api.createExpense({
          amountPaise,
          category: form.category,
          note: transcript.trim(),
          clientRequestId: reqKey,
        });
        confirmMsg = `Saved ${form.category} expense of ${formatPaise(amountPaise)}.`;
      } else if (form.intent === 'stock_in') {
        const res = await api.recordStockMovement({
          productId: selectedProduct.id,
          quantityDelta: quantityNum,
          reason: 'restock',
          clientRequestId: reqKey,
        });
        confirmMsg = `Added ${quantityNum} ${selectedProduct.unit} to ${selectedProduct.name}. Stock is now ${res.stockQty}.`;
      } else if (form.intent === 'stock_out') {
        const res = await api.recordStockMovement({
          productId: selectedProduct.id,
          quantityDelta: -quantityNum,
          reason: 'sale',
          recordSale: true,
          saleAmountPaise: amountPaise || selectedProduct.sellingPricePaise * quantityNum,
          note: transcript.trim(),
          clientRequestId: reqKey,
        });
        confirmMsg = `Sold ${quantityNum} ${selectedProduct.unit} of ${selectedProduct.name}. Stock left: ${res.stockQty}.`;
      } else if (form.intent === 'reminder_create') {
        await api.createReminder({ title: form.title.trim() });
        confirmMsg = `Reminder saved: ${form.title.trim()}.`;
      }

      notify?.(confirmMsg);
      if (voiceReplyEnabled) speakText(confirmMsg, detectedLang?.code || activeLanguage);
      setPreview(null);
      setTranscript('');
      onSaved?.();
    } catch (err) {
      if (err.code === 'overpayment_confirmation_required') {
        setError(`${err.message} Check "Allow overpayment" below if intentional.`);
        setEditingPreview(true);
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  function cancelPreview() {
    setPreview(null);
    setError('');
    setEditingPreview(false);
  }

  return (
    <div className="voice-business-panel">
      <div className="chip-row" aria-label="Sample voice commands">
        {VOICE_EXAMPLES.slice(0, 5).map((ex) => (
          <button
            key={ex.label}
            type="button"
            className="chip"
            onClick={() => {
              updateTranscriptAndDetect(ex.text);
              handleInterpret(ex.text);
            }}
          >
            {ex.label}
          </button>
        ))}
      </div>

      <label className="field">
        <span>
          Spoken or Typed Command (editable)
          {detectedLang?.code ? (
            <strong className="detected-pill">
              Auto-detected: {LANGUAGE_BY_CODE[detectedLang.code]?.name}
            </strong>
          ) : null}
        </span>
        <textarea
          ref={inputRef}
          rows="3"
          value={transcript}
          onChange={(e) => updateTranscriptAndDetect(e.target.value)}
          placeholder="e.g. Ramesh ne 500 rupaye ka samaan udhaar liya"
        />
      </label>

      {micExplain ? <p className="muted tiny">{micExplain}</p> : null}

      <div className="btn-row">
        <button
          type="button"
          className={`btn btn-outline${listening ? ' is-listening' : ''}`}
          onClick={handleMicTap}
        >
          <IconMic size={18} />
          <span>{listening ? 'Stop Mic' : 'Tap to Speak'}</span>
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => handleInterpret()}
          disabled={interpreting}
        >
          {interpreting ? 'Understanding...' : 'Preview Action'}
        </button>
      </div>

      {aiNotice ? <p className="notice-box tiny">{aiNotice}</p> : null}
      {error ? <p className="inline-error">{error}</p> : null}

      {queryAnswer ? (
        <div className="answer-card" role="status">
          <p className="answer-label">Read-only Answer</p>
          <p>{queryAnswer}</p>
        </div>
      ) : null}

      {preview ? (
        <div className="preview-card" role="region" aria-label="Confirmation preview">
          <div className="preview-head">
            <span className="preview-badge">Confirm before saving</span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setEditingPreview((v) => !v)}
            >
              {editingPreview ? 'Done Editing' : 'Edit'}
            </button>
          </div>

          {!editingPreview && missingFields.length === 0 && WRITE_INTENTS.has(form.intent) ? (
            <div className="preview-summary">
              <p>
                <strong>Action:</strong> {form.intent.replace('_', ' ')}
              </p>
              {selectedCustomer ? (
                <p>
                  <strong>Customer:</strong> {selectedCustomer.name}
                </p>
              ) : null}
              {selectedProduct ? (
                <p>
                  <strong>Product:</strong> {selectedProduct.name} ({form.quantity} {selectedProduct.unit})
                </p>
              ) : null}
              {amountPaise ? (
                <p>
                  <strong>Amount:</strong> {formatPaise(amountPaise)}
                </p>
              ) : null}
              {form.intent === 'reminder_create' ? (
                <p>
                  <strong>Reminder:</strong> {form.title}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="form-grid">
              <label className="field field-span">
                <span>Action Type</span>
                <select
                  value={form.intent}
                  onChange={(e) => setForm((f) => ({ ...f, intent: e.target.value }))}
                >
                  <option value="unknown">Choose action...</option>
                  <option value="credit_sale">Credit Sale (Udhaar)</option>
                  <option value="payment_received">Payment Received (Jama)</option>
                  <option value="sale">Cash Sale</option>
                  <option value="expense">Shop Expense</option>
                  <option value="stock_in">Add Stock</option>
                  <option value="stock_out">Sell Product Stock</option>
                  <option value="reminder_create">Create Reminder</option>
                </select>
              </label>

              {(form.intent === 'credit_sale' || form.intent === 'payment_received') && (
                <label className="field field-span">
                  <span>
                    Customer
                    {preview.customerMatches?.length > 1 ? ' (multiple matches — please choose)' : ''}
                  </span>
                  <select
                    value={form.customerId}
                    onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}
                  >
                    <option value="">Select customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name} (Due: {formatPaise(c.balancePaise)})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {(form.intent === 'stock_in' || form.intent === 'stock_out') && (
                <>
                  <label className="field">
                    <span>Product</span>
                    <select
                      value={form.productId}
                      onChange={(e) => setForm((f) => ({ ...f, productId: e.target.value }))}
                    >
                      <option value="">Select product...</option>
                      {products.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.name} ({p.stockQty} {p.unit})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Quantity ({selectedProduct?.unit || form.unit})</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.quantity}
                      onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                    />
                  </label>
                </>
              )}

              {['credit_sale', 'payment_received', 'sale', 'expense', 'stock_out'].includes(form.intent) && (
                <label className="field">
                  <span>Amount (₹)</span>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={form.amountRupees}
                    onChange={(e) => setForm((f) => ({ ...f, amountRupees: e.target.value }))}
                  />
                </label>
              )}

              {form.intent === 'payment_received' && (
                <label className="checkbox-field field-span">
                  <input
                    type="checkbox"
                    checked={form.allowOverpayment}
                    onChange={(e) => setForm((f) => ({ ...f, allowOverpayment: e.target.checked }))}
                  />
                  <span>Allow overpayment / advance beyond current due</span>
                </label>
              )}

              {form.intent === 'reminder_create' && (
                <label className="field field-span">
                  <span>Reminder Text</span>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  />
                </label>
              )}
            </div>
          )}

          <div className="btn-row">
            <button type="button" className="btn btn-ghost" onClick={cancelPreview} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={confirmAndSave}
              disabled={busy || !WRITE_INTENTS.has(form.intent)}
            >
              {busy ? 'Saving...' : 'Confirm & Save'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
