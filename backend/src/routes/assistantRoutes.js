import { Router } from 'express';
import { listCustomers } from '../services/customersService.js';
import { listProducts } from '../services/stockService.js';
import { interpretBusinessCommand, translateText } from '../services/aiService.js';
import { detectLanguage } from '../config/languages.js';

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
