import { useState } from 'react';
import EmptyState from '../components/EmptyState.jsx';
import Modal from '../components/Modal.jsx';
import { api, newRequestId } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { formatDateTime } from '../utils/date.js';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';

export default function StockPage({ refreshKey, onBack, onSaved, notify }) {
  const [search, setSearch] = useState('');
  const { data: products, loading, error, reload } = useApi(
    () => api.products(search),
    [search, refreshKey],
  );
  const { data: movements, reload: reloadMovements } = useApi(
    () => api.stockMovements(),
    [refreshKey],
  );

  const [addOpen, setAddOpen] = useState(false);
  const [prodForm, setProdForm] = useState({
    name: '',
    unit: 'kg',
    sellingRupees: '',
    costRupees: '',
    stockQty: '0',
    lowStockThreshold: '5',
  });
  const [moveTarget, setMoveTarget] = useState(null);
  const [moveType, setMoveType] = useState('in'); // 'in' | 'out'
  const [moveQty, setMoveQty] = useState('1');
  const [recordSale, setRecordSale] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [reqKey, setReqKey] = useState(() => newRequestId());

  async function handleCreateProduct(e) {
    e.preventDefault();
    const sellPaise = parseRupeesToPaise(prodForm.sellingRupees);
    if (!sellPaise) {
      setFormError('Enter a selling price greater than ₹0.');
      return;
    }
    const costPaise = prodForm.costRupees ? parseRupeesToPaise(prodForm.costRupees) : null;
    setBusy(true);
    setFormError('');
    try {
      await api.createProduct({
        name: prodForm.name.trim(),
        unit: prodForm.unit,
        sellingPricePaise: sellPaise,
        costPricePaise: costPaise,
        stockQty: Number(prodForm.stockQty) || 0,
        lowStockThreshold: Number(prodForm.lowStockThreshold) || 5,
      });
      notify?.(`Added ${prodForm.name.trim()} to inventory.`);
      setAddOpen(false);
      setProdForm({ name: '', unit: 'kg', sellingRupees: '', costRupees: '', stockQty: '0', lowStockThreshold: '5' });
      reload();
      reloadMovements();
      onSaved?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleMovement(e) {
    e.preventDefault();
    const qty = Number(moveQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError('Quantity must be a positive whole number.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const delta = moveType === 'in' ? qty : -qty;
      await api.recordStockMovement({
        productId: moveTarget.id,
        quantityDelta: delta,
        reason: moveType === 'in' ? 'restock' : 'sale',
        recordSale: moveType === 'out' && recordSale,
        clientRequestId: reqKey,
      });
      notify?.(`Updated stock for ${moveTarget.name}.`);
      setMoveTarget(null);
      setMoveQty('1');
      setReqKey(newRequestId());
      reload();
      reloadMovements();
      onSaved?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="head-left">
          <button type="button" className="btn btn-sm btn-outline" onClick={onBack}>
            ← Back
          </button>
          <h1>Stock &amp; Inventory</h1>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
          + Product
        </button>
      </div>

      <div className="card">
        <input
          type="search"
          className="search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products..."
          aria-label="Search products"
        />

        {loading && !products ? <p className="muted small">Loading stock...</p> : null}
        {error ? <p className="inline-error">{error.message}</p> : null}

        {(products || []).length === 0 && !loading ? (
          <EmptyState title="No products found" description="Add your first shop item above." />
        ) : (
          <ul className="item-list">
            {(products || []).map((p) => (
              <li key={p.id} className="list-row">
                <div>
                  <p className="row-title">
                    {p.name}{' '}
                    {p.isLowStock ? <span className="status-pill status-outstanding">Low Stock</span> : null}
                  </p>
                  <p className="muted tiny">
                    Sell: {formatPaise(p.sellingPricePaise)} / {p.unit}
                    {p.costPricePaise ? ` · Cost: ${formatPaise(p.costPricePaise)}` : ''}
                  </p>
                </div>
                <div className="row-end">
                  <strong>
                    {p.stockQty} {p.unit}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => {
                      setMoveTarget(p);
                      setFormError('');
                      setReqKey(newRequestId());
                    }}
                  >
                    Adjust
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <h2 className="section-title">Recent Stock Movements</h2>
        <ul className="item-list">
          {(movements || []).slice(0, 12).map((m) => (
            <li key={m.id} className="list-row">
              <div>
                <p className="row-title">
                  {m.productName} ({m.reason})
                </p>
                <p className="muted tiny">{formatDateTime(m.occurredAt)}</p>
              </div>
              <strong className={m.quantityDelta > 0 ? 'text-success' : 'text-warn'}>
                {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta} {m.unit}
              </strong>
            </li>
          ))}
        </ul>
      </div>

      {addOpen ? (
        <Modal title="Add Product" onClose={() => setAddOpen(false)}>
          <form className="stack-form" onSubmit={handleCreateProduct}>
            <label className="field">
              <span>Product Name *</span>
              <input
                type="text"
                value={prodForm.name}
                onChange={(e) => setProdForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Unit</span>
                <select
                  value={prodForm.unit}
                  onChange={(e) => setProdForm((f) => ({ ...f, unit: e.target.value }))}
                >
                  <option value="kg">kg</option>
                  <option value="g">g</option>
                  <option value="litre">litre</option>
                  <option value="ml">ml</option>
                  <option value="packet">packet</option>
                  <option value="pcs">pcs</option>
                </select>
              </label>
              <label className="field">
                <span>Selling Price (₹) *</span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={prodForm.sellingRupees}
                  onChange={(e) => setProdForm((f) => ({ ...f, sellingRupees: e.target.value }))}
                  required
                />
              </label>
              <label className="field">
                <span>Cost Price (₹, optional)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={prodForm.costRupees}
                  onChange={(e) => setProdForm((f) => ({ ...f, costRupees: e.target.value }))}
                />
              </label>
              <label className="field">
                <span>Opening Stock</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={prodForm.stockQty}
                  onChange={(e) => setProdForm((f) => ({ ...f, stockQty: e.target.value }))}
                />
              </label>
            </div>
            {formError ? <p className="inline-error">{formError}</p> : null}
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setAddOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {moveTarget ? (
        <Modal title={`Stock Movement — ${moveTarget.name}`} onClose={() => setMoveTarget(null)}>
          <p className="muted small">
            Current stock: <strong>{moveTarget.stockQty} {moveTarget.unit}</strong>
          </p>
          <div className="segmented">
            <button
              type="button"
              className={`seg-btn${moveType === 'in' ? ' active' : ''}`}
              onClick={() => setMoveType('in')}
            >
              Stock In (+ Add)
            </button>
            <button
              type="button"
              className={`seg-btn${moveType === 'out' ? ' active' : ''}`}
              onClick={() => setMoveType('out')}
            >
              Stock Out (- Sell/Use)
            </button>
          </div>
          <form className="stack-form" onSubmit={handleMovement}>
            <label className="field">
              <span>Quantity ({moveTarget.unit})</span>
              <input
                type="number"
                min="1"
                step="1"
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                required
              />
            </label>
            {moveType === 'out' ? (
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={recordSale}
                  onChange={(e) => setRecordSale(e.target.checked)}
                />
                <span>Also record as a cash sale ({formatPaise(moveTarget.sellingPricePaise * (Number(moveQty) || 0))})</span>
              </label>
            ) : null}
            {formError ? <p className="inline-error">{formError}</p> : null}
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setMoveTarget(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Confirm Movement'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
