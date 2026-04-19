const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { get, all, run } = require('../db/database');

// Auth middleware
function auth(req, res, next) {
  if (!req.session.userId) return res.json({ success: false, message: 'Unauthorized' });
  next();
}

// ─── USERS ───────────────────────────────────────────

// Get user profile
router.get('/users/:username', auth, (req, res) => {
  const user = get('SELECT id,username,display_name,bio,avatar,created_at FROM users WHERE username = ?', [req.params.username]);
  if (!user) return res.json({ success: false, message: 'User not found' });

  const posts = all(`
    SELECT p.*, u.username, u.display_name, u.avatar,
      (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) as likes,
      (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id AND user_id = ?) as liked
    FROM posts p JOIN users u ON p.user_id = u.id
    WHERE p.user_id = ? ORDER BY p.created_at DESC
  `, [req.session.userId, user.id]);

  const followers = get('SELECT COUNT(*) as c FROM follows WHERE following_id = ?', [user.id]);
  const following = get('SELECT COUNT(*) as c FROM follows WHERE follower_id = ?', [user.id]);
  const isFollowing = get('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?', [req.session.userId, user.id]);

  res.json({
    success: true, user,
    posts,
    followers: followers.c,
    following: following.c,
    isFollowing: !!isFollowing
  });
});

// Update profile
router.put('/users/me/update', auth, (req, res) => {
  const { display_name, bio, avatar } = req.body;
  run('UPDATE users SET display_name=?,bio=?,avatar=? WHERE id=?',
    [display_name, bio, avatar, req.session.userId]);
  const user = get('SELECT id,username,display_name,bio,avatar,created_at FROM users WHERE id=?', [req.session.userId]);
  res.json({ success: true, user });
});

// Follow / Unfollow
router.post('/users/:id/follow', auth, (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.session.userId) return res.json({ success: false, message: 'Cannot follow yourself' });
  const existing = get('SELECT 1 FROM follows WHERE follower_id=? AND following_id=?', [req.session.userId, targetId]);
  if (existing) {
    run('DELETE FROM follows WHERE follower_id=? AND following_id=?', [req.session.userId, targetId]);
    res.json({ success: true, following: false });
  } else {
    run('INSERT INTO follows (follower_id, following_id) VALUES (?,?)', [req.session.userId, targetId]);
    res.json({ success: true, following: true });
  }
});

// Search users
router.get('/search/users', auth, (req, res) => {
  const q = '%' + (req.query.q || '') + '%';
  const users = all(
    'SELECT id,username,display_name,avatar FROM users WHERE username LIKE ? OR display_name LIKE ? LIMIT 10',
    [q, q]
  );
  res.json({ success: true, users });
});

// ─── POSTS ───────────────────────────────────────────

// Feed (posts from following + own)
router.get('/feed', auth, (req, res) => {
  const posts = all(`
    SELECT p.*, u.username, u.display_name, u.avatar,
      (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) as likes,
      (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id AND user_id = ?) as liked
    FROM posts p JOIN users u ON p.user_id = u.id
    WHERE p.user_id = ? OR p.user_id IN (
      SELECT following_id FROM follows WHERE follower_id = ?
    )
    ORDER BY p.created_at DESC LIMIT 30
  `, [req.session.userId, req.session.userId, req.session.userId]);
  res.json({ success: true, posts });
});

// Explore (all posts)
router.get('/explore', auth, (req, res) => {
  const posts = all(`
    SELECT p.*, u.username, u.display_name, u.avatar,
      (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) as likes,
      (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id AND user_id = ?) as liked
    FROM posts p JOIN users u ON p.user_id = u.id
    ORDER BY p.created_at DESC LIMIT 50
  `, [req.session.userId]);
  res.json({ success: true, posts });
});

