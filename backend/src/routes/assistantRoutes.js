import { Router } from 'express';
import { listCustomers } from '../services/customersService.js';
import { listProducts } from '../services/stockService.js';
import { interpretBusinessCommand, translateText } from '../services/aiService.js';
import { processAgentMessage } from '../services/agentService.js';
import { detectLanguage } from '../config/languages.js';
import { calculateUnitPrice } from '../utils/calculator.js';

const router = Router();

router.post('/assistant/detect-language', (req, res) => {
  const { text = '', hint = '' } = req.body ?? {};
  res.json(detectLanguage(text, hint));
});

router.post('/assistant/interpret', async (req, res, next) => {
  try {
    const customers = listCustomers(req.auth.shopId);
    const products = listProducts(req.auth.shopId);
    const result = await interpretBusinessCommand({
      text: req.body?.text,
      customers,
      products,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/agent/message', async (req, res, next) => {
  try {
    const result = await processAgentMessage(req.auth.shopId, {
      text: req.body?.text,
      responseLanguage: req.body?.responseLanguage || 'auto',
      context: req.body?.context || {},
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/agent/calculate', (req, res) => {
  const calc = calculateUnitPrice(req.body ?? {});
  if (!calc.ok) {
    res.status(400).json({ error: { code: 'calculation_error', message: calc.error } });
    return;
  }
  res.json(calc);
});

router.post('/translation', async (req, res, next) => {
  try {
    const result = await translateText({
      text: req.body?.text,
      sourceLanguage: req.body?.sourceLanguage || 'auto',
      targetLanguage: req.body?.targetLanguage || 'hi',
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
