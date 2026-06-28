const { GraphQLError } = require('graphql');
const db = require('../../db/database');

// Prepared statements — reused across resolver calls.
const q = {
  allAuthors: db.prepare('SELECT * FROM authors ORDER BY id'),
  allAuthorsPaged: db.prepare('SELECT * FROM authors ORDER BY id LIMIT ? OFFSET ?'),
  authorById: db.prepare('SELECT * FROM authors WHERE id = ?'),
  insertAuthor: db.prepare('INSERT INTO authors (name, bio) VALUES (?, ?)'),
  updateAuthor: db.prepare('UPDATE authors SET name = ?, bio = ? WHERE id = ?'),
  deleteAuthor: db.prepare('DELETE FROM authors WHERE id = ?'),

  allBooks: db.prepare('SELECT * FROM books ORDER BY id'),
  allBooksPaged: db.prepare('SELECT * FROM books ORDER BY id LIMIT ? OFFSET ?'),
  booksByAuthor: db.prepare('SELECT * FROM books WHERE author_id = ? ORDER BY id'),
  booksByAuthorPaged: db.prepare(
    'SELECT * FROM books WHERE author_id = ? ORDER BY id LIMIT ? OFFSET ?'
  ),
  bookById: db.prepare('SELECT * FROM books WHERE id = ?'),
  insertBook: db.prepare('INSERT INTO books (title, year, author_id) VALUES (?, ?, ?)'),
  updateBook: db.prepare('UPDATE books SET title = ?, year = ?, author_id = ? WHERE id = ?'),
  deleteLoansForBook: db.prepare('DELETE FROM loans WHERE book_id = ?'),
  deleteBook: db.prepare('DELETE FROM books WHERE id = ?'),

  allLoans: db.prepare('SELECT * FROM loans ORDER BY id'),
  loansReturned: db.prepare('SELECT * FROM loans WHERE returned_at IS NOT NULL ORDER BY id'),
  loansActive: db.prepare('SELECT * FROM loans WHERE returned_at IS NULL ORDER BY id'),
  loanById: db.prepare('SELECT * FROM loans WHERE id = ?'),
  activeLoanForBook: db.prepare(
    'SELECT * FROM loans WHERE book_id = ? AND returned_at IS NULL'
  ),
  activeLoansForBook: db.prepare(
    'SELECT * FROM loans WHERE book_id = ? AND returned_at IS NULL ORDER BY id'
  ),
  insertLoan: db.prepare('INSERT INTO loans (book_id, borrower_name) VALUES (?, ?)'),
  returnLoan: db.prepare("UPDATE loans SET returned_at = date('now') WHERE id = ?"),
};

// Build a LIMIT/OFFSET pair from optional pagination args.
// Uses -1 as the SQLite "no limit" sentinel so offset can apply without a limit.
function page(limit, offset) {
  return {
    limit: limit == null ? -1 : limit,
    offset: offset == null ? 0 : offset,
  };
}

const resolvers = {
  Query: {
    authors: (_parent, { limit, offset }) => {
      if (limit == null && offset == null) return q.allAuthors.all();
      const p = page(limit, offset);
      return q.allAuthorsPaged.all(p.limit, p.offset);
    },
    author: (_parent, { id }) => q.authorById.get(id) ?? null,
    books: (_parent, { authorId, limit, offset }) => {
      const paged = limit != null || offset != null;
      const p = page(limit, offset);
      if (authorId != null) {
        return paged
          ? q.booksByAuthorPaged.all(authorId, p.limit, p.offset)
          : q.booksByAuthor.all(authorId);
      }
      return paged ? q.allBooksPaged.all(p.limit, p.offset) : q.allBooks.all();
    },
    book: (_parent, { id }) => q.bookById.get(id) ?? null,
    loans: (_parent, { returned }) => {
      if (returned === true) return q.loansReturned.all();
      if (returned === false) return q.loansActive.all();
      return q.allLoans.all();
    },
    loan: (_parent, { id }) => q.loanById.get(id) ?? null,
  },

  Mutation: {
    createAuthor: (_parent, { name, bio }) => {
      const info = q.insertAuthor.run(name, bio ?? null);
      return q.authorById.get(info.lastInsertRowid);
    },
    updateAuthor: (_parent, { id, name, bio }) => {
      const author = q.authorById.get(id);
      if (!author) return null;
      q.updateAuthor.run(
        name !== undefined ? name : author.name,
        bio !== undefined ? bio : author.bio,
        id
      );
      return q.authorById.get(id);
    },
    deleteAuthor: (_parent, { id }) => q.deleteAuthor.run(id).changes > 0,

    createBook: (_parent, { title, year, authorId }) => {
      const author = q.authorById.get(authorId);
      if (!author) {
        throw new GraphQLError(`Author ${authorId} not found`, {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      const info = q.insertBook.run(title, year ?? null, authorId);
      return q.bookById.get(info.lastInsertRowid);
    },
    updateBook: (_parent, { id, title, year, authorId }) => {
      const book = q.bookById.get(id);
      if (!book) return null;
      if (authorId !== undefined) {
        const author = q.authorById.get(authorId);
        if (!author) {
          throw new GraphQLError(`Author ${authorId} not found`, {
            extensions: { code: 'NOT_FOUND' },
          });
        }
      }
      q.updateBook.run(
        title !== undefined ? title : book.title,
        year !== undefined ? year : book.year,
        authorId !== undefined ? authorId : book.author_id,
        id
      );
      return q.bookById.get(id);
    },
    deleteBook: (_parent, { id }) => {
      // loans → books has no ON DELETE CASCADE, so clear the book's loans first.
      const remove = db.transaction((bookId) => {
        q.deleteLoansForBook.run(bookId);
        return q.deleteBook.run(bookId).changes > 0;
      });
      return remove(id);
    },

    checkoutBook: (_parent, { bookId, borrowerName }) => {
      const book = q.bookById.get(bookId);
      if (!book) {
        throw new GraphQLError(`Book ${bookId} not found`, {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (q.activeLoanForBook.get(bookId)) {
        throw new GraphQLError(`Book ${bookId} is already on active loan`, {
          extensions: { code: 'CONFLICT' },
        });
      }
      const info = q.insertLoan.run(bookId, borrowerName);
      return q.loanById.get(info.lastInsertRowid);
    },
    returnBook: (_parent, { loanId }) => {
      const loan = q.loanById.get(loanId);
      if (!loan) {
        throw new GraphQLError(`Loan ${loanId} not found`, {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (loan.returned_at !== null) {
        throw new GraphQLError(`Loan ${loanId} already returned`, {
          extensions: { code: 'CONFLICT' },
        });
      }
      q.returnLoan.run(loanId);
      return q.loanById.get(loanId);
    },
  },

  // Field resolvers — nested data fetched lazily, only when requested.
  Author: {
    books: (author, { limit, offset }) => {
      if (limit == null && offset == null) return q.booksByAuthor.all(author.id);
      const p = page(limit, offset);
      return q.booksByAuthorPaged.all(author.id, p.limit, p.offset);
    },
  },

  Book: {
    author: (book) => q.authorById.get(book.author_id),
    activeLoans: (book) => q.activeLoansForBook.all(book.id),
  },

  Loan: {
    book: (loan) => q.bookById.get(loan.book_id),
    borrowerName: (loan) => loan.borrower_name,
    loanedAt: (loan) => loan.loaned_at,
    returnedAt: (loan) => loan.returned_at,
  },
};

module.exports = { resolvers };
