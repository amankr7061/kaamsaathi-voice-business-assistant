import { Router } from 'express';
import { badRequest } from '../lib/http.js';
import {
  createReminder,
  deleteReminder,
  listReminders,
  updateReminder,
} from '../services/reminders.js';

const router = Router();

function idParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest('Invalid id');
  return id;
}

router.get('/reminders', (req, res) => {
  res.json(listReminders({ includeCompleted: req.query.includeCompleted === 'true' }));
});

router.post('/reminders', (req, res) => {
  res.status(201).json(createReminder(req.body ?? {}));
});

router.patch('/reminders/:id', (req, res) => {
  res.json(updateReminder(idParam(req.params.id), req.body ?? {}));
});

router.delete('/reminders/:id', (req, res) => {
  deleteReminder(idParam(req.params.id));
  res.status(204).end();
});

export default router;
