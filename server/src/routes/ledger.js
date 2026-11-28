import { Router } from 'express';
import { creditSale, payment } from '../services/ledger.js';

const router = Router();

router.post('/ledger/credit-sale', (req, res) => {
  res.status(201).json(creditSale(req.body ?? {}));
});

router.post('/ledger/payment', (req, res) => {
  res.status(201).json(payment(req.body ?? {}));
});

export default router;
