import { DatabaseSync } from "node:sqlite";

// The local server and regression tests run the Worker against the same
// SQLite statements. batch() must roll back every statement on failure.
export function localDatabase(filename = ":memory:") {
  const connection = new DatabaseSync(filename);
  connection.exec("PRAGMA foreign_keys = ON");
  return {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) {
          values = args;
          return this;
        },
        all() {
          return { results: connection.prepare(sql).all(...values) };
        },
        first() {
          return connection.prepare(sql).get(...values) ?? null;
        },
        run() {
          const { lastInsertRowid, changes } = connection.prepare(sql).run(...values);
          return { meta: { last_row_id: lastInsertRowid, changes } };
        }
      };
    },
    batch(statements) {
      connection.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map(statement => statement.run());
        connection.exec("COMMIT");
        return results;
      } catch (error) {
        connection.exec("ROLLBACK");
        throw error;
      }
    },
    close() { connection.close(); }
  };
}
