const express = require('express');
const db = require('../../db/database');

const router = express.Router();


router.get('/', (req, res) => {
  const authors = db.prepare('SELECT * FROM authors ORDER BY id').all();
  res.json(authors);
});


router.get('/:id', (req, res) => {
  const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(req.params.id);
  if (!author) {
    return res.status(404).json({ error: 'Author not found' });
  }
  res.json(author);
});


router.post('/', (req, res) => {
  const { name, bio } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }
  const info = db
    .prepare('INSERT INTO authors (name, bio) VALUES (?, ?)')
    .run(name, bio ?? null);
  const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(author);
});


router.patch('/:id', (req, res) => {
  const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(req.params.id);
  if (!author) {
    return res.status(404).json({ error: 'Author not found' });
  }
  const { name, bio } = req.body;
  const updated = {
    name: name !== undefined ? name : author.name,
    bio: bio !== undefined ? bio : author.bio,
  };
  db.prepare('UPDATE authors SET name = ?, bio = ? WHERE id = ?').run(
    updated.name,
    updated.bio,
    req.params.id
  );
  const result = db.prepare('SELECT * FROM authors WHERE id = ?').get(req.params.id);
  res.json(result);
});


router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM authors WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Author not found' });
  }
  res.status(204).end();
});


router.get('/:id/books', (req, res) => {
  const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(req.params.id);
  if (!author) {
    return res.status(404).json({ error: 'Author not found' });
  }
  const books = db
    .prepare('SELECT * FROM books WHERE author_id = ? ORDER BY id')
    .all(req.params.id);
  res.json(books);
});

module.exports = router;
