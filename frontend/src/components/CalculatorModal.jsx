import { useState } from 'react';
import Modal from './Modal.jsx';
import { calculatePriceForQuantity, convertMeasurement } from '../utils/unitConverter.js';
import { formatPaise } from '../utils/money.js';

export default function CalculatorModal({ onClose }) {
  const [mode, setMode] = useState('price'); // 'price' | 'convert'
  const [qty, setQty] = useState('500');
  const [qtyUnit, setQtyUnit] = useState('g');
  const [rateRupees, setRateRupees] = useState('65');
  const [rateUnit, setRateUnit] = useState('kg');
  const [targetUnit, setTargetUnit] = useState('kg');

  const priceCalc = calculatePriceForQuantity({
    quantity: Number(qty),
    quantityUnit: qtyUnit,
    rateRupees: Number(rateRupees),
    rateUnit,
  });

  const unitConv = convertMeasurement(Number(qty), qtyUnit, targetUnit);

  return (
    <Modal title="Price & Weight Calculator" onClose={onClose}>
      <div className="segmented" role="tablist" aria-label="Calculator mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'price'}
          className={`seg-btn${mode === 'price' ? ' active' : ''}`}
          onClick={() => setMode('price')}
        >
          Price by Weight/Volume
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'convert'}
          className={`seg-btn${mode === 'convert' ? ' active' : ''}`}
          onClick={() => setMode('convert')}
        >
          Unit Converter
        </button>
      </div>

      <div className="form-grid">
        <label className="field">
          <span>Quantity</span>
          <input
            type="number"
            min="0"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="e.g. 500"
          />
        </label>

        <label className="field">
          <span>Quantity Unit</span>
          <select value={qtyUnit} onChange={(e) => setQtyUnit(e.target.value)}>
            <option value="kg">kg (Kilogram)</option>
            <option value="g">g (Gram)</option>
            <option value="litre">litre</option>
            <option value="ml">ml</option>
          </select>
        </label>

        {mode === 'price' ? (
          <>
            <label className="field">
              <span>Rate (₹)</span>
              <input
                type="number"
                min="0"
                step="any"
                value={rateRupees}
                onChange={(e) => setRateRupees(e.target.value)}
                placeholder="e.g. 65"
              />
            </label>
            <label className="field">
              <span>Per Unit</span>
              <select value={rateUnit} onChange={(e) => setRateUnit(e.target.value)}>
                <option value="kg">per kg</option>
                <option value="g">per g</option>
                <option value="litre">per litre</option>
                <option value="ml">per ml</option>
              </select>
            </label>
          </>
        ) : (
          <label className="field field-span">
            <span>Convert To Unit</span>
            <select value={targetUnit} onChange={(e) => setTargetUnit(e.target.value)}>
              <option value="kg">kg (Kilogram)</option>
              <option value="g">g (Gram)</option>
              <option value="litre">litre</option>
              <option value="ml">ml</option>
            </select>
          </label>
        )}
      </div>

      <div className="calc-result">
        {mode === 'price' ? (
          priceCalc.ok ? (
            <>
              <p className="muted small">
                {qty || 0} {qtyUnit} = {priceCalc.equivalentRateUnits} {rateUnit} × ₹{rateRupees || 0}
              </p>
              <p className="calc-big">{formatPaise(priceCalc.totalPaise)}</p>
            </>
          ) : (
            <p className="inline-error">{priceCalc.error}</p>
          )
        ) : unitConv.ok ? (
          <>
            <p className="muted small">Explicit unit conversion</p>
            <p className="calc-big">
              {qty || 0} {qtyUnit} = {unitConv.value} {targetUnit}
            </p>
          </>
        ) : (
          <p className="inline-error">{unitConv.error}</p>
        )}
      </div>
    </Modal>
  );
}
