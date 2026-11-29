import { Router } from 'express';
import {
  listTransactions,
  recordExpense,
  recordSale,
  reverseTransaction,
} from '../services/transactionsService.js';

const router = Router();

router.get('/transactions', (req, res) => {
  res.json(
    listTransactions(req.auth.shopId, {
      from: req.query.from,
      to: req.query.to,
      type: req.query.type,
      customerId: req.query.customerId,
      productId: req.query.productId,
      limit: req.query.limit,
    }),
  );
});

router.post('/transactions/sales', (req, res) => {
  const result = recordSale(req.auth.shopId, {
    ...(req.body ?? {}),
    clientRequestId: req.body?.clientRequestId || req.get('Idempotency-Key'),
  });
  res.status(result.deduplicated ? 200 : 201).json(result);
});

router.post('/transactions/expenses', (req, res) => {
  const result = recordExpense(req.auth.shopId, {
    ...(req.body ?? {}),
    clientRequestId: req.body?.clientRequestId || req.get('Idempotency-Key'),
  });
  res.status(result.deduplicated ? 200 : 201).json(result);
});

router.post('/transactions/:id/reverse', (req, res) => {
  res.status(201).json(reverseTransaction(req.auth.shopId, req.params.id, req.body?.reason));
});

export default router;
