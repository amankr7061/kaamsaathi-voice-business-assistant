import { Router } from 'express';
import { createReminder, listReminders, updateReminder } from '../services/remindersService.js';

const router = Router();

router.get('/reminders', (req, res) => {
  const includeCompleted = req.query.includeCompleted !== 'false';
  res.json(listReminders(req.auth.shopId, { includeCompleted }));
});

router.post('/reminders', (req, res) => {
  res.status(201).json(createReminder(req.auth.shopId, req.body ?? {}));
});

router.patch('/reminders/:id', (req, res) => {
  res.json(updateReminder(req.auth.shopId, req.params.id, req.body ?? {}));
});

export default router;
