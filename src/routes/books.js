const express = require('express');
const db = require('../../db/database');

const router = express.Router();

function getBookWithAuthor(id) {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!book) return null;
  const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(book.author_id);
  return { ...book, author };
}


router.get('/', (req, res) => {
  const { author_id } = req.query;
  let books;
  if (author_id !== undefined) {
    books = db
      .prepare('SELECT * FROM books WHERE author_id = ? ORDER BY id')
      .all(author_id);
  } else {
    books = db.prepare('SELECT * FROM books ORDER BY id').all();
  }
  const withAuthor = books.map((book) => {
    const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(book.author_id);
    return { ...book, author };
  });
  res.json(withAuthor);
});


router.get('/:id', (req, res) => {
  const book = getBookWithAuthor(req.params.id);
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  res.json(book);
});


router.post('/', (req, res) => {
  const { title, year, author_id } = req.body;
  if (!title || author_id === undefined) {
    return res.status(400).json({ error: 'title and author_id are required' });
  }
  const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(author_id);
  if (!author) {
    return res.status(404).json({ error: 'Author not found' });
  }
  const info = db
    .prepare('INSERT INTO books (title, year, author_id) VALUES (?, ?, ?)')
    .run(title, year ?? null, author_id);
  res.status(201).json(getBookWithAuthor(info.lastInsertRowid));
});


router.patch('/:id', (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  const { title, year, author_id } = req.body;

  if (author_id !== undefined) {
    const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(author_id);
    if (!author) {
      return res.status(404).json({ error: 'Author not found' });
    }
  }

  const updated = {
    title: title !== undefined ? title : book.title,
    year: year !== undefined ? year : book.year,
    author_id: author_id !== undefined ? author_id : book.author_id,
  };
  db.prepare('UPDATE books SET title = ?, year = ?, author_id = ? WHERE id = ?').run(
    updated.title,
    updated.year,
    updated.author_id,
    req.params.id
  );
  res.json(getBookWithAuthor(req.params.id));
});


router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM books WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Book not found' });
  }
  res.status(204).end();
});

module.exports = router;
