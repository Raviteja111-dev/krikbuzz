import { PGlite } from '@electric-sql/pglite';

const TRANSACTION_COMMAND = /^(BEGIN|COMMIT|ROLLBACK)$/i;

export async function createTestDatabase() {
  const db = new PGlite();

  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key);
  `);

  const run = (text, params) => {
    if (typeof text === 'string' && TRANSACTION_COMMAND.test(text.trim())) {
      return db.exec(text);
    }
    return db.query(text, params);
  };

  let tail = Promise.resolve();

  const acquireSlot = () => {
    let releaseSlot;
    const previous = tail;
    tail = new Promise((resolve) => {
      releaseSlot = resolve;
    });
    return previous.then(() => {
      let released = false;
      return {
        client: {
          query: (text, params) => run(text, params),
          exec: (sql) => db.exec(sql),
          release: () => {
            if (released) return;
            released = true;
            releaseSlot();
          },
        },
      };
    });
  };

  const pool = {
    query: (text, params) => run(text, params),
    connect: async () => (await acquireSlot()).client,
    end: async () => {
      await db.close();
    },
  };

  return {
    db,
    pool,
    close: async () => {
      await db.close();
    },
  };
}
