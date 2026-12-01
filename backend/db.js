const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(path.join(__dirname, "news-aggregator.db"));
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS bookmarks (
    user_id TEXT NOT NULL,
    article_id TEXT NOT NULL,
    article_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, article_id)
  );

  CREATE TABLE IF NOT EXISTS history (
    user_id TEXT NOT NULL,
    article_id TEXT NOT NULL,
    article_json TEXT NOT NULL,
    read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, article_id)
  );
`);

module.exports = db;
