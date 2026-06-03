import { useState, useRef, useEffect } from "react";
import { checkStatus, uploadPDF, sendChat } from "./api";

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [pdfLoaded, setPdfLoaded] = useState(false);
  const [pdfName, setPdfName] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const chatEndRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    checkStatus().then((data) => {
      if (data.pdf_loaded) {
        setPdfLoaded(true);
        setPdfName("Previously loaded PDF");
      }
    }).catch(() => {});
  }, []);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const result = await uploadPDF(file);
      setPdfLoaded(true);
      setPdfName(file.name);
      setMessages((prev) => [
        ...prev,
        {
          role: "system",
          content: `✅ PDF "${file.name}" processed — ${result.num_documents} pages, ${result.num_chunks} chunks ready.`,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "system", content: `❌ ${err.message}` },
      ]);
    } finally {
      setUploading(false);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;
    if (!pdfLoaded) {
      setMessages((prev) => [
        ...prev,
        { role: "system", content: "⚠️ Please upload a PDF first." },
      ]);
      return;
    }

    const question = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setLoading(true);

    try {
      const data = await sendChat(question);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.answer },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "system", content: `❌ ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const clearChat = () => setMessages([]);

  return (
    <div className="flex h-screen bg-[#0f172a] text-slate-200">
      {/* Sidebar */}
      <div
        className={`${
          sidebarOpen ? "w-72" : "w-0"
        } transition-all duration-300 overflow-hidden border-r border-slate-700 bg-[#1e293b] flex flex-col`}
      >
        <div className="p-5 flex flex-col h-full">
          <h2 className="text-lg font-bold text-white mb-1 flex items-center gap-2">
            📚 PDF RAG Chatbot
          </h2>
          <p className="text-xs text-slate-400 mb-6">
            Upload a PDF and ask questions
          </p>

          {/* Upload */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 disabled:cursor-not-allowed text-white font-semibold transition-colors text-sm"
          >
            {uploading ? "⏳ Processing..." : "📄 Upload PDF"}
          </button>

          {/* Status */}
          <div className="mt-4 p-3 rounded-lg bg-slate-800 text-xs">
            {pdfLoaded ? (
              <div>
                <p className="text-green-400 font-semibold mb-1">
                  ✅ PDF Ready
                </p>
                <p className="text-slate-400 truncate">{pdfName}</p>
              </div>
            ) : (
              <p className="text-slate-400">⬆️ Upload a PDF to begin</p>
            )}
          </div>

          {/* Info */}
          <div className="mt-auto p-3 rounded-lg bg-slate-800 text-xs text-slate-400 space-y-1">
            <p className="font-semibold text-slate-300 mb-2">ℹ️ How it works</p>
            <p>1. Upload a PDF</p>
            <p>2. Text gets split into chunks</p>
            <p>3. Chunks become embeddings</p>
            <p>4. Ask questions → get answers</p>
          </div>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-3 border-b border-slate-700 bg-[#1e293b]">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 rounded-lg hover:bg-slate-700 transition-colors text-slate-400"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          </button>
          <h1 className="text-base font-semibold">Chat with your PDF</h1>
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="ml-auto text-xs px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors"
            >
              🗑️ Clear Chat
            </button>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="flex items-center justify-center h-full">
              <div className="text-center text-slate-500 space-y-3">
                <div className="text-6xl">💬</div>
                <p className="text-lg font-semibold">
                  Upload a PDF and start chatting
                </p>
                <p className="text-sm">
                  Your AI-powered document assistant is ready
                </p>
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[75%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white rounded-br-sm"
                    : msg.role === "system"
                    ? "bg-amber-900/40 text-amber-300 rounded-bl-sm border border-amber-800/50"
                    : "bg-slate-700 text-slate-100 rounded-bl-sm"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-slate-700 px-4 py-3 rounded-2xl rounded-bl-sm text-sm text-slate-400">
                <span className="inline-flex gap-1">
                  <span className="animate-bounce">🤔</span>
                  Thinking...
                </span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Input */}
        <div className="p-4 border-t border-slate-700 bg-[#1e293b]">
          <div className="flex gap-3 max-w-4xl mx-auto">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                pdfLoaded
                  ? "Ask a question about your PDF..."
                  : "Upload a PDF first..."
              }
              disabled={loading || !pdfLoaded}
              className="flex-1 bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            />
            <button
              onClick={handleSend}
              disabled={loading || !input.trim() || !pdfLoaded}
              className="px-5 py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-600 disabled:cursor-not-allowed rounded-xl text-white font-semibold text-sm transition-colors"
            >
              Send
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
