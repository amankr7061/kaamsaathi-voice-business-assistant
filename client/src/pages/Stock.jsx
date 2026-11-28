import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import Modal from '../components/Modal.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { IconAlert, IconBox, IconPlus, IconSearch } from '../components/Icons.jsx';
import { formatPaise, parseRupeesToPaise } from '../utils/money.js';

export default function Stock({ refreshKey, notify }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [formOpen, setFormOpen] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const { data, loading, error, reload } = useApi(
    () => api.products(debounced),
    [debounced, refreshKey],
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Stock</h1>
          <p className="muted small">Product, quantity aur price</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormOpen('new')}>
          <IconPlus size={16} /> Naya
        </button>
      </header>

      <div className="search-box">
        <IconSearch size={18} />
        <input
          className="search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Product dhoondo"
          aria-label="Search products"
        />
      </div>

      {loading && !data ? <div className="skeleton skeleton-card" /> : null}

      {error ? (
        <div className="card error-card">
          <p className="muted small">{error.message}</p>
          <button type="button" className="btn btn-soft" onClick={reload}>Retry</button>
        </div>
      ) : null}

      {data && data.length === 0 ? (
        <EmptyState
          icon={IconBox}
          title={debounced ? 'Koi product nahi mila' : 'Abhi koi product nahi'}
          text="Naya product add karo, phir stock aur sale track karo."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormOpen('new')}>
              <IconPlus size={16} /> Naya product
            </button>
          }
        />
      ) : null}

      <div className="product-list">
        {(data ?? []).map((product) => (
          <article key={product.id} className="card product-card">
            <header className="product-head">
              <div>
                <h3>{product.name}</h3>
                <p className="muted small">
                  {formatPaise(product.sellingPricePaise)} / {product.unit}
                  {product.costPricePaise != null
                    ? ` · cost ${formatPaise(product.costPricePaise)}`
                    : ''}
                </p>
              </div>
              {product.lowStock ? (
                <span className="badge badge-warn">
                  <IconAlert size={14} /> Low
                </span>
              ) : (
                <span className="badge badge-ok">OK</span>
              )}
            </header>

            <div className="product-row">
              <p className="stock-qty">
                <strong>{product.stockQty}</strong> <span className="muted small">{product.unit}</span>
              </p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => setAdjustTarget({ product, delta: 1 })}
                >
                  + Stock
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setAdjustTarget({ product, delta: -1 })}
                >
                  −
                </button>
                <button type="button" className="link-button" onClick={() => setFormOpen(product)}>
                  Edit
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {formOpen ? (
        <ProductSheet
          product={formOpen === 'new' ? null : formOpen}
          onClose={() => setFormOpen(null)}
          onSaved={(message) => {
            notify?.(message);
            setFormOpen(null);
            reload();
          }}
        />
      ) : null}

      {adjustTarget ? (
        <AdjustSheet
          product={adjustTarget.product}
          initialDelta={adjustTarget.delta}
          onClose={() => setAdjustTarget(null)}
          onSaved={(message) => {
            notify?.(message);
            setAdjustTarget(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function ProductSheet({ product, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: product?.name ?? '',
    unit: product?.unit ?? 'pcs',
    selling: product ? String(product.sellingPricePaise / 100) : '',
    cost: product?.costPricePaise != null ? String(product.costPricePaise / 100) : '',
    stock: '',
    threshold: product ? String(product.lowStockThreshold) : '5',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (!form.name.trim()) {
      setError('Product ka naam daalo.');
      return;
    }
    const sellingPaise = parseRupeesToPaise(form.selling || '0');
    const costPaise = form.cost ? parseRupeesToPaise(form.cost) : null;

    if (sellingPaise === null) {
      setError('Sahi selling price daalo.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (product) {
        await api.updateProduct(product.id, {
          name: form.name.trim(),
          unit: form.unit.trim() || 'pcs',
          sellingPricePaise: sellingPaise,
          costPricePaise: costPaise,
          lowStockThreshold: Number(form.threshold) || 0,
        });
        onSaved(`${form.name.trim()} update ho gaya.`);
      } else {
        await api.createProduct({
          name: form.name.trim(),
          unit: form.unit.trim() || 'pcs',
          sellingPricePaise: sellingPaise,
          costPricePaise: costPaise,
          stockQty: Number(form.stock) || 0,
          lowStockThreshold: Number(form.threshold) || 0,
        });
        onSaved(`${form.name.trim()} add ho gaya.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={product ? 'Product edit karo' : 'Naya product'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="product-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id="product-form" className="form" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="product-name">Naam</label>
          <input
            id="product-name"
            className="input"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Doodh (500 ml)"
            autoFocus
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="product-unit">Unit</label>
            <input
              id="product-unit"
              className="input"
              value={form.unit}
              onChange={(event) => update('unit', event.target.value)}
              placeholder="packet / kg / pcs"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="product-threshold">Low-stock alert</label>
            <input
              id="product-threshold"
              className="input"
              type="number"
              min="0"
              value={form.threshold}
              onChange={(event) => update('threshold', event.target.value)}
            />
          </div>
        </div>
        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="product-selling">Selling price (₹)</label>
            <input
              id="product-selling"
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={form.selling}
              onChange={(event) => update('selling', event.target.value)}
              placeholder="30"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="product-cost">Cost price (₹)</label>
            <input
              id="product-cost"
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={form.cost}
              onChange={(event) => update('cost', event.target.value)}
              placeholder="optional"
            />
          </div>
        </div>
        {!product ? (
          <div className="field">
            <label className="label" htmlFor="product-stock">Opening stock</label>
            <input
              id="product-stock"
              className="input"
              type="number"
              min="0"
              value={form.stock}
              onChange={(event) => update('stock', event.target.value)}
              placeholder="0"
            />
          </div>
        ) : null}
        {error ? <p className="form-error">{error}</p> : null}
      </form>
    </Modal>
  );
}

function AdjustSheet({ product, initialDelta, onClose, onSaved }) {
  const [delta, setDelta] = useState(String(initialDelta ?? 1));
  const [reason, setReason] = useState('restock');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const value = Number(delta);
    if (!Number.isInteger(value) || value === 0) {
      setError('Zero se alag poora number daalo.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api.stockMovement({
        productId: product.id,
        quantityDelta: value,
        reason,
      });
      onSaved(`${product.name}: ${value > 0 ? '+' : ''}${value} → ${updated.stockQty} ${updated.unit}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`${product.name} stock`}
      subtitle={`Abhi ${product.stockQty} ${product.unit}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="adjust-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id="adjust-form" className="form" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="adjust-delta">
            Change ({product.unit}) — negative se kam hoga
          </label>
          <input
            id="adjust-delta"
            className="input"
            type="number"
            step="1"
            value={delta}
            onChange={(event) => setDelta(event.target.value)}
            autoFocus
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="adjust-reason">Reason</label>
          <select
            id="adjust-reason"
            className="input select"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          >
            <option value="restock">Naya maal aaya</option>
            <option value="supplier">Supplier delivery</option>
            <option value="damage">Damage / kharab</option>
            <option value="correction">Correction</option>
          </select>
        </div>
        {error ? <p className="form-error">{error}</p> : null}
      </form>
    </Modal>
  );
}
