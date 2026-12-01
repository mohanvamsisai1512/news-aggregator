const API_BASE = "http://localhost:5001";
const USER_ID = "demo-user"; // Replace with the authenticated user's ID after adding login.

const state = {
  category: "general",
  page: 1,
  pageSize: 12,
  query: "",
  articles: [],
  loading: false,
  hasMore: true,
  view: "feed",
  bookmarks: [],
  history: [],
  summaryCache: new Map()
};

const $ = (selector) => document.querySelector(selector);
const newsGrid = $("#newsGrid");
const loadingEl = $("#loading");
const statusEl = $("#statusMessage");
const modal = $("#readerModal");
const readerContent = $("#readerContent");

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}
function formatDate(value) {
  if (!value) return "Recently";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Recently" : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2300);
}

async function api(path, options = {}) {
    const headers = {
        ...(options.headers || {})
    };

    // Only add JSON content type when sending a request body
    if (options.body) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

function setLoading(value) {
  state.loading = value;
  loadingEl.classList.toggle("hidden", !value);
}
function articleCard(article) {
  const saved = state.bookmarks.some(item => item.id === article.id);
  const summary = state.summaryCache.get(article.id);
  const image = article.imageUrl
    ? `<img class="card-image" src="${escapeHtml(article.imageUrl)}" alt="" loading="lazy" onerror="this.outerHTML='<div class=&quot;image-placeholder&quot;>B.</div>'">`
    : `<div class="image-placeholder">B.</div>`;
  const summaryHtml = summary ? `
    <div class="summary-box"><strong>AI QUICK SUMMARY</strong><ul>${summary.map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>` : "";
  return `
    <article class="news-card" data-id="${escapeHtml(article.id)}">
      ${image}
      <div class="card-body">
        <div class="card-meta"><span class="source-tag">${escapeHtml(article.source)}</span><span>${formatDate(article.publishedAt)}</span></div>
        <h3>${escapeHtml(article.title)}</h3>
        <p class="card-description">${escapeHtml(article.description || "Open this story to read more from the publisher.")}</p>
        ${summaryHtml}
        <div class="card-actions">
          <button class="read-button" data-action="read" data-id="${escapeHtml(article.id)}">Read story ↗</button>
          <div class="card-tools">
            <button class="tool-button" data-action="summarize" data-id="${escapeHtml(article.id)}">${summary ? "Summarized" : "✧ Summarize"}</button>
            <button class="tool-button ${saved ? "saved" : ""}" data-action="bookmark" data-id="${escapeHtml(article.id)}" aria-label="Bookmark">${saved ? "♥" : "♡"}</button>
          </div>
        </div>
      </div>
    </article>`;
}
function renderArticles(items = state.articles) {
  newsGrid.innerHTML = items.map(articleCard).join("");
  $("#feedCount").textContent = `${items.length} ${items.length === 1 ? "story" : "stories"}`;
  $("#loadMore").classList.toggle("hidden", state.view !== "feed" || !state.hasMore || state.loading);
}
async function loadNews(reset = false) {
  if (state.loading || (!state.hasMore && !reset)) return;
  if (reset) {
    state.page = 1;
    state.articles = [];
    state.hasMore = true;
    newsGrid.innerHTML = "";
  }
  setLoading(true);
  statusEl.textContent = "";
  try {
    const params = new URLSearchParams({ page: state.page, pageSize: state.pageSize, category: state.category });
    if (state.query) params.set("q", state.query);
    const data = await api(`/api/news?${params}`);
    state.articles = reset ? data.articles : [...state.articles, ...data.articles];
    state.hasMore = Boolean(data.hasMore && data.articles.length);
    state.page += 1;
    state.view = "feed";
    renderArticles();
    if (!state.articles.length) statusEl.textContent = "No stories found. Try another category or search.";
  } catch (error) {
    statusEl.textContent = error.message;
  } finally {
    setLoading(false);
  }
}
async function loadBookmarks() {
  try {
    state.bookmarks = await api(`/api/bookmarks?userId=${encodeURIComponent(USER_ID)}`);
    state.view = "bookmarks";
    $("#feedEyebrow").textContent = "YOUR READING LIST";
    $("#feedTitle").textContent = "Saved stories";
    state.hasMore = false;
    renderArticles(state.bookmarks);
    if (!state.bookmarks.length) statusEl.textContent = "Your saved stories will appear here.";
  } catch (error) { statusEl.textContent = error.message; }
}
async function toggleBookmark(articleId) {
  const article = state.articles.find(x => x.id === articleId) || state.bookmarks.find(x => x.id === articleId);
  if (!article) return;
  const saved = state.bookmarks.some(x => x.id === articleId);
  try {
    if (saved) {
      await api(`/api/bookmarks/${encodeURIComponent(articleId)}?userId=${encodeURIComponent(USER_ID)}`, { method: "DELETE" });
      state.bookmarks = state.bookmarks.filter(x => x.id !== articleId);
      showToast("Removed from your reading list");
    } else {
      await api("/api/bookmarks", { method: "POST", body: JSON.stringify({ userId: USER_ID, article }) });
      state.bookmarks.push(article);
      showToast("Saved to your reading list");
    }
    renderArticles(state.view === "bookmarks" ? state.bookmarks : state.articles);
  } catch (error) { showToast(error.message); }
}
async function recordHistory(article) {
  try {
    await api("/api/history", { method: "POST", body: JSON.stringify({ userId: USER_ID, article }) });
  } catch (error) { console.warn("History could not be saved:", error.message); }
}
function openReader(article) {
  if (!article) return;
  recordHistory(article);
  const image = article.imageUrl ? `<img class="reader-image" src="${escapeHtml(article.imageUrl)}" alt="">` : "";
  const body = article.content || article.description || "The publisher has not provided an article preview. Use the original source link below to continue reading.";
  readerContent.innerHTML = `
    <p class="eyebrow">${escapeHtml(article.source)} · ${formatDate(article.publishedAt)}</p>
    <h2 id="readerTitle">${escapeHtml(article.title)}</h2>
    ${image}
    <p class="reader-copy">${escapeHtml(body.replace(/\s*\[\+\d+ chars\]\s*$/, ""))}</p>
    <div class="reader-actions">
      <button id="readerBookmark">♡ Save story</button>
      ${article.url ? `<a href="${escapeHtml(article.url)}" target="_blank" rel="noopener noreferrer">Continue at publisher ↗</a>` : ""}
    </div>`;
  $("#readerBookmark").addEventListener("click", () => toggleBookmark(article.id));
  modal.classList.remove("hidden");
}
async function summarizeArticle(articleId, button) {
  const article = state.articles.find(x => x.id === articleId) || state.bookmarks.find(x => x.id === articleId);
  if (!article) return;
  if (state.summaryCache.has(articleId)) {
    state.summaryCache.delete(articleId);
    renderArticles(state.view === "bookmarks" ? state.bookmarks : state.articles);
    return;
  }
  const text = [article.title, article.description, article.content].filter(Boolean).join("\n\n");
  if (text.length < 80) return showToast("Not enough article text to summarize.");
  const original = button.textContent;
  button.disabled = true;
  button.textContent = "Working…";
  try {
    const result = await api("/api/summarize", { method: "POST", body: JSON.stringify({ text }) });
    state.summaryCache.set(articleId, result.summary || []);
    renderArticles(state.view === "bookmarks" ? state.bookmarks : state.articles);
    showToast("Three-point summary generated");
  } catch (error) {
    showToast(error.message);
    button.disabled = false;
    button.textContent = original;
  }
}

newsGrid.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const id = button.dataset.id;
  const article = state.articles.find(x => x.id === id) || state.bookmarks.find(x => x.id === id);
  if (button.dataset.action === "read") openReader(article);
  if (button.dataset.action === "bookmark") toggleBookmark(id);
  if (button.dataset.action === "summarize") summarizeArticle(id, button);
});

