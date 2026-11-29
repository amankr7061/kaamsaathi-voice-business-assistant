import { Router } from 'express';
import { getPublicSettings, updateSettings } from '../services/settingsService.js';

const router = Router();

router.get('/settings', (req, res) => {
  res.json(getPublicSettings(req.auth.shopId));
});

router.patch('/settings', (req, res) => {
  res.json(updateSettings(req.auth.shopId, req.body ?? {}));
});

export default router;
