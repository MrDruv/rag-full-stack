"""
PDF ingestion module for RAG pipeline.
Handles PDF loading, text splitting, embedding, and storage in Chroma.
Uses Google Gemini embeddings.
"""

import os
import google.generativeai as genai
from langchain_community.document_loaders import PyPDFLoader, PDFPlumberLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import Chroma
from langchain_core.documents import Document

# Configuration
CHROMA_DB_DIR = "./vectorstore/chroma_db"
CHUNK_SIZE = 1000
CHUNK_OVERLAP = 200
GEMINI_API_KEY = None


def configure_gemini(api_key: str = None):
    """Configure Gemini API with the API key."""
    global GEMINI_API_KEY
    if api_key:
        GEMINI_API_KEY = api_key
    elif not GEMINI_API_KEY:
        GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

    if GEMINI_API_KEY:
        genai.configure(api_key=GEMINI_API_KEY)


def load_pdf(pdf_path: str, use_plumber: bool = False) -> list[Document]:
    if use_plumber:
        loader = PDFPlumberLoader(pdf_path)
    else:
        loader = PyPDFLoader(pdf_path)
    return loader.load()


def split_text(documents: list[Document], chunk_size: int = CHUNK_SIZE,
               chunk_overlap: int = CHUNK_OVERLAP) -> list[Document]:
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        length_function=len,
        separators=["\n\n", "\n", " ", ""]
    )
    return text_splitter.split_documents(documents)


class GeminiEmbeddings:
    def __init__(self, model: str = "models/gemini-embedding-001"):
        self.model = model
        configure_gemini()

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        embeddings = []
        for text in texts:
            result = genai.embed_content(
                model=self.model,
                content=text,
                task_type="RETRIEVAL_DOCUMENT"
            )
            embeddings.append(result["embedding"])
        return embeddings

    def embed_query(self, text: str) -> list[float]:
        result = genai.embed_content(
            model=self.model,
            content=text,
            task_type="RETRIEVAL_QUERY"
        )
        return result["embedding"]

    def __call__(self, texts: list[str]) -> list[list[float]]:
        return self.embed_documents(texts)


def create_embeddings():
    return GeminiEmbeddings()


def store_in_chroma(documents: list[Document], embeddings,
                    persist_directory: str = CHROMA_DB_DIR) -> Chroma:
    if os.path.exists(persist_directory):
        import shutil
        shutil.rmtree(persist_directory)

    vectorstore = Chroma.from_documents(
        documents=documents,
        embedding=embeddings,
        persist_directory=persist_directory
    )
    return vectorstore


def ingest_pdf(pdf_path: str, use_plumber: bool = False) -> dict:
    configure_gemini()

    documents = load_pdf(pdf_path, use_plumber)
    chunks = split_text(documents)
    embeddings = create_embeddings()
    vectorstore = store_in_chroma(chunks, embeddings)

    return {
        "num_documents": len(documents),
        "num_chunks": len(chunks),
        "vectorstore": vectorstore
    }


def load_vectorstore(persist_directory: str = CHROMA_DB_DIR):
    if not os.path.exists(persist_directory):
        return None
    embeddings = create_embeddings()
    return Chroma(persist_directory=persist_directory, embedding_function=embeddings)


def retrieve_context(query: str, vectorstore: Chroma, k: int = 4) -> list:
    return vectorstore.similarity_search(query, k=k)
