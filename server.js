const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const app = express();

// Middleware
app.use(express.static('public'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Setup multer for image uploads
const upload = multer({ dest: 'public/uploads/' });

// Create uploads folder if it doesn't exist
if (!fs.existsSync('public/uploads')) {
  fs.mkdirSync('public/uploads', { recursive: true });
}

// Database setup
const db = new sqlite3.Database('blog.db', (err) => {
  if (err) console.error(err);
  else console.log('Connected to SQLite database');
});

// Create posts table if it doesn't exist
db.run(`
  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT,
    image TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// ==================== ROUTES ====================

// HOME PAGE - Display all posts
app.get('/', (req, res) => {
  db.all('SELECT * FROM posts ORDER BY created_at DESC', (err, posts) => {
    if (err) {
      return res.status(500).send('Error loading posts');
    }
    res.send(renderHomePage(posts));
  });
});

// SINGLE POST PAGE
app.get('/post/:id', (req, res) => {
  db.get('SELECT * FROM posts WHERE id = ?', [req.params.id], (err, post) => {
    if (err || !post) {
      return res.status(404).send('Post not found');
    }
    res.send(renderPostPage(post));
  });
});

// ADMIN DASHBOARD
app.get('/admin', (req, res) => {
  res.send(renderAdminPage());
});

// API: Get all posts (for dashboard)
app.get('/api/posts', (req, res) => {
  db.all('SELECT * FROM posts ORDER BY created_at DESC', (err, posts) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(posts);
  });
});

// API: Get single post
app.get('/api/posts/:id', (req, res) => {
  db.get('SELECT * FROM posts WHERE id = ?', [req.params.id], (err, post) => {
    if (err || !post) {
      return res.status(404).json({ error: 'Post not found' });
    }
    res.json(post);
  });
});

// API: Create new post
app.post('/api/posts', upload.single('image'), (req, res) => {
  const { title, content, category } = req.body;
  const image = req.file ? `/uploads/${req.file.filename}` : null;

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content required' });
  }

  db.run(
    'INSERT INTO posts (title, content, category, image) VALUES (?, ?, ?, ?)',
    [title, content, category, image],
    function(err) {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json({ id: this.lastID, message: 'Post created' });
    }
  );
});

// API: Update post
app.put('/api/posts/:id', upload.single('image'), (req, res) => {
  const { title, content, category } = req.body;
  let image = req.body.existingImage;

  if (req.file) {
    image = `/uploads/${req.file.filename}`;
  }

  db.run(
    'UPDATE posts SET title = ?, content = ?, category = ?, image = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [title, content, category, image, req.params.id],
    function(err) {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json({ message: 'Post updated' });
    }
  );
});

// API: Delete post
app.delete('/api/posts/:id', (req, res) => {
  db.run('DELETE FROM posts WHERE id = ?', [req.params.id], function(err) {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json({ message: 'Post deleted' });
  });
});

// ==================== PAGE TEMPLATES ====================

function renderHomePage(posts) {
  const postsHTML = posts.map(post => `
    <article class="post-card">
      ${post.image ? `<img src="${post.image}" alt="${post.title}" class="post-image">` : ''}
      <div class="post-content">
        <h2><a href="/post/${post.id}">${escapeHtml(post.title)}</a></h2>
        ${post.category ? `<span class="category">${escapeHtml(post.category)}</span>` : ''}
        <p>${escapeHtml(post.content.substring(0, 150))}...</p>
        <small>${new Date(post.created_at).toLocaleDateString()}</small>
      </div>
    </article>
  `).join('');

  return getBaseHTML(`
    <div class="container">
      <header class="header">
        <h1>💡 Ideas & Giveaways</h1>
        <p>Money-making ideas, free resources & more</p>
        <a href="/admin" class="btn btn-admin">Write Post</a>
      </header>

      <section class="posts">
        ${posts.length > 0 ? postsHTML : '<p class="no-posts">No posts yet. Check back soon!</p>'}
      </section>
    </div>

    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-xxxxxxxxxxxxxxxx"></script>
  `);
}

function renderPostPage(post) {
  return getBaseHTML(`
    <div class="container">
      <a href="/" class="back-link">← Back to posts</a>
      
      <article class="full-post">
        ${post.image ? `<img src="${post.image}" alt="${post.title}" class="featured-image">` : ''}
        <h1>${escapeHtml(post.title)}</h1>
        ${post.category ? `<span class="category">${escapeHtml(post.category)}</span>` : ''}
        <small>${new Date(post.created_at).toLocaleDateString()}</small>
        
        <div class="post-body">${escapeHtml(post.content).replace(/\n/g, '<br>')}</div>

        <div class="admin-actions">
          <a href="/admin?edit=${post.id}" class="btn btn-small">Edit</a>
          <button onclick="deletePost(${post.id})" class="btn btn-small btn-danger">Delete</button>
        </div>
      </article>
    </div>

    <script>
      function deletePost(id) {
        if (confirm('Delete this post?')) {
          fetch(\`/api/posts/\${id}\`, { method: 'DELETE' })
            .then(() => window.location.href = '/');
        }
      }
    </script>
  `);
}

function renderAdminPage() {
  return getBaseHTML(`
    <div class="container admin-container">
      <h1>📝 Admin Dashboard</h1>
      
      <div class="admin-grid">
        <div class="editor-section">
          <h2>Create/Edit Post</h2>
          <form id="postForm" enctype="multipart/form-data">
            <input type="hidden" id="postId" value="">
            
            <label>Title *</label>
            <input type="text" id="title" required placeholder="Post title">
            
            <label>Category</label>
            <select id="category">
              <option value="">Select category</option>
              <option value="Money Making">💰 Money Making</option>
              <option value="Free Giveaway">🎁 Free Giveaway</option>
              <option value="Tutorial">📚 Tutorial</option>
              <option value="News">📰 News</option>
              <option value="Other">✨ Other</option>
            </select>
            
            <label>Featured Image</label>
            <input type="file" id="image" accept="image/*">
            <small>Optional: JPG, PNG (max 5MB)</small>
            
            <label>Content *</label>
            <textarea id="content" required placeholder="Write your post here..." rows="10"></textarea>
            
            <div class="form-actions">
              <button type="submit" class="btn btn-primary">Publish Post</button>
              <button type="reset" class="btn btn-secondary" onclick="clearForm()">Clear</button>
            </div>
          </form>
        </div>

        <div class="posts-list-section">
          <h2>Your Posts</h2>
          <div id="postsList" class="posts-list"></div>
        </div>
      </div>
    </div>

    <script>
      // Load posts when page loads
      loadPosts();

      // Check if editing
      const params = new URLSearchParams(window.location.search);
      if (params.has('edit')) {
        loadPostForEdit(params.get('edit'));
      }

      // Form submit
      document.getElementById('postForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await savePost();
      });

      async function loadPosts() {
        const res = await fetch('/api/posts');
        const posts = await res.json();
        
        const list = document.getElementById('postsList');
        list.innerHTML = posts.map(post => \`
          <div class="post-item">
            <div>
              <strong>\${post.title}</strong>
              <small>\${new Date(post.created_at).toLocaleDateString()}</small>
            </div>
            <div class="post-item-actions">
              <button class="btn btn-small" onclick="editPost(\${post.id})">Edit</button>
              <button class="btn btn-small btn-danger" onclick="deletePost(\${post.id})">Delete</button>
            </div>
          </div>
        \`).join('');
      }

      async function loadPostForEdit(id) {
        const res = await fetch(\`/api/posts/\${id}\`);
        const post = await res.json();
        
        document.getElementById('postId').value = post.id;
        document.getElementById('title').value = post.title;
        document.getElementById('category').value = post.category || '';
        document.getElementById('content').value = post.content;
        
        document.querySelector('h2').textContent = 'Edit Post';
      }

      function editPost(id) {
        window.location.href = \`/admin?edit=\${id}\`;
      }

      async function savePost() {
        const id = document.getElementById('postId').value;
        const formData = new FormData();
        formData.append('title', document.getElementById('title').value);
        formData.append('category', document.getElementById('category').value);
        formData.append('content', document.getElementById('content').value);
        formData.append('image', document.getElementById('image').files[0]);

        const method = id ? 'PUT' : 'POST';
        const url = id ? \`/api/posts/\${id}\` : '/api/posts';

        try {
          const res = await fetch(url, { method, body: formData });
          if (res.ok) {
            alert('Post ' + (id ? 'updated' : 'published') + '!');
            clearForm();
            window.location.href = '/';
          } else {
            alert('Error saving post');
          }
        } catch (err) {
          alert('Error: ' + err.message);
        }
      }

      async function deletePost(id) {
        if (!confirm('Delete this post?')) return;
        
        const res = await fetch(\`/api/posts/\${id}\`, { method: 'DELETE' });
        if (res.ok) {
          alert('Post deleted');
          loadPosts();
        }
      }

      function clearForm() {
        document.getElementById('postForm').reset();
        document.getElementById('postId').value = '';
        document.querySelector('h2').textContent = 'Create/Edit Post';
      }
    </script>
  `);
}

function getBaseHTML(content) {
  return \`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ideas & Giveaways Blog</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: #333;
      line-height: 1.6;
      min-height: 100vh;
    }

    .container {
      max-width: 900px;
      margin: 0 auto;
      padding: 20px;
    }

    .header {
      background: white;
      padding: 40px 30px;
      border-radius: 10px;
      margin-bottom: 30px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(0,0,0,0.1);
    }

    .header h1 {
      font-size: 2.5em;
      margin-bottom: 10px;
      color: #667eea;
    }

    .header p {
      color: #666;
      margin-bottom: 20px;
    }

    .btn {
      display: inline-block;
      padding: 10px 20px;
      border: none;
      border-radius: 5px;
      cursor: pointer;
      text-decoration: none;
      font-weight: 600;
      transition: all 0.3s ease;
      font-size: 14px;
    }

    .btn-primary {
      background: #667eea;
      color: white;
    }

    .btn-primary:hover {
      background: #764ba2;
      transform: translateY(-2px);
    }

    .btn-secondary {
      background: #e0e0e0;
      color: #333;
    }

    .btn-small {
      padding: 5px 15px;
      font-size: 12px;
    }

    .btn-admin {
      background: #667eea;
      color: white;
    }

    .btn-danger {
      background: #ff6b6b;
      color: white;
    }

    .posts {
      display: grid;
      gap: 20px;
      margin-bottom: 40px;
    }

    .post-card {
      background: white;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 10px 30px rgba(0,0,0,0.1);
      transition: transform 0.3s ease;
    }

    .post-card:hover {
      transform: translateY(-5px);
    }

    .post-image {
      width: 100%;
      height: 250px;
      object-fit: cover;
    }

    .post-content {
      padding: 20px;
    }

    .post-content h2 {
      margin-bottom: 10px;
      font-size: 1.5em;
    }

    .post-content a {
      color: #667eea;
      text-decoration: none;
    }

    .post-content a:hover {
      text-decoration: underline;
    }

    .category {
      display: inline-block;
      background: #667eea;
      color: white;
      padding: 5px 10px;
      border-radius: 20px;
      font-size: 0.8em;
      margin-bottom: 10px;
    }

    .post-content small {
      color: #999;
    }

    .full-post {
      background: white;
      padding: 40px;
      border-radius: 10px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.1);
    }

    .featured-image {
      width: 100%;
      max-height: 400px;
      object-fit: cover;
      border-radius: 10px;
      margin-bottom: 20px;
    }

    .full-post h1 {
      font-size: 2em;
      margin-bottom: 10px;
      color: #667eea;
    }

    .post-body {
      margin: 30px 0;
      font-size: 1.1em;
      line-height: 1.8;
    }

    .back-link {
      color: white;
      text-decoration: none;
      margin-bottom: 20px;
      display: inline-block;
      font-weight: 600;
    }

    .back-link:hover {
      text-decoration: underline;
    }

    .admin-actions {
      margin-top: 30px;
      padding-top: 20px;
      border-top: 1px solid #eee;
      display: flex;
      gap: 10px;
    }

    /* Admin Panel Styles */
    .admin-container {
      background: white;
      padding: 30px;
      border-radius: 10px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.1);
    }

    .admin-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 30px;
      margin-top: 30px;
    }

    .editor-section, .posts-list-section {
      background: #f9f9f9;
      padding: 20px;
      border-radius: 8px;
    }

    .editor-section h2, .posts-list-section h2 {
      color: #667eea;
      margin-bottom: 20px;
    }

    .editor-section label {
      display: block;
      margin-top: 15px;
      font-weight: 600;
      color: #333;
    }

    .editor-section input,
    .editor-section select,
    .editor-section textarea {
      width: 100%;
      padding: 10px;
      margin-top: 5px;
      border: 1px solid #ddd;
      border-radius: 5px;
      font-family: inherit;
    }

    .editor-section input:focus,
    .editor-section select:focus,
    .editor-section textarea:focus {
      outline: none;
      border-color: #667eea;
      box-shadow: 0 0 5px rgba(102, 126, 234, 0.3);
    }

    .editor-section small {
      color: #999;
      display: block;
      margin-top: 5px;
    }

    .form-actions {
      display: flex;
      gap: 10px;
      margin-top: 20px;
    }

    .posts-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .post-item {
      background: white;
      padding: 15px;
      border-radius: 5px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-left: 4px solid #667eea;
    }

    .post-item strong {
      color: #333;
    }

    .post-item-actions {
      display: flex;
      gap: 5px;
    }

    .no-posts {
      text-align: center;
      color: #999;
      padding: 40px;
    }

    @media (max-width: 768px) {
      .admin-grid {
        grid-template-columns: 1fr;
      }

      .header h1 {
        font-size: 1.8em;
      }

      .full-post {
        padding: 20px;
      }
    }
  </style>
</head>
<body>
  \${content}
</body>
</html>\`;
}

function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(\`Blog running on port \${PORT}\`);
});
