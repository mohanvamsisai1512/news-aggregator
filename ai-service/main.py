import os
import re
from typing import List
import requests
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="News Summarization API", version="1.0.0")


class SummaryRequest(BaseModel):
    text: str = Field(min_length=80, max_length=30000)


class SummaryResponse(BaseModel):
    summary: List[str]
    provider: str


def extractive_summary(text: str) -> List[str]:
    # Lightweight fallback: select informative sentences using word frequency.
    cleaned = re.sub(r"\s+", " ", text).strip()
    sentences = re.split(r"(?<=[.!?])\s+", cleaned)
    sentences = [s.strip() for s in sentences if len(s.strip()) > 25]
    if not sentences:
        return [cleaned[:240], "The supplied article contains limited sentence structure.", "Read the original article for full context."]

    stop_words = {
        "the", "a", "an", "and", "or", "but", "if", "in", "on", "at", "to", "for",
        "of", "with", "by", "is", "are", "was", "were", "be", "been", "as", "it",
        "this", "that", "from", "after", "before", "into", "its", "their", "they",
        "he", "she", "we", "you", "i", "his", "her", "our", "will", "would"
    }
    words = re.findall(r"[a-zA-Z]{3,}", cleaned.lower())
    freq = {}
    for word in words:
        if word not in stop_words:
            freq[word] = freq.get(word, 0) + 1

    scored = []
    for index, sentence in enumerate(sentences):
        tokens = [w for w in re.findall(r"[a-zA-Z]{3,}", sentence.lower()) if w not in stop_words]
        score = sum(freq.get(w, 0) for w in tokens) / max(len(tokens), 1)
        scored.append((score, index, sentence))

    chosen = sorted(sorted(scored, reverse=True)[:3], key=lambda x: x[1])
    bullets = [item[2] for item in chosen]
    while len(bullets) < 3:
        bullets.append("See the original article for additional details and context.")
    return [b[:450] for b in bullets[:3]]


def huggingface_summary(text: str):
    token = os.getenv("HF_API_TOKEN")
    model = os.getenv("HF_SUMMARIZATION_MODEL", "facebook/bart-large-cnn")
    if not token:
        return None

    url = f"https://api-inference.huggingface.co/models/{model}"
    response = requests.post(
        url,
        headers={"Authorization": f"Bearer {token}"},
        json={"inputs": text[:12000], "parameters": {"max_length": 180, "min_length": 45, "do_sample": False}},
        timeout=45,
    )
    if response.status_code >= 400:
        raise RuntimeError(f"Hugging Face request failed: {response.status_code}")
    data = response.json()
    if isinstance(data, list) and data and data[0].get("summary_text"):
        summary_text = data[0]["summary_text"]
        parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", summary_text) if p.strip()]
        if len(parts) >= 3:
            return parts[:3]
        return parts + ["Read the original article for further context."] * (3 - len(parts))
    return None


@app.get("/health")
def health():
    return {"status": "ok", "service": "summarizer"}


@app.post("/summarize", response_model=SummaryResponse)
def summarize(payload: SummaryRequest):
    try:
        generated = huggingface_summary(payload.text)
        if generated:
            return SummaryResponse(summary=generated, provider="huggingface")
        return SummaryResponse(summary=extractive_summary(payload.text), provider="extractive-fallback")
    except Exception as exc:
        # Do not leak tokens or request headers to clients.
        raise HTTPException(status_code=502, detail="The AI summarization provider failed.") from exc
