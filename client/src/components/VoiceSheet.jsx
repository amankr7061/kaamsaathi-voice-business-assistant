import { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import { IconMic, IconSpark } from './Icons.jsx';
import { api } from '../services/api.js';
import { EXAMPLES, parseIntent } from '../utils/intentParser.js';
import {
  createRecognizer,
  isSpeechSupported,
  speak,
  speechErrorMessage,
} from '../services/speech.js';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';
import { localDateTimeInput } from '../utils/date.js';

const WRITE_INTENTS = new Set([
  'credit_sale',
  'payment_received',
  'sale',
  'expense',
  'stock_in',
  'stock_out',
  'reminder_create',
]);

export default function VoiceSheet({ onClose, onSaved, notify }) {
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [lang, setLang] = useState('hi-IN');
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [parsed, setParsed] = useState(null);
  const [form, setForm] = useState({
    amount: '',
    customerId: '',
    productId: '',
    quantity: '',
    category: 'General',
    dueAt: '',
    title: '',
  });
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const recognizerRef = useRef(null);
  const supported = isSpeechSupported();

  useEffect(() => {
    let alive = true;
    Promise.all([api.customers(), api.products()])
      .then(([customerList, productList]) => {
        if (!alive) return;
        setCustomers(customerList);
        setProducts(productList);
      })
      .catch((err) => {
        if (alive) setError(err.message);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      try {
        recognizerRef.current?.abort?.();
      } catch {
        /* ignore */
      }
      window.speechSynthesis?.cancel?.();
    },
    [],
  );

  const customer = customers.find((item) => String(item.id) === form.customerId) ?? null;
  const product = products.find((item) => String(item.id) === form.productId) ?? null;
  const amountPaise = parseRupeesToPaise(form.amount);
  const quantity = Number(form.quantity) > 0 ? Number(form.quantity) : null;

  const missing = [];
  if (parsed) {
    if (parsed.intent === 'credit_sale' || parsed.intent === 'payment_received') {
      if (!customer) missing.push('customer');
      if (!amountPaise) missing.push('amount');
    }
    if (parsed.intent === 'sale' || parsed.intent === 'expense') {
      if (!amountPaise) missing.push('amount');
    }
    if (parsed.intent === 'stock_in' || parsed.intent === 'stock_out') {
      if (!product) missing.push('product');
      if (!quantity) missing.push('quantity');
    }
    if (parsed.intent === 'reminder_create' && !form.title.trim()) {
      missing.push('title');
    }
  }

  function applyParsed(result, text) {
    setParsed(result);
    setAnswer(null);
    setError('');
    setForm({
      amount: result.amountPaise ? String(result.amountPaise / 100) : '',
      customerId: result.customerId ? String(result.customerId) : '',
      productId: result.productId ? String(result.productId) : '',
      quantity: result.quantity ? String(result.quantity) : '',
      category: result.category ?? 'General',
      dueAt: result.dueAt ? localDateTimeInput(new Date(result.dueAt)) : '',
      title: result.title ?? '',
    });

    if (result.intent === 'balance_query' && result.customerId) loadBalance(result.customerId);
    if (result.intent === 'sales_query') loadSales(result.range ?? 'today');
    if (result.intent === 'help' || result.intent === 'unknown' || result.intent === 'ambiguous') {
      setError('');
    }
    setTranscript(text);
  }

  function handleParse(text = transcript) {
    const value = String(text ?? '').trim();
    if (!value) {
      setError('Pehle bolo ya likho, phir “Samjho” dabao.');
      return;
    }
    applyParsed(parseIntent(value, { customers, products }), value);
  }

  async function loadBalance(customerId) {
    try {
      const ledger = await api.ledger(customerId);
      const message =
        ledger.balancePaise > 0
          ? `${ledger.customer.name} ka baaki: ${formatPaise(ledger.balancePaise)}`
          : `${ledger.customer.name} ka koi udhaar baaki nahi hai.`;
      setAnswer({ title: 'Balance', text: message });
      speak(message, lang);
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadSales(range) {
    try {
      const data = await api.dashboard(range);
      const label = range === '7d' ? 'Is hafte' : range === '30d' ? 'Is mahine' : 'Aaj';
      const message = `${label} ki sale ${formatPaise(data.salesPaise)}, kharcha ${formatPaise(
        data.expensesPaise,
      )}.`;
      setAnswer({ title: 'Sale ka total', text: message });
      speak(message, lang);
    } catch (err) {
      setError(err.message);
    }
  }

  function toggleMic() {
    if (listening) {
      try {
        recognizerRef.current?.stop?.();
      } catch {
        /* ignore */
      }
      setListening(false);
      return;
    }

    if (!supported) {
      setError('Is browser mein voice input nahi hai. Neeche type karke “Samjho” dabao.');
      return;
    }

    const recognizer = createRecognizer({
      lang,
      onInterim: (text) => setTranscript(text),
      onFinal: (text) => {
        setTranscript(text);
        handleParse(text);
      },
      onError: (code) => {
        setError(speechErrorMessage(code));
        setListening(false);
      },
      onEnd: () => setListening(false),
    });

    if (!recognizer) return;
    recognizerRef.current = recognizer;
    setError('');
    try {
      recognizer.start();
      setListening(true);
    } catch {
      setError('Microphone start nahi ho paya. Type karke try karo.');
      setListening(false);
    }
  }

  async function createCustomerInline() {
    const name = parsed?.customerName;
    if (!name) return;
    try {
      const created = await api.createCustomer({ name });
      setCustomers((list) => [...list, created].sort((a, b) => a.name.localeCompare(b.name)));
      setForm((current) => ({ ...current, customerId: String(created.id) }));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirm() {
    if (!parsed || missing.length > 0) {
      setError('Pehle missing details bhar do.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      let message = '';

      switch (parsed.intent) {
        case 'credit_sale':
          await api.creditSale({
            customerId: Number(form.customerId),
            amountPaise,
            note: parsed.text,
          });
          message = `${customer.name} ka ${formatPaise(amountPaise)} udhaar likh diya.`;
          break;
        case 'payment_received':
          await api.payment({
            customerId: Number(form.customerId),
            amountPaise,
            note: parsed.text,
          });
          message = `${customer.name} se ${formatPaise(amountPaise)} payment jama ho gaya.`;
          break;
        case 'sale':
          await api.recordSale({ amountPaise, note: parsed.text });
          message = `${formatPaise(amountPaise)} ki sale likh di.`;
          break;
        case 'expense':
          await api.recordExpense({
            amountPaise,
            category: form.category || 'General',
            note: parsed.text,
          });
          message = `${formatPaise(amountPaise)} ka kharcha likh diya.`;
          break;
        case 'stock_in':
          await api.stockMovement({
            productId: Number(form.productId),
            quantityDelta: quantity,
            reason: 'voice',
          });
          message = `${product.name} ka ${quantity} ${product.unit} stock add ho gaya.`;
          break;
        case 'stock_out':
          await api.recordSale({
            items: [{ productId: Number(form.productId), quantity }],
            note: parsed.text,
          });
          message = `${product.name} ki ${quantity} ${product.unit} sale likh di.`;
          break;
        case 'reminder_create':
          await api.createReminder({
            title: form.title.trim(),
            dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null,
          });
          message = 'Reminder set ho gaya.';
          break;
        default:
          setBusy(false);
          return;
      }

      speak(message, lang);
      notify?.(message, 'success');
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function previewText() {
    if (!parsed) return '';
    const amountLabel = amountPaise ? formatPaise(amountPaise) : '₹—';
    const customerLabel = customer?.name ?? parsed.customerName ?? 'customer';

    switch (parsed.intent) {
      case 'credit_sale':
        return `${customerLabel} ko ${amountLabel} udhaar`;
      case 'payment_received':
        return `${customerLabel} se ${amountLabel} payment`;
      case 'sale':
        return `${amountLabel} ki sale`;
      case 'expense':
        return `${amountLabel} kharcha — ${form.category || 'General'}`;
      case 'stock_in':
        return `${product?.name ?? parsed.productName ?? 'product'} +${quantity ?? '—'} ${
          product?.unit ?? parsed.unit ?? ''
        }`;
      case 'stock_out': {
        const total = quantity && product ? quantity * product.sellingPricePaise : null;
        return `${product?.name ?? 'product'} −${quantity ?? '—'} ${product?.unit ?? ''}${
          total ? ` (${formatPaise(total)})` : ''
        }`;
      }
      case 'reminder_create':
        return `Reminder: ${form.title || '—'}${
          form.dueAt ? ` — ${new Date(form.dueAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''
        }`;
      case 'balance_query':
        return `${customerLabel} ka balance`;
      case 'sales_query':
        return 'Sale ka total';
      default:
        return '';
    }
  }

  const isWrite = parsed && WRITE_INTENTS.has(parsed.intent);
  const showFields = parsed && isWrite;

  const footer = (
    <>
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        Cancel
      </button>
      {parsed?.intent === 'balance_query' ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!form.customerId}
          onClick={() => loadBalance(Number(form.customerId))}
        >
          Balance dekho
        </button>
      ) : null}
      {isWrite ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={missing.length > 0 || busy}
          onClick={confirm}
        >
          {busy ? 'Saving…' : 'Confirm'}
        </button>
      ) : null}
    </>
  );

  return (
    <Modal
      title="Bol kar likho"
      subtitle="Hindi, English ya Hinglish — jaise bolte ho"
      onClose={onClose}
      footer={footer}
      wide
    >
      <div className="lang-toggle" role="group" aria-label="Language">
        <button
          type="button"
          className={`chip${lang === 'hi-IN' ? ' active' : ''}`}
          onClick={() => setLang('hi-IN')}
        >
          हिंदी
        </button>
        <button
          type="button"
          className={`chip${lang === 'en-IN' ? ' active' : ''}`}
          onClick={() => setLang('en-IN')}
        >
          English
        </button>
      </div>

      <div className="voice-mic-wrap">
        <button
          type="button"
          className={`voice-mic${listening ? ' listening' : ''}`}
          onClick={toggleMic}
          aria-pressed={listening}
          aria-label={listening ? 'Stop listening' : 'Start voice input'}
        >
          <IconMic size={34} />
        </button>
        <p className="muted small">
          {listening
            ? 'Sun raha hoon… boliye'
            : supported
              ? 'Dabao aur apni baat bolo'
              : 'Voice is not available in this browser — type below'}
        </p>
      </div>

      <label className="label" htmlFor="voice-transcript">
        Aapka command
      </label>
      <textarea
        id="voice-transcript"
        className="input textarea"
        rows={3}
        value={transcript}
        onChange={(event) => setTranscript(event.target.value)}
        placeholder="जैसे: Aaj Ramesh ne 500 rupaye ka samaan udhaar liya"
      />

      <div className="row-actions">
        <button
          type="button"
          className="btn btn-soft"
          onClick={() => handleParse()}
          disabled={!transcript.trim()}
        >
          <IconSpark size={18} /> Samjho
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            setTranscript('');
            setParsed(null);
            setAnswer(null);
            setError('');
          }}
        >
          Clear
        </button>
      </div>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      {answer ? (
        <div className="answer-card">
          <span className="badge badge-ok">{answer.title}</span>
          <p className="answer-text">{answer.text}</p>
        </div>
      ) : null}

      {parsed ? (
        <section className="preview-card" aria-live="polite">
          <div className="preview-head">
            <span className="badge">{parsed.label}</span>
            {missing.length > 0 && parsed.intent !== 'unknown' && parsed.intent !== 'help' ? (
              <span className="badge badge-warn">Thoda aur chahiye</span>
            ) : null}
          </div>

          {parsed.intent === 'help' ? (
            <div>
              <p className="small">Aap aise bol sakte ho:</p>
              <ul className="example-list">
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        setTranscript(example);
                        handleParse(example);
                      }}
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {parsed.intent === 'unknown' ? (
            <div>
              <p className="small">
                Yeh command samajh nahi aaya. Thoda simple bolo, ya in examples mein se chuno:
              </p>
              <div className="chips">
                {EXAMPLES.slice(0, 4).map((example) => (
                  <button
                    key={example}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setTranscript(example);
                      handleParse(example);
                    }}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {parsed.intent === 'ambiguous' ? (
            <div>
              <p className="small">
                “{parsed.text}” clear nahi hai. Yeh kaunsa kaam hai?
              </p>
              <div className="chips">
                <button
                  type="button"
                  className="chip"
                  onClick={() => setParsed({ ...parsed, intent: 'credit_sale', label: 'Udhaar (credit sale)' })}
                >
                  Naya udhaar
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() =>
                    setParsed({ ...parsed, intent: 'payment_received', label: 'Payment mila' })
                  }
                >
                  Payment mila
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() => setParsed({ ...parsed, intent: 'expense', label: 'Kharcha' })}
                >
                  Kharcha
                </button>
              </div>
            </div>
          ) : null}

          {showFields ? <p className="preview-text">{previewText()}</p> : null}

          {showFields ? (
            <div className="preview-fields">
              {(parsed.intent === 'credit_sale' ||
                parsed.intent === 'payment_received' ||
                parsed.intent === 'balance_query') && (
                <div className="field">
                  <label className="label" htmlFor="voice-customer">
                    Customer
                  </label>
                  <select
                    id="voice-customer"
                    className="input select"
                    value={form.customerId}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, customerId: event.target.value }))
                    }
                  >
                    <option value="">Customer chuno…</option>
                    {customers.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} — {formatPaise(item.balancePaise)} baaki
                      </option>
                    ))}
                  </select>
                  {!form.customerId && parsed.customerName ? (
                    <button type="button" className="link-button" onClick={createCustomerInline}>
                      “{parsed.customerName}” ko naya customer banao
                    </button>
                  ) : null}
                </div>
              )}

              {(parsed.intent === 'credit_sale' ||
                parsed.intent === 'payment_received' ||
                parsed.intent === 'sale' ||
                parsed.intent === 'expense') && (
                <div className="field">
                  <label className="label" htmlFor="voice-amount">
                    Amount (₹)
                  </label>
                  <input
                    id="voice-amount"
                    className="input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={form.amount}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, amount: event.target.value }))
                    }
                  />
                </div>
              )}

              {parsed.intent === 'expense' ? (
                <div className="field">
                  <label className="label" htmlFor="voice-category">
                    Category
                  </label>
                  <input
                    id="voice-category"
                    className="input"
                    value={form.category}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, category: event.target.value }))
                    }
                  />
                </div>
              ) : null}

              {(parsed.intent === 'stock_in' || parsed.intent === 'stock_out') && (
                <>
                  <div className="field">
                    <label className="label" htmlFor="voice-product">
                      Product
                    </label>
                    <select
                      id="voice-product"
                      className="input select"
                      value={form.productId}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, productId: event.target.value }))
                      }
                    >
                      <option value="">Product chuno…</option>
                      {products.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} — {item.stockQty} {item.unit}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="voice-quantity">
                      Quantity {product ? `(${product.unit})` : ''}
                    </label>
                    <input
                      id="voice-quantity"
                      className="input"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={form.quantity}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, quantity: event.target.value }))
                      }
                    />
                  </div>
                </>
              )}

              {parsed.intent === 'reminder_create' ? (
                <>
                  <div className="field">
                    <label className="label" htmlFor="voice-title">
                      Reminder
                    </label>
                    <input
                      id="voice-title"
                      className="input"
                      value={form.title}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, title: event.target.value }))
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="voice-due">
                      Kab
                    </label>
                    <input
                      id="voice-due"
                      className="input"
                      type="datetime-local"
                      value={form.dueAt}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, dueAt: event.target.value }))
                      }
                    />
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : (
        <div className="chips">
          {EXAMPLES.slice(0, 3).map((example) => (
            <button
              key={example}
              type="button"
              className="chip"
              onClick={() => {
                setTranscript(example);
                handleParse(example);
              }}
            >
              {example}
            </button>
          ))}
        </div>
      )}

      <p className="voice-note">
        Voice browser par depend karta hai. Har command ka preview dikhega — Confirm dabane ke
        baad hi data save hota hai.
      </p>
    </Modal>
  );
}
