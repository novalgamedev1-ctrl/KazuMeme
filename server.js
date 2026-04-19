require('dotenv').config();
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { getDb, get, run, all } = require('./db/database');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

const PORT = process.env.PORT || 3000;

// ─── MIDDLEWARE ───────────────────────────────────────
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'space-socmed-secret-2025',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false, maxAge: 7 * 24 * 60 * 60 * 1000 }
});
app.use(sessionMiddleware);

// ─── PASSPORT ─────────────────────────────────────────
app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser((id, done) => {
  const user = get('SELECT * FROM users WHERE id = ?', [id]);
  done(null, user);
});

// Google Strategy
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK || `http://localhost:${PORT}/auth/google/callback`
  }, (accessToken, refreshToken, profile, done) => {
    let user = get('SELECT * FROM users WHERE google_id = ?', [profile.id]);
    if (!user) {
      // Check if email already registered
      user = get('SELECT * FROM users WHERE email = ?', [profile.emails[0].value]);
      if (user) {
        run('UPDATE users SET google_id=? WHERE id=?', [profile.id, user.id]);
        user = get('SELECT * FROM users WHERE id=?', [user.id]);
      } else {
        const id = uuidv4();
        let username = profile.displayName.replace(/\s+/g, '').toLowerCase();
        // Ensure unique username
        const exists = get('SELECT id FROM users WHERE username=?', [username]);
        if (exists) username = username + '_' + Date.now().toString().slice(-4);
        run('INSERT INTO users (id,username,email,google_id,display_name,avatar) VALUES (?,?,?,?,?,?)',
          [id, username, profile.emails[0].value, profile.id, profile.displayName,
           profile.photos[0]?.value || '']);
        user = get('SELECT * FROM users WHERE id=?', [id]);
      }
    }
    return done(null, user);
  }));
}

// ─── ROUTES ───────────────────────────────────────────
app.use('/auth', require('./routes/auth'));
app.use('/api', require('./routes/api'));

// Serve SPA
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── SOCKET.IO ────────────────────────────────────────
const userSockets = new Map(); // userId -> socketId

// Share session with socket.io
io.use((socket, next) => {
  sessionMiddleware(socket.request, {}, next);
});

io.on('connection', (socket) => {
  const userId = socket.request.session?.userId;
  if (!userId) return;

  userSockets.set(userId, socket.id);
  socket.join(`user:${userId}`);

  // Send message
  socket.on('send_message', (data) => {
    const { receiverId, content } = data;
    if (!content?.trim() || !receiverId) return;

    const id = uuidv4();
    run('INSERT INTO messages (id,sender_id,receiver_id,content) VALUES (?,?,?,?)',
      [id, userId, receiverId, content.trim()]);

    const sender = get('SELECT id,username,display_name,avatar FROM users WHERE id=?', [userId]);
    const message = {
      id, sender_id: userId, receiver_id: receiverId,
      content: content.trim(),
      created_at: new Date().toISOString(),
      username: sender.username,
      display_name: sender.display_name,
      avatar: sender.avatar
    };

    // Send to receiver
    io.to(`user:${receiverId}`).emit('new_message', message);
    // Echo to sender
    socket.emit('message_sent', message);
  });

  // Typing indicator
  socket.on('typing', (data) => {
    const sender = get('SELECT username,display_name FROM users WHERE id=?', [userId]);
    io.to(`user:${data.receiverId}`).emit('user_typing', {
      userId, username: sender.username, typing: data.typing
    });
  });

  socket.on('disconnect', () => {
    userSockets.delete(userId);
  });
});

// ─── START ────────────────────────────────────────────
async function start() {
  await getDb(); // init db
  httpServer.listen(PORT, () => {
    console.log(`\n🚀 Space Social running at http://localhost:${PORT}`);
    console.log(`📦 Database: socmed.db`);
    console.log(`🔑 Google OAuth: ${process.env.GOOGLE_CLIENT_ID ? 'Enabled' : 'Disabled (add .env to enable)'}\n`);
  });
}
start();
