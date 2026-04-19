# ⭐ StarNet — Space Social Media

Social media bertema luar angkasa dengan fitur DM realtime, feed, profile, follow, dan komentar.

## 🚀 Cara Jalankan

### 1. Install dependencies
```bash
npm install
```

### 2. Setup environment
```bash
cp .env.example .env
```
Edit `.env` dan isi:
- `SESSION_SECRET` → string acak panjang (wajib)
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` → untuk login Google (opsional)

### 3. Jalankan server
```bash
node server.js
```

Buka browser ke: **http://localhost:3000**

---

## 🔐 Keamanan Password

Password di-hash menggunakan **SHA-256** sebelum disimpan ke database.  
Contoh: password `abc123` → disimpan sebagai `6ca13d52ca70c883e0f0bb101e425a89e8624de51db2d2392593af6a84118090`

---

## 📦 Tech Stack

| Layer | Teknologi |
|-------|-----------|
| Frontend | HTML, CSS, Vanilla JS |
| Backend | Node.js + Express |
| Database | SQL.js (SQLite in-memory + file) |
| Realtime | Socket.io |
| Auth | Session + SHA256 + Google OAuth |

---

## 🗄️ Database Schema

- **users** — id, username, email, password (SHA256), google_id, display_name, bio, avatar
- **posts** — id, user_id, content, image, created_at
- **post_likes** — post_id, user_id
- **comments** — id, post_id, user_id, content
- **follows** — follower_id, following_id
- **messages** — id, sender_id, receiver_id, content, read

Database tersimpan di file `db/socmed.db`

---

## 🌐 Google OAuth Setup

1. Buka https://console.cloud.google.com/
2. Buat project baru
3. APIs & Services → Credentials → Create OAuth 2.0 Client ID
4. Authorized redirect URI: `http://localhost:3000/auth/google/callback`
5. Copy Client ID dan Client Secret ke `.env`

---

## ✨ Fitur

- ✅ Register & Login (SHA256)
- ✅ Login dengan Google OAuth
- ✅ Feed (post dari following)
- ✅ Explore (semua post)
- ✅ Buat / hapus post
- ✅ Like & komentar
- ✅ Follow / unfollow user
- ✅ Direct Message realtime (Socket.io)
- ✅ Typing indicator
- ✅ Edit profile
- ✅ Search user
- ✅ Dark / Light mode
- ✅ Responsive (mobile friendly)
