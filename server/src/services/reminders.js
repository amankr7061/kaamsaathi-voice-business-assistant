import { db } from '../db.js';
import { notFound } from '../lib/http.js';
import { isoDate, optionalText, text } from '../lib/validate.js';

function mapReminder(row) {
  return {
    id: row.id,
    title: row.title,
    dueAt: row.due_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    completed: Boolean(row.completed_at),
  };
}

export function listReminders({ includeCompleted = false } = {}) {
  const rows = db
    .prepare(
      `SELECT * FROM reminders
       ${includeCompleted ? '' : 'WHERE completed_at IS NULL'}
       ORDER BY (due_at IS NULL), due_at ASC, id DESC`,
    )
    .all();
  return rows.map(mapReminder);
}

export function createReminder(body) {
  const title = text(body.title, 'title', { max: 200 });
  const dueAt = body.dueAt ? isoDate(body.dueAt, 'dueAt') : null;
  const info = db
    .prepare('INSERT INTO reminders (title, due_at, created_at) VALUES (?, ?, ?)')
    .run(title, dueAt, new Date().toISOString());
  return mapReminder(db.prepare('SELECT * FROM reminders WHERE id = ?').get(Number(info.lastInsertRowid)));
}

export function updateReminder(id, body) {
  const row = db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
  if (!row) throw notFound('Reminder not found');

  const title = body.title === undefined ? row.title : text(body.title, 'title', { max: 200 });
  const dueAt = body.dueAt === undefined ? row.due_at : body.dueAt ? isoDate(body.dueAt, 'dueAt') : null;
  const completedAt =
    body.completed === undefined ? row.completed_at : body.completed ? new Date().toISOString() : null;

  db.prepare('UPDATE reminders SET title = ?, due_at = ?, completed_at = ? WHERE id = ?').run(
    title,
    dueAt,
    completedAt,
    id,
  );

  return mapReminder(db.prepare('SELECT * FROM reminders WHERE id = ?').get(id));
}

export function deleteReminder(id) {
  const info = db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
  if (info.changes === 0) throw notFound('Reminder not found');
}
