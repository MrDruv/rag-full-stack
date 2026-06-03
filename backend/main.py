"""
FastAPI backend for RAG Chatbot.
Serves PDF upload and chat endpoints.
"""

import os
import tempfile
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
import google.generativeai as genai

from ingest import (
    ingest_pdf,
    load_vectorstore,
    retrieve_context,
    configure_gemini,
    CHROMA_DB_DIR,
)

load_dotenv()

app = FastAPI(title="RAG Chatbot API")

# Allow React frontend to call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory vectorstore
vectorstore = None


def format_context(docs: list) -> str:
    context_parts = []
    for i, doc in enumerate(docs, 1):
        context_parts.append(f"[Document {i}]\n{doc.page_content}")
    return "\n\n".join(context_parts)


def generate_answer(context: str, question: str) -> str:
    prompt = f"""You are a helpful assistant answering questions based on the provided context from a PDF document.

Context from the document:
{context}

Question: {question}

Instructions:
- Answer based only on the context provided above
- If the context doesn't contain enough information to answer, say so
- Be concise and helpful
- Cite relevant parts from the context when appropriate

Answer:"""

    model = genai.GenerativeModel("models/gemini-2.5-flash")
    response = model.generate_content(prompt)
    return response.text


# ── Request/Response models ──

class ChatRequest(BaseModel):
    question: str


class ChatResponse(BaseModel):
    answer: str
    chunks_used: int


class UploadResponse(BaseModel):
    message: str
    num_documents: int
    num_chunks: int


class StatusResponse(BaseModel):
    pdf_loaded: bool
    num_chunks: int | None = None


# ── Endpoints ──

@app.get("/", response_model=StatusResponse)
def status():
    """Check if a PDF is loaded."""
    global vectorstore
    if vectorstore is None:
        vs = load_vectorstore(CHROMA_DB_DIR)
        if vs:
            vectorstore = vs
            return StatusResponse(pdf_loaded=True, num_chunks=vectorstore._collection.count())
        return StatusResponse(pdf_loaded=False)
    return StatusResponse(pdf_loaded=True, num_chunks=vectorstore._collection.count())


@app.post("/upload", response_model=UploadResponse)
def upload_pdf(file: UploadFile = File(...)):
    """Upload and process a PDF file."""
    global vectorstore

    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")

    configure_gemini()

    # Save uploaded file to temp
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        tmp.write(file.file.read())
        tmp_path = tmp.name

    try:
        result = ingest_pdf(tmp_path)
        vectorstore = result["vectorstore"]
        return UploadResponse(
            message="PDF processed successfully",
            num_documents=result["num_documents"],
            num_chunks=result["num_chunks"],
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        os.unlink(tmp_path)


@app.post("/chat", response_model=ChatResponse)
def chat(request: ChatRequest):
    """Ask a question about the uploaded PDF."""
    global vectorstore

    if vectorstore is None:
        vs = load_vectorstore(CHROMA_DB_DIR)
        if vs:
            vectorstore = vs
        else:
            raise HTTPException(status_code=400, detail="No PDF uploaded yet. Please upload a PDF first.")

    relevant_docs = retrieve_context(request.question, vectorstore, k=4)

    if not relevant_docs:
        return ChatResponse(answer="No relevant information found in the document.", chunks_used=0)

    context = format_context(relevant_docs)
    answer = generate_answer(context, request.question)

    return ChatResponse(answer=answer, chunks_used=len(relevant_docs))
