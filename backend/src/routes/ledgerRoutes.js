import { Router } from 'express';
import {
  recordCompoundSaleAndPayment,
  recordCreditSale,
  recordCustomerPayment,
} from '../services/ledgerService.js';

const router = Router();

router.post('/ledger/credit-sale', (req, res) => {
  const result = recordCreditSale(req.auth.shopId, {
    ...(req.body ?? {}),
    clientRequestId: req.body?.clientRequestId || req.get('Idempotency-Key'),
  });
  res.status(result.deduplicated ? 200 : 201).json(result);
});

router.post('/ledger/payment', (req, res) => {
  const result = recordCustomerPayment(req.auth.shopId, {
    ...(req.body ?? {}),
    clientRequestId: req.body?.clientRequestId || req.get('Idempotency-Key'),
  });
  res.status(result.deduplicated ? 200 : 201).json(result);
});

router.post('/ledger/compound-sale', (req, res) => {
  const result = recordCompoundSaleAndPayment(req.auth.shopId, {
    ...(req.body ?? {}),
    clientRequestId: req.body?.clientRequestId || req.get('Idempotency-Key'),
  });
  res.status(result.deduplicated ? 200 : 201).json(result);
});

export default router;
