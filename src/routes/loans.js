const express = require('express');
const db = require('../../db/database');

const router = express.Router();

function getLoanWithBook(id) {
  const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(id);
  if (!loan) return null;
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(loan.book_id);
  return { ...loan, book };
}


router.get('/', (req, res) => {
  const { returned } = req.query;
  let loans;
  if (returned === 'true') {
    loans = db.prepare('SELECT * FROM loans WHERE returned_at IS NOT NULL ORDER BY id').all();
  } else if (returned === 'false') {
    loans = db.prepare('SELECT * FROM loans WHERE returned_at IS NULL ORDER BY id').all();
  } else {
    loans = db.prepare('SELECT * FROM loans ORDER BY id').all();
  }
  res.json(loans);
});


router.get('/:id', (req, res) => {
  const loan = getLoanWithBook(req.params.id);
  if (!loan) {
    return res.status(404).json({ error: 'Loan not found' });
  }
  res.json(loan);
});


router.post('/', (req, res) => {
  const { book_id, borrower_name } = req.body;
  if (book_id === undefined || !borrower_name) {
    return res.status(400).json({ error: 'book_id and borrower_name are required' });
  }
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(book_id);
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  const activeLoan = db
    .prepare('SELECT * FROM loans WHERE book_id = ? AND returned_at IS NULL')
    .get(book_id);
  if (activeLoan) {
    return res.status(409).json({ error: 'Book is already on active loan' });
  }
  const info = db
    .prepare('INSERT INTO loans (book_id, borrower_name) VALUES (?, ?)')
    .run(book_id, borrower_name);
  res.status(201).json(getLoanWithBook(info.lastInsertRowid));
});


router.patch('/:id/return', (req, res) => {
  const loan = db.prepare('SELECT * FROM loans WHERE id = ?').get(req.params.id);
  if (!loan) {
    return res.status(404).json({ error: 'Loan not found' });
  }
  if (loan.returned_at !== null) {
    return res.status(409).json({ error: 'Loan already returned' });
  }
  db.prepare("UPDATE loans SET returned_at = date('now') WHERE id = ?").run(req.params.id);
  res.json(getLoanWithBook(req.params.id));
});

module.exports = router;
