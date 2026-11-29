import { getSessionByToken } from '../services/authService.js';
import { unauthorized } from '../utils/http.js';
import { parseCookies, SESSION_COOKIE_NAME } from '../utils/security.js';

export function extractSessionToken(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  if (cookies[SESSION_COOKIE_NAME]) return cookies[SESSION_COOKIE_NAME];
  const auth = req.get('Authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

export function requireAuth(req, _res, next) {
  const token = extractSessionToken(req);
  const session = getSessionByToken(token);
  if (!session) {
    next(unauthorized('Please sign in to access your shop database.'));
    return;
  }
  req.auth = session;
  next();
}
