const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const passport = require('passport');
const { get, run } = require('../db/database');

// SHA256 hash (as required)
function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

// REGISTER
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, display_name } = req.body;
    if (!username || !email || !password) {
      return res.json({ success: false, message: 'Semua field harus diisi.' });
    }
    if (password.length < 6) {
      return res.json({ success: false, message: 'Password minimal 6 karakter.' });
    }
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      return res.json({ success: false, message: 'Username hanya boleh huruf, angka, dan underscore.' });
    }

    const existUser = get('SELECT id FROM users WHERE username = ? OR email = ?', [username, email]);
    if (existUser) {
      return res.json({ success: false, message: 'Username atau email sudah digunakan.' });
    }

    // SHA256 hash password (as requested)
    const hashedPassword = sha256(password);

    const id = uuidv4();
    run(
      'INSERT INTO users (id, username, email, password, display_name) VALUES (?, ?, ?, ?, ?)',
      [id, username, email, hashedPassword, display_name || username]
    );

    const user = get('SELECT * FROM users WHERE id = ?', [id]);
    req.session.userId = user.id;
    res.json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: 'Server error.' });
  }
});

// LOGIN
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.json({ success: false, message: 'Username dan password harus diisi.' });
    }

    const hashedPassword = sha256(password);
    const user = get(
      'SELECT * FROM users WHERE (username = ? OR email = ?) AND password = ?',
      [username, username, hashedPassword]
    );

    if (!user) {
      return res.json({ success: false, message: 'Username/email atau password salah.' });
    }

    req.session.userId = user.id;
    res.json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: 'Server error.' });
  }
});

// LOGOUT
router.post('/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

// CHECK SESSION
router.get('/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = get('SELECT * FROM users WHERE id = ?', [req.session.userId]);
  if (!user) return res.json({ user: null });
  res.json({ user: sanitizeUser(user) });
});

// GOOGLE OAUTH
router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

router.get('/google/callback',
  passport.authenticate('google', { failureRedirect: '/?error=google_failed' }),
  (req, res) => {
    req.session.userId = req.user.id;
    res.redirect('/');
  }
);

function sanitizeUser(user) {
  const { password, ...safe } = user;
  return safe;
}

module.exports = router;