$("#categoryBar").addEventListener("click", event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  document.querySelectorAll(".category").forEach(x => x.classList.toggle("active", x === button));
  state.category = button.dataset.category;
  state.query = "";
  $("#searchInput").value = "";
  $("#feedEyebrow").textContent = "THE LATEST";
  $("#feedTitle").textContent = button.textContent === "For you" ? "Today's stories" : `${button.textContent} stories`;
  loadNews(true);
});
$("#searchInput").addEventListener("keydown", event => {
  if (event.key !== "Enter") return;
  state.query = event.target.value.trim();
  $("#feedEyebrow").textContent = "SEARCH RESULTS";
  $("#feedTitle").textContent = state.query ? `Results for “${state.query}”` : "Today's stories";
  loadNews(true);
});
$("#bookmarksNav").addEventListener("click", loadBookmarks);
$("#loadMore").addEventListener("click", () => loadNews(false));
$("#closeModal").addEventListener("click", () => modal.classList.add("hidden"));
modal.addEventListener("click", event => {
  if (event.target.dataset.close === "true") modal.classList.add("hidden");
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") modal.classList.add("hidden");
});

const observer = new IntersectionObserver(entries => {
  if (entries[0].isIntersecting && state.view === "feed" && state.hasMore && !state.loading) loadNews(false);
}, { rootMargin: "500px" });
observer.observe($("#sentinel"));

$("#todayLabel").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date()).toUpperCase();
loadNews(true);
