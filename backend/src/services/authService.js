import { db, nowIso } from '../db/database.js';
import { badRequest, conflict, unauthorized } from '../utils/http.js';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  SESSION_TTL_DAYS,
  verifyPassword,
} from '../utils/security.js';

function sessionExpiryIso() {
  return new Date(Date.now() + SESSION_TTL_DAYS * 24 * 3600 * 1000).toISOString();
}

function createSessionRecord(userId, shopId) {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = sessionExpiryIso();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, shop_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(tokenHash, userId, shopId, expiresAt, nowIso());
  return { rawToken, expiresAt };
}

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

export function registerUser({ name, username, shopName, password }) {
  const cleanName = String(name || '').trim();
  const cleanUsername = normalizeUsername(username);
  const cleanShop = String(shopName || '').trim();
  const rawPassword = String(password || '');

  if (cleanName.length < 2) {
    throw badRequest('Your name must be at least 2 characters.', { name: 'required' });
  }
  if (cleanUsername.length < 3 || cleanUsername.length > 60) {
    throw badRequest('Phone or username must be 3 to 60 characters.', { username: 'invalid' });
  }
  if (cleanShop.length < 2 || cleanShop.length > 80) {
    throw badRequest('Shop name must be 2 to 80 characters.', { shopName: 'invalid' });
  }
  if (rawPassword.length < 6) {
    throw badRequest('Password must be at least 6 characters.', { password: 'too_short' });
  }

  const existing = db.prepare(`SELECT id FROM users WHERE username = ?`).get(cleanUsername);
  if (existing) {
    throw conflict('An account with this phone/username already exists.', 'username_taken', {
      username: 'taken',
    });
  }

  const passwordHash = hashPassword(rawPassword);
  const createdAt = nowIso();

  const created = db.transaction(() => {
    const userId = Number(
      db
        .prepare(`INSERT INTO users (name, username, password_hash, created_at) VALUES (?, ?, ?, ?)`)
        .run(cleanName.slice(0, 80), cleanUsername, passwordHash, createdAt).lastInsertRowid,
    );

    const shopId = Number(
      db
        .prepare(
          `INSERT INTO shops (name, preferred_language, auto_detect_language, voice_reply, is_demo_data, created_at)
           VALUES (?, 'hi', 1, 1, 0, ?)`,
        )
        .run(cleanShop, createdAt).lastInsertRowid,
    );

    db.prepare(
      `INSERT INTO memberships (user_id, shop_id, role, created_at) VALUES (?, ?, 'owner', ?)`,
    ).run(userId, shopId, createdAt);

    const session = createSessionRecord(userId, shopId);
    return { userId, shopId, ...session };
  })();

  return {
    rawToken: created.rawToken,
    expiresAt: created.expiresAt,
    user: { id: created.userId, name: cleanName.slice(0, 80), username: cleanUsername },
    shop: { id: created.shopId, name: cleanShop, role: 'owner', isDemoData: false },
  };
}

export function loginUser({ username, password }) {
  const cleanUsername = normalizeUsername(username);
  const rawPassword = String(password || '');
  if (!cleanUsername || !rawPassword) {
    throw badRequest('Phone/username and password are required.');
  }

  const user = db
    .prepare(`SELECT id, name, username, password_hash AS passwordHash FROM users WHERE username = ?`)
    .get(cleanUsername);

  if (!user || !verifyPassword(rawPassword, user.passwordHash)) {
    throw unauthorized('Invalid phone/username or password.');
  }

  const membership = db
    .prepare(
      `SELECT m.role, s.id AS shopId, s.name AS shopName, s.is_demo_data AS isDemoData
       FROM memberships m
       JOIN shops s ON s.id = m.shop_id
       WHERE m.user_id = ?
       ORDER BY m.id ASC
       LIMIT 1`,
    )
    .get(user.id);

  if (!membership) {
    throw unauthorized('No shop membership found for this account.');
  }

  // Prune expired sessions opportunistically
  db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).run(nowIso());

  const { rawToken, expiresAt } = createSessionRecord(user.id, membership.shopId);
  return {
    rawToken,
    expiresAt,
    user: { id: user.id, name: user.name, username: user.username },
    shop: {
      id: membership.shopId,
      name: membership.shopName,
      role: membership.role,
      isDemoData: Boolean(membership.isDemoData),
    },
  };
}

export function getSessionByToken(rawToken) {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT
         ses.user_id AS userId,
         ses.shop_id AS shopId,
         ses.expires_at AS expiresAt,
         u.name AS userName,
         u.username,
         s.name AS shopName,
         s.is_demo_data AS isDemoData,
         m.role
       FROM sessions ses
       JOIN users u ON u.id = ses.user_id
       JOIN shops s ON s.id = ses.shop_id
       JOIN memberships m ON m.user_id = ses.user_id AND m.shop_id = ses.shop_id
       WHERE ses.token_hash = ?`,
    )
    .get(tokenHash);

  if (!row) return null;
  if (Date.parse(row.expiresAt) <= Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }

  return {
    userId: row.userId,
    shopId: row.shopId,
    role: row.role,
    user: { id: row.userId, name: row.userName, username: row.username },
    shop: {
      id: row.shopId,
      name: row.shopName,
      role: row.role,
      isDemoData: Boolean(row.isDemoData),
    },
  };
}

export function logoutSession(rawToken) {
  if (!rawToken) return;
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashSessionToken(rawToken));
}
