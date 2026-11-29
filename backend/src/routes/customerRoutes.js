import { Router } from 'express';
import {
  createCustomer,
  getCustomerLedger,
  listCustomers,
  updateCustomer,
} from '../services/customersService.js';
import { parseId } from '../utils/validate.js';

const router = Router();

router.get('/customers', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json(listCustomers(req.auth.shopId, q));
});

router.post('/customers', (req, res) => {
  res.status(201).json(createCustomer(req.auth.shopId, req.body ?? {}));
});

router.patch('/customers/:id', (req, res) => {
  res.json(updateCustomer(req.auth.shopId, parseId(req.params.id, 'customerId'), req.body ?? {}));
});

router.get('/customers/:id/ledger', (req, res) => {
  res.json(getCustomerLedger(req.auth.shopId, parseId(req.params.id, 'customerId')));
});

export default router;
