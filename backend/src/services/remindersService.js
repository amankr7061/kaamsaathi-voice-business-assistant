import { db, nowIso } from '../db/database.js';
import { badRequest, notFound } from '../utils/http.js';
import { parseId } from '../utils/validate.js';

export function listReminders(shopId, { includeCompleted = true } = {}) {
  return db
    .prepare(
      `SELECT id, title, due_at AS dueAt, completed_at AS completedAt, created_at AS createdAt
       FROM reminders
       WHERE shop_id = ?
       ${includeCompleted ? '' : 'AND completed_at IS NULL'}
       ORDER BY CASE WHEN completed_at IS NULL THEN 0 ELSE 1 END,
                CASE WHEN due_at IS NULL THEN 1 ELSE 0 END,
                due_at ASC, id DESC`,
    )
    .all(shopId);
}

export function createReminder(shopId, { title, dueAt = null }) {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle || cleanTitle.length < 2) {
    throw badRequest('Reminder title must be at least 2 characters.', { title: 'required' });
  }
  const cleanDue = dueAt
    ? (() => {
        const ms = Date.parse(String(dueAt));
        if (Number.isNaN(ms)) throw badRequest('dueAt must be a valid date.', { dueAt: 'invalid' });
        return new Date(ms).toISOString();
      })()
    : null;

  const createdAt = nowIso();
  const res = db
    .prepare(`INSERT INTO reminders (shop_id, title, due_at, completed_at, created_at) VALUES (?, ?, ?, NULL, ?)`)
    .run(shopId, cleanTitle.slice(0, 200), cleanDue, createdAt);

  return {
    id: res.lastInsertRowid,
    title: cleanTitle.slice(0, 200),
    dueAt: cleanDue,
    completedAt: null,
    createdAt,
  };
}

export function updateReminder(shopId, id, { completed, title, dueAt }) {
  const reminderId = parseId(id, 'reminderId');
  const existing = db.prepare(`SELECT * FROM reminders WHERE id = ? AND shop_id = ?`).get(reminderId, shopId);
  if (!existing) throw notFound('Reminder not found');

  const nextTitle =
    title !== undefined ? String(title).trim().slice(0, 200) || existing.title : existing.title;
  const nextDue =
    dueAt !== undefined
      ? dueAt === null || dueAt === ''
        ? null
        : (() => {
            const ms = Date.parse(String(dueAt));
            if (Number.isNaN(ms)) throw badRequest('dueAt must be a valid date.', { dueAt: 'invalid' });
            return new Date(ms).toISOString();
          })()
      : existing.due_at;
  const nextCompleted =
    completed === undefined
      ? existing.completed_at
      : completed
        ? existing.completed_at || nowIso()
        : null;

  db.prepare(`UPDATE reminders SET title = ?, due_at = ?, completed_at = ? WHERE id = ? AND shop_id = ?`).run(
    nextTitle,
    nextDue,
    nextCompleted,
    reminderId,
    shopId,
  );

  return db
    .prepare(`SELECT id, title, due_at AS dueAt, completed_at AS completedAt, created_at AS createdAt FROM reminders WHERE id = ? AND shop_id = ?`)
    .get(reminderId, shopId);
}
