# News Aggregator

A starter full-stack News Aggregator:
- Frontend: HTML, CSS, vanilla JavaScript
- Backend: Node.js, Express, SQLite (local database file)
- AI service: Python, FastAPI

## No MongoDB account or cloud database required

SQLite is included. It automatically creates `backend/news-aggregator.db` the first time the backend starts. Your bookmarks and reading history are stored on your computer.

## Requirements
- Node.js 18+
- Python 3.10+
- NewsAPI key: https://newsapi.org/

## 1. Configure and start the Node backend

```bash
cd backend
cp .env.example .env
```

Put your NewsAPI key in `backend/.env`, then run:

```bash
npm install
npm run dev
```

## 2. Start FastAPI in a second terminal

```bash
cd ai-service
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8001
```

The summarizer works with an extractive fallback. Optionally configure `HF_API_TOKEN` to use a Hugging Face hosted summarization model.

## 3. Start the frontend in a third terminal

```bash
cd frontend
python3 -m http.server 5500
```

Open http://localhost:5500.

## API routes

Express:
- `GET /api/health`
- `GET /api/news?category=technology&page=1&pageSize=12`
- `GET /api/news?q=artificial%20intelligence&page=1`
- `GET /api/bookmarks`
- `POST /api/bookmarks`
- `DELETE /api/bookmarks/:articleId`
- `GET /api/history`
- `POST /api/history`
- `POST /api/summarize`

FastAPI:
- `GET /health`
- `POST /summarize` with `{ "text": "..." }`

## Notes
- The SQLite database file is created automatically; do not delete it if you want to keep saved bookmarks and history.
- This demo uses a fixed `demo-user` ID. Add authentication before supporting multiple real users.
- NewsAPI may return only excerpts, not full article text. The reader links to the original publisher.
- Check NewsAPI's current plan restrictions and terms before public deployment.
- Never put API keys in frontend JavaScript.