// Create post
router.post('/posts', auth, (req, res) => {
  const { content, image } = req.body;
  if (!content || !content.trim()) return res.json({ success: false, message: 'Konten tidak boleh kosong.' });
  if (content.length > 500) return res.json({ success: false, message: 'Maksimal 500 karakter.' });

  const id = uuidv4();
  run('INSERT INTO posts (id,user_id,content,image) VALUES (?,?,?,?)',
    [id, req.session.userId, content.trim(), image || '']);

  const post = get(`
    SELECT p.*, u.username, u.display_name, u.avatar, 0 as likes, 0 as liked
    FROM posts p JOIN users u ON p.user_id = u.id WHERE p.id = ?
  `, [id]);
  res.json({ success: true, post });
});

// Delete post
router.delete('/posts/:id', auth, (req, res) => {
  const post = get('SELECT * FROM posts WHERE id=? AND user_id=?', [req.params.id, req.session.userId]);
  if (!post) return res.json({ success: false, message: 'Post not found' });
  run('DELETE FROM posts WHERE id=?', [req.params.id]);
  run('DELETE FROM post_likes WHERE post_id=?', [req.params.id]);
  run('DELETE FROM comments WHERE post_id=?', [req.params.id]);
  res.json({ success: true });
});

// Like / Unlike post
router.post('/posts/:id/like', auth, (req, res) => {
  const existing = get('SELECT 1 FROM post_likes WHERE post_id=? AND user_id=?', [req.params.id, req.session.userId]);
  if (existing) {
    run('DELETE FROM post_likes WHERE post_id=? AND user_id=?', [req.params.id, req.session.userId]);
    res.json({ success: true, liked: false });
  } else {
    run('INSERT INTO post_likes (post_id,user_id) VALUES (?,?)', [req.params.id, req.session.userId]);
    res.json({ success: true, liked: true });
  }
});

// Get comments
router.get('/posts/:id/comments', auth, (req, res) => {
  const comments = all(`
    SELECT c.*, u.username, u.display_name, u.avatar
    FROM comments c JOIN users u ON c.user_id = u.id
    WHERE c.post_id = ? ORDER BY c.created_at ASC
  `, [req.params.id]);
  res.json({ success: true, comments });
});

// Add comment
router.post('/posts/:id/comments', auth, (req, res) => {
  const { content } = req.body;
  if (!content || !content.trim()) return res.json({ success: false });
  const id = uuidv4();
  run('INSERT INTO comments (id,post_id,user_id,content) VALUES (?,?,?,?)',
    [id, req.params.id, req.session.userId, content.trim()]);
  const comment = get(`
    SELECT c.*, u.username, u.display_name, u.avatar
    FROM comments c JOIN users u ON c.user_id = u.id WHERE c.id = ?
  `, [id]);
  res.json({ success: true, comment });
});

// ─── MESSAGES ────────────────────────────────────────

// Get conversations list
router.get('/conversations', auth, (req, res) => {
  const convos = all(`
    SELECT DISTINCT
      CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END as other_id,
      u.username, u.display_name, u.avatar,
      m.content as last_message,
      m.created_at as last_time,
      SUM(CASE WHEN m.receiver_id = ? AND m.read = 0 THEN 1 ELSE 0 END) as unread
    FROM messages m
    JOIN users u ON u.id = CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END
    WHERE m.sender_id = ? OR m.receiver_id = ?
    GROUP BY other_id
    ORDER BY m.created_at DESC
  `, [req.session.userId, req.session.userId, req.session.userId, req.session.userId, req.session.userId]);
  res.json({ success: true, conversations: convos });
});

// Get messages with a user
router.get('/messages/:userId', auth, (req, res) => {
  // mark as read
  run('UPDATE messages SET read=1 WHERE sender_id=? AND receiver_id=?',
    [req.params.userId, req.session.userId]);

  const messages = all(`
    SELECT m.*, u.username, u.display_name, u.avatar
    FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE (m.sender_id=? AND m.receiver_id=?) OR (m.sender_id=? AND m.receiver_id=?)
    ORDER BY m.created_at ASC LIMIT 100
  `, [req.session.userId, req.params.userId, req.params.userId, req.session.userId]);

  const otherUser = get('SELECT id,username,display_name,avatar FROM users WHERE id=?', [req.params.userId]);
  res.json({ success: true, messages, otherUser });
});

module.exports = router;
