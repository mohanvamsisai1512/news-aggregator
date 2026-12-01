require("dotenv").config();
const express = require("express");
const cors = require("cors");
const axios = require("axios");
const crypto = require("crypto");
const db = require("./db");

const app = express();
const PORT = process.env.PORT || 5000;
const NEWS_BASE = process.env.NEWS_API_BASE_URL || "https://newsapi.org/v2";
const FASTAPI_URL = process.env.FASTAPI_URL || "http://127.0.0.1:8001";

app.use(cors({ origin: process.env.FRONTEND_ORIGIN || "http://localhost:5500" }));
app.use(express.json({ limit: "1mb" }));

function normalizeArticle(item) {
  const url = item.url || "";
  const id = crypto.createHash("sha256").update(url || `${item.title}-${item.publishedAt}`).digest("hex");
  return {
    id,
    title: item.title || "Untitled article",
    description: item.description || "",
    content: item.content || item.description || "",
    imageUrl: item.urlToImage || "",
    source: item.source?.name || "Unknown source",
    author: item.author || "",
    publishedAt: item.publishedAt || null,
    url,
    category: item.category || "general"
  };
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.get("/api/news", async (req, res) => {
  try {
    if (!process.env.NEWS_API_KEY || process.env.NEWS_API_KEY === "PASTE_YOUR_NEWSAPI_KEY") {
      return res.status(503).json({ message: "Add your NEWS_API_KEY to backend/.env before requesting news." });
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 12));
    const category = String(req.query.category || "general").toLowerCase();
    const allowed = ["business", "entertainment", "general", "health", "science", "sports", "technology"];
    const q = String(req.query.q || "").trim();
    const params = { page, pageSize, language: "en", apiKey: process.env.NEWS_API_KEY };
    let endpoint;

    if (q) {
      endpoint = `${NEWS_BASE}/everything`;
      params.q = q;
      params.sortBy = "publishedAt";
    } else {
      endpoint = `${NEWS_BASE}/top-headlines`;
      params.category = allowed.includes(category) ? category : "general";
      params.country = "us";
    }

    const response = await axios.get(endpoint, { params, timeout: 15000 });
    const articles = (response.data.articles || [])
      .filter(a => a.title && a.title !== "[Removed]")
      .map(a => normalizeArticle({ ...a, category }));
    res.json({
      articles, page, pageSize,
      totalResults: response.data.totalResults || 0,
      hasMore: page * pageSize < (response.data.totalResults || 0)
    });
  } catch (error) {
    res.status(error.response?.status || 500).json({
      message: error.response?.data?.message || "Unable to fetch news right now."
    });
  }
});

app.get("/api/bookmarks", (req, res) => {
  try {
    const userId = String(req.query.userId || "demo-user");
    const rows = db.prepare("SELECT article_json FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC").all(userId);
    res.json(rows.map(row => JSON.parse(row.article_json)));
  } catch {
    res.status(500).json({ message: "Could not load bookmarks." });
  }
});

app.post("/api/bookmarks", (req, res) => {
  try {
    const userId = String(req.body.userId || "demo-user");
    const article = req.body.article;
    if (!article?.id || !article?.title) return res.status(400).json({ message: "A valid article is required." });
    db.prepare(`
      INSERT INTO bookmarks (user_id, article_id, article_json)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, article_id) DO UPDATE SET article_json = excluded.article_json
    `).run(userId, article.id, JSON.stringify(article));
    res.status(201).json({ message: "Article bookmarked." });
  } catch {
    res.status(500).json({ message: "Could not save bookmark." });
  }
});

app.delete("/api/bookmarks/:articleId", (req, res) => {
  try {
    const userId = String(req.query.userId || "demo-user");
    db.prepare("DELETE FROM bookmarks WHERE user_id = ? AND article_id = ?").run(userId, req.params.articleId);
    res.json({ message: "Bookmark removed." });
  } catch {
    res.status(500).json({ message: "Could not remove bookmark." });
  }
});

app.get("/api/history", (req, res) => {
  try {
    const userId = String(req.query.userId || "demo-user");
    const rows = db.prepare("SELECT article_json FROM history WHERE user_id = ? ORDER BY read_at DESC").all(userId);
    res.json(rows.map(row => JSON.parse(row.article_json)));
  } catch {
    res.status(500).json({ message: "Could not load reading history." });
  }
});

app.post("/api/history", (req, res) => {
  try {
    const userId = String(req.body.userId || "demo-user");
    const article = req.body.article;
    if (!article?.id || !article?.title) return res.status(400).json({ message: "A valid article is required." });
    db.prepare(`
      INSERT INTO history (user_id, article_id, article_json, read_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, article_id) DO UPDATE SET
        article_json = excluded.article_json,
        read_at = CURRENT_TIMESTAMP
    `).run(userId, article.id, JSON.stringify(article));
    res.status(201).json({ message: "Reading history updated." });
  } catch {
    res.status(500).json({ message: "Could not update reading history." });
  }
});

app.post("/api/summarize", async (req, res) => {
  try {
    const text = String(req.body.text || "").trim();
    if (text.length < 80) return res.status(400).json({ message: "Article text is too short to summarize." });
    const response = await axios.post(`${FASTAPI_URL}/summarize`, { text }, { timeout: 60000 });
    res.json(response.data);
  } catch (error) {
    res.status(502).json({ message: error.response?.data?.detail || "Summarization service is unavailable." });
  }
});

app.listen(PORT, () => {
  console.log(`Express API running at http://localhost:${PORT}`);
  console.log("SQLite database ready: backend/news-aggregator.db");
});
