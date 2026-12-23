import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  Brain,
  ChevronDown,
  ChevronRight,
  Cpu,
  AlertCircle,
  Loader2,
  Trash2,
} from 'lucide-react';
import { api, getToken } from '../lib/api';
import { Badge } from '../components/Badge';
import { useToast } from '../components/ToastProvider';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const QUICK_PROMPTS = [
  'Which batches are expired or expiring within 15 days, and what clearance discounts should I apply?',
  'Prioritize urgent Purchase Orders using ROP, Safety Stock, and EOQ with estimated budget.',
  'Analyze stockout risks and suggest a 7-day action plan for our warehouse team.',
  'Compare our suppliers by lead time and reliability for critical perishable SKUs.',
];

export function AdvisorPage() {
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [enableThinking, setEnableThinking] = useState(true);
  const [includeContext, setIncludeContext] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [expandedReasoning, setExpandedReasoning] = useState({});
  const scrollRef = useRef(null);
  const toast = useToast();

  useEffect(() => {
    api
      .get('/advisor/status')
      .then(setStatus)
      .catch(() => setStatus({ configured: false, model: 'nvidia/nemotron-3-ultra-550b-a55b' }));
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const sendMessage = async (textOverride) => {
    const content = (textOverride ?? input).trim();
    if (!content || streaming) return;

    const userMsg = { id: `u-${Date.now()}`, role: 'user', content };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg = { id: assistantId, role: 'assistant', content: '', reasoning: '', error: null };

    const historyPayload = [...messages, userMsg].map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setStreaming(true);

    try {
      const token = getToken();
      const res = await fetch(`${API_BASE}/advisor/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          messages: historyPayload,
          enableThinking,
          includeInventoryContext: includeContext,
          temperature: 1,
          topP: 0.95,
          maxTokens: 16384,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          let evt;
          try {
            evt = JSON.parse(payloadStr);
          } catch {
            continue;
          }

          if (evt.type === 'reasoning') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, reasoning: (m.reasoning || '') + evt.text } : m
              )
            );
          } else if (evt.type === 'content') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: (m.content || '') + evt.text } : m
              )
            );
          } else if (evt.type === 'error') {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, error: evt.error } : m))
            );
            toast.error(evt.error);
          }
        }
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, error: err.message } : m))
      );
      toast.error(err.message);
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="space-y-4 flex flex-col h-[calc(100vh-8.5rem)] min-h-[560px]">
      {/* Header Bar */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-navy-900 to-sky-700 text-white flex items-center justify-center shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              NVIDIA Nemotron AI Advisor
              <Badge tone={status?.configured ? 'emerald' : 'amber'}>
                <Cpu className="h-3 w-3" />
                {status?.configured ? 'API Connected' : 'Key Required'}
              </Badge>
            </h2>
            <p className="text-[11px] font-mono text-slate-500">
              {status?.model || 'nvidia/nemotron-3-ultra-550b-a55b'} · integrate.api.nvidia.com/v1
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={enableThinking}
              onChange={(e) => setEnableThinking(e.target.checked)}
            />
            <Brain className="h-3.5 w-3.5 text-navy-700" /> Thinking Mode
          </label>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
            />
            Live Inventory Context
          </label>
          {messages.length > 0 && (
            <button
              onClick={() => setMessages([])}
              className="btn-secondary py-1.5 px-3 text-xs"
              disabled={streaming}
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Config Notice */}
      {status && !status.configured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">NVIDIA_API_KEY is not set yet.</p>
            <p className="mt-0.5 text-amber-800">
              Add <code className="bg-amber-100 px-1 rounded">NVIDIA_API_KEY=nvapi-...</code> to{' '}
              <code className="bg-amber-100 px-1 rounded">ai-service/.env</code> or{' '}
              <code className="bg-amber-100 px-1 rounded">backend/.env</code> (or Vercel Environment Variables in production), then restart.
            </p>
          </div>
        </div>
      )}

      {/* Chat Area */}
      <div ref={scrollRef} className="card flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-2xl mx-auto space-y-5 py-8">
            <div className="h-14 w-14 rounded-2xl bg-navy-50 text-navy-800 flex items-center justify-center border border-navy-100">
              <Brain className="h-7 w-7" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Ask Your Inventory Control Advisor</h3>
              <p className="text-sm text-slate-500 mt-1">
                Powered by NVIDIA Nemotron with live reasoning traces and real-time access to your SKUs, batch expiry risks, ROP/SS/EOQ calculations, open POs, and supplier lead times.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => sendMessage(prompt)}
                  className="text-left rounded-xl border border-slate-200 bg-slate-50 hover:bg-navy-50 hover:border-navy-200 p-3 text-xs font-medium text-slate-700 transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                  m.role === 'user'
                    ? 'bg-navy-900 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-900 w-full max-w-3xl'
                }`}
              >
                {m.role === 'assistant' && m.reasoning && (
                  <div className="mb-3 rounded-xl border border-sky-200 bg-sky-50/60 overflow-hidden">
                    <button
                      onClick={() =>
                        setExpandedReasoning((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                      }
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100/60 transition"
                    >
                      {expandedReasoning[m.id] ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <Brain className="h-3.5 w-3.5 text-sky-700" />
                      Reasoning Trace ({m.reasoning.length} chars)
                    </button>
                    {expandedReasoning[m.id] && (
                      <pre className="px-3 pb-3 text-[11px] font-mono text-sky-950/80 whitespace-pre-wrap max-h-60 overflow-y-auto">
                        {m.reasoning}
                      </pre>
                    )}
                  </div>
                )}

                {m.error ? (
                  <p className="text-xs font-semibold text-red-700">{m.error}</p>
                ) : m.content ? (
                  <div className="whitespace-pre-wrap leading-relaxed text-[13px]">{m.content}</div>
                ) : streaming && m.role === 'assistant' ? (
                  <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {m.reasoning ? 'Thinking & drafting response...' : 'Connecting to Nemotron...'}
                  </span>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="card p-3 flex items-center gap-2.5"
      >
        <input
          className="input border-0 bg-slate-50 focus:bg-white py-2.5"
          placeholder="Ask about expiry clearance, ROP/EOQ orders, supplier performance, or stockout risks..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={streaming}
        />
        <button type="submit" disabled={streaming || !input.trim()} className="btn-primary py-2.5 px-5 shrink-0">
          {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send
        </button>
      </form>
    </div>
  );
}
