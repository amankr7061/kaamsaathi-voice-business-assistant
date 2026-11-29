import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSpokenLanguage } from '../src/utils/languageDetector.js';
import { parseIntent } from '../src/utils/intentParser.js';
import { calculatePriceForQuantity, convertMeasurement } from '../src/utils/unitConverter.js';
import { formatPaise, parseRupeesToPaise } from '../src/utils/money.js';

test('detectSpokenLanguage identifies all 7 supported languages accurately', () => {
  assert.equal(detectSpokenLanguage('Ramesh ne 500 rupaye udhaar liya').code, 'hi');
  assert.equal(detectSpokenLanguage('Please check total sales today').code, 'en');
  assert.equal(detectSpokenLanguage('৫ কেজি চালের দাম কত').code, 'bn');
  assert.equal(detectSpokenLanguage('୫ କେଜି ଚାଉଳର ଦାମ କେତେ').code, 'or');
  assert.equal(detectSpokenLanguage('5 కిలోల బియ్యం ధర ఎంత').code, 'te');
  assert.equal(detectSpokenLanguage('5 கிலோ அரிசி விலை என்ன').code, 'ta');
  assert.equal(detectSpokenLanguage('मला ५ किलो तांदूळ हवे आहे').code, 'mr');
});

test('parseIntent parses voice commands without guessing unknown/ambiguous entities', () => {
  const customers = [
    { id: 1, name: 'Ramesh Kumar' },
    { id: 2, name: 'Ramesh Sharma' },
  ];
  const products = [{ id: 10, name: 'Full Cream Doodh', unit: 'packet' }];

  const ambiguous = parseIntent('Ramesh ne 500 rupaye udhaar liya', { customers, products });
  assert.equal(ambiguous.intent, 'credit_sale');
  assert.equal(ambiguous.customerMatches.length, 2);
  assert.equal(ambiguous.customerId, '');

  const stockIn = parseIntent('Doodh ke 10 packet add karo', { customers, products });
  assert.equal(stockIn.intent, 'stock_in');
  assert.equal(stockIn.productId, '10');
  assert.equal(stockIn.quantity, '10');
  assert.equal(stockIn.unit, 'packet');
});

test('unitConverter converts explicit kg/g and litre/ml and rejects mixed groups', () => {
  assert.equal(convertMeasurement(500, 'g', 'kg').value, 0.5);
  assert.equal(convertMeasurement(2, 'litre', 'ml').value, 2000);
  assert.equal(convertMeasurement(1, 'kg', 'litre').ok, false);

  const price = calculatePriceForQuantity({
    quantity: 500,
    quantityUnit: 'g',
    rateRupees: 140,
    rateUnit: 'kg',
  });
  assert.equal(price.ok, true);
  assert.equal(price.totalPaise, 7000); // ₹70.00 = 7000 paise
});

test('money helpers store integer paise without floating point drift', () => {
  assert.equal(parseRupeesToPaise('12.50'), 1250);
  assert.equal(parseRupeesToPaise('1,200'), 120000);
  assert.equal(formatPaise(1250), '₹12.5');
});
