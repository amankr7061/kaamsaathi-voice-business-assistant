import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import { api, newRequestId } from '../services/api.js';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';

export default function QuickSaleModal({ onClose, onSaved, notify }) {
  const [entryType, setEntryType] = useState('sale'); // 'sale' | 'expense'
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('1');
  const [amountRupees, setAmountRupees] = useState('');
  const [category, setCategory] = useState('Counter Sales');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(() => newRequestId());

  useEffect(() => {
    api.products().then(setProducts).catch(() => {});
  }, []);

  const selectedProduct = products.find((p) => String(p.id) === productId) || null;

  function handleProductChange(nextId) {
    setProductId(nextId);
    const prod = products.find((p) => String(p.id) === nextId);
    if (prod) {
      const q = Math.max(1, Number(qty) || 1);
      setAmountRupees(((prod.sellingPricePaise * q) / 100).toFixed(2).replace(/\.00$/, ''));
    }
  }

  function handleQtyChange(nextQty) {
    setQty(nextQty);
    if (selectedProduct && Number(nextQty) > 0) {
      setAmountRupees(((selectedProduct.sellingPricePaise * Number(nextQty)) / 100).toFixed(2).replace(/\.00$/, ''));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const paise = parseRupeesToPaise(amountRupees);
    if (!paise) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (entryType === 'sale') {
        const items =
          selectedProduct && Number(qty) > 0
            ? [
                {
                  productId: selectedProduct.id,
                  quantity: Math.round(Number(qty)),
                  unitPricePaise: Math.round(paise / Math.round(Number(qty))),
                },
              ]
            : [];
        await api.createSale({
          amountPaise: paise,
          category: category.trim() || 'Counter Sales',
          note: note.trim() || (selectedProduct ? `${selectedProduct.name} × ${qty} ${selectedProduct.unit}` : ''),
          items,
          clientRequestId: requestId,
        });
        notify?.(`Sale of ${formatPaise(paise)} recorded.`);
      } else {
        await api.createExpense({
          amountPaise: paise,
          category: category.trim() || 'General',
          note: note.trim(),
          clientRequestId: requestId,
        });
        notify?.(`Expense of ${formatPaise(paise)} recorded.`);
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Quick Sale & Expense" onClose={onClose}>
      <div className="segmented" role="tablist" aria-label="Entry type">
        <button
          type="button"
          role="tab"
          aria-selected={entryType === 'sale'}
          className={`seg-btn${entryType === 'sale' ? ' active' : ''}`}
          onClick={() => {
            setEntryType('sale');
            setCategory('Counter Sales');
          }}
        >
          Cash Sale
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={entryType === 'expense'}
          className={`seg-btn${entryType === 'expense' ? ' active' : ''}`}
          onClick={() => {
            setEntryType('expense');
            setProductId('');
            setCategory('Transport');
          }}
        >
          Expense
        </button>
      </div>

      <form className="stack-form" onSubmit={handleSubmit}>
        {entryType === 'sale' ? (
          <div className="form-grid">
            <label className="field">
              <span>Product (optional)</span>
              <select value={productId} onChange={(e) => handleProductChange(e.target.value)}>
                <option value="">General counter sale</option>
                {products.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name} ({p.stockQty} {p.unit} left)
                  </option>
                ))}
              </select>
            </label>
            {selectedProduct ? (
              <label className="field">
                <span>Quantity ({selectedProduct.unit})</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={qty}
                  onChange={(e) => handleQtyChange(e.target.value)}
                />
              </label>
            ) : null}
          </div>
        ) : null}

        <label className="field">
          <span>Amount (₹)</span>
          <input
            type="number"
            min="1"
            step="0.01"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
            placeholder="e.g. 500"
            required
          />
        </label>

        <label className="field">
          <span>Category</span>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder={entryType === 'sale' ? 'Counter Sales' : 'Transport / Electricity / Supplies'}
          />
        </label>

        <label className="field">
          <span>Note (optional)</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Short description"
          />
        </label>

        {error ? <p className="inline-error">{error}</p> : null}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving...' : entryType === 'sale' ? 'Save Sale' : 'Save Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
