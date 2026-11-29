import { Router } from 'express';
import { extractSessionToken } from '../middleware/requireAuth.js';
import {
  getSessionByToken,
  loginUser,
  logoutSession,
  registerUser,
} from '../services/authService.js';
import { unauthorized } from '../utils/http.js';
import { SESSION_COOKIE_NAME, SESSION_TTL_DAYS } from '../utils/security.js';

const router = Router();

function setSessionCookie(req, res, rawToken) {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure || req.get('x-forwarded-proto') === 'https',
    maxAge: SESSION_TTL_DAYS * 24 * 3600 * 1000,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

router.post('/auth/register', (req, res) => {
  const result = registerUser(req.body ?? {});
  setSessionCookie(req, res, result.rawToken);
  res.status(201).json({
    authenticated: true,
    user: result.user,
    shop: result.shop,
  });
});

router.post('/auth/login', (req, res) => {
  const result = loginUser(req.body ?? {});
  setSessionCookie(req, res, result.rawToken);
  res.json({
    authenticated: true,
    user: result.user,
    shop: result.shop,
  });
});

router.post('/auth/logout', (req, res) => {
  const token = extractSessionToken(req);
  logoutSession(token);
  clearSessionCookie(res);
  res.json({ authenticated: false });
});

router.get('/auth/me', (req, res, next) => {
  const token = extractSessionToken(req);
  const session = getSessionByToken(token);
  if (!session) {
    next(unauthorized('Not signed in.'));
    return;
  }
  res.json({
    authenticated: true,
    user: session.user,
    shop: session.shop,
  });
});

export default router;
