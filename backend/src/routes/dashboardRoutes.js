import { Router } from 'express';
import { getDashboard } from '../services/dashboardService.js';

const router = Router();

router.get('/dashboard', (req, res) => {
  const range = ['today', '7d', '30d'].includes(req.query.range) ? req.query.range : 'today';
  res.json(getDashboard(req.auth.shopId, range));
});

export default router;
