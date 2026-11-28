import { Router } from 'express';
import { badRequest } from '../lib/http.js';
import {
  addStockMovement,
  createProduct,
  listProducts,
  stockHistory,
  updateProduct,
} from '../services/stock.js';

const router = Router();

function idParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest('Invalid id');
  return id;
}

router.get('/products', (req, res) => {
  res.json(
    listProducts({
      query: typeof req.query.q === 'string' ? req.query.q.trim() : '',
      lowStockOnly: req.query.lowStock === 'true',
    }),
  );
});

router.post('/products', (req, res) => {
  res.status(201).json(createProduct(req.body ?? {}));
});

router.patch('/products/:id', (req, res) => {
  res.json(updateProduct(idParam(req.params.id), req.body ?? {}));
});

router.get('/products/:id/movements', (req, res) => {
  res.json(stockHistory(idParam(req.params.id)));
});

router.post('/stock-movements', (req, res) => {
  res.status(201).json(addStockMovement(req.body ?? {}));
});

export default router;
