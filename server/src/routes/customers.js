import { Router } from 'express';
import { badRequest } from '../lib/http.js';
import { createCustomer, customerLedger, listCustomers } from '../services/customers.js';

const router = Router();

function idParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest('Invalid id');
  return id;
}

router.get('/customers', (req, res) => {
  res.json(listCustomers(typeof req.query.q === 'string' ? req.query.q.trim() : ''));
});

router.post('/customers', (req, res) => {
  res.status(201).json(createCustomer(req.body ?? {}));
});

router.get('/customers/:id/ledger', (req, res) => {
  res.json(customerLedger(idParam(req.params.id)));
});

export default router;
