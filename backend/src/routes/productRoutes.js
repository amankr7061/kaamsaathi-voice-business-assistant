import { Router } from 'express';
import {
  createProduct,
  listProducts,
  listStockMovements,
  recordStockMovement,
  updateProduct,
} from '../services/stockService.js';

const router = Router();

router.get('/products', (req, res) => {
  const includeInactive = req.query.includeInactive === 'true';
  const search = typeof req.query.q === 'string' ? req.query.q : '';
  res.json(listProducts(req.auth.shopId, { includeInactive, search }));
});

router.post('/products', (req, res) => {
  res.status(201).json(createProduct(req.auth.shopId, req.body ?? {}));
});

router.patch('/products/:id', (req, res) => {
  res.json(updateProduct(req.auth.shopId, req.params.id, req.body ?? {}));
});

router.get('/stock-movements', (req, res) => {
  const productId = req.query.productId || null;
  res.json(listStockMovements(req.auth.shopId, productId, req.query.limit));
});

router.post('/stock-movements', (req, res) => {
  const result = recordStockMovement(req.auth.shopId, {
    ...(req.body ?? {}),
    clientRequestId: req.body?.clientRequestId || req.get('Idempotency-Key'),
  });
  res.status(result.deduplicated ? 200 : 201).json(result);
});

export default router;
