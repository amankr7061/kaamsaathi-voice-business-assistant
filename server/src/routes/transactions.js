import { Router } from 'express';
import { badRequest } from '../lib/http.js';
import {
  listTransactions,
  recordExpense,
  recordSale,
  reverseTransaction,
} from '../services/transactions.js';

const router = Router();

function idParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest('Invalid id');
  return id;
}

router.get('/transactions', (req, res) => {
  res.json(
    listTransactions({
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      type: typeof req.query.type === 'string' ? req.query.type : undefined,
    }),
  );
});

router.post('/transactions/sales', (req, res) => {
  res.status(201).json(recordSale(req.body ?? {}));
});

router.post('/transactions/expenses', (req, res) => {
  res.status(201).json(recordExpense(req.body ?? {}));
});

router.post('/transactions/:id/reverse', (req, res) => {
  res.status(201).json(reverseTransaction(idParam(req.params.id)));
});

export default router;
