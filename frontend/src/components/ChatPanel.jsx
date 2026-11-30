import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";

const label = (s) => (s || "").replaceAll("_", " ");
const MAX_CHARS = 1500;
const STORE_KEY = "cfa-cases-v1";
const STEP_NAMES = ["Reading the review…", "Finding the problem type and mood…", "Searching the agency’s official replies…", "Drafting a grounded reply…", "Checking the draft for invented facts…"];
const STEP_LABEL = { analyze: "Analyse", retrieve: "Retrieve guidance", draft: "Draft", redraft: "Redraft", check: "Check", finalize: "Done" };
const EXAMPLES = [
  { app: "mParivahan", text: "बहुत ही ख़राब App है ज़रूरत के समय काम नहीं करता है", tag: "Hindi review" },
  { app: "UMANG", text: "OTP is not coming on my mobile, cannot login for 3 days", tag: "Login problem" },
  { app: "BHIM", text: "money debited but transaction failed, refund not received yet", tag: "Payment problem" },
  { app: "DigiLocker", text: "app kaam nahi kar raha, documents fetch nahi ho rahe", tag: "Hinglish" },
  { app: "UMANG", text: "very nice app, very helpful for all services", tag: "Praise (no reply)" },
];

function loadCases() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); } catch { return []; }
}
function saveCases(cases) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(cases)); } catch { /* storage unavailable */ }
}
const fmtTime = (iso) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
function exportCsv(cases) {
  const head = ["case_id", "created", "app", "review", "sentiment", "severity", "aspects", "route_to", "status", "final_reply", "checker_passed", "officer_note"];
  const rows = cases.filter((c) => c.result).map((c) => [
    c.caseId, c.created, c.app, c.text, c.result.analysis.overall_sentiment, c.result.analysis.severity,
    c.result.analysis.aspects.map((a) => a.aspect).join("; "), c.result.response?.route_to ?? "",
    c.status, c.finalReply ?? c.result.response?.reply ?? "", c.result.check ? c.result.check.passed : "", c.note ?? "",
  ]);
  const csv = [head, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `citizen_feedback_cases_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Typing({ step }) {
  return (
    <div className="msg agent">
      <div className="avatar agent-av" aria-hidden="true">AI</div>
      <div className="bubble agent-bubble typing-bubble" role="status">
        <span className="dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="typing-text">{STEP_NAMES[step]}</span>
      </div>
    </div>
  );
}

function StatusChip({ status }) {
  const map = { pending: ["Pending review", "warn"], approved: ["Approved", "positive"], rejected: ["Rejected", "negative"], "no-reply": ["No reply needed", "neutral"] };
  const [text, cls] = map[status] || map.pending;
  return <span className={`badge ${cls}`}>{text}</span>;
}

function AgentAnswer({ c, onUpdate }) {
  const { analysis, response, check, sources, needs_human_review, trace, latency_ms, models } = c.result;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.finalReply ?? response?.reply ?? "");
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState(c.note ?? "");
  const [copied, setCopied] = useState(false);
  const locked = c.status === "approved" || c.status === "rejected";

  const copy = async () => {
    try { await navigator.clipboard.writeText(c.finalReply ?? response.reply); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };

  return (
    <div className="msg agent">
      <div className="avatar agent-av" aria-hidden="true">AI</div>
      <div className="bubble agent-bubble">
        <div className="tags">
          <span className={`badge ${analysis.overall_sentiment}`}>{analysis.overall_sentiment}</span>
          <span className="tag">Severity {analysis.severity}/5
            <span className="severity mini">{[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= analysis.severity ? "pip on" : "pip"} />)}</span>
          </span>
          <span className="tag">Language: {label(analysis.language)}</span>
          {analysis.aspects.map((a, i) => <span key={i} className={`chip ${a.sentiment}`}>{label(a.aspect)}</span>)}
        </div>

        {response ? (
          <>
            <p className="lead">Draft reply for the support officer. Route to <b>{response.route_to}</b>.</p>
            <div className={`draft ${c.status}`}>
              <div className="draft-head">
                <span>Drafted reply {c.finalReply && c.finalReply !== response.reply ? "· edited by officer" : ""}</span>
                <span className="draft-badges">
                  {needs_human_review ? <span className="badge negative">checker: needs review</span> : <span className="badge positive">checker: passed</span>}
                  <StatusChip status={c.status} />
                </span>
              </div>
              {editing ? (
                <div className="edit-box">
                  <textarea rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Edit drafted reply" />
                  <div className="msg-actions">
                    <button className="secondary" onClick={() => { setDraft(c.finalReply ?? response.reply); setEditing(false); }}>Cancel</button>
                    <button onClick={() => { onUpdate({ finalReply: draft }); setEditing(false); }}>Save edit</button>
                  </div>
                </div>
              ) : (
                <p className="draft-text">{c.finalReply ?? response.reply}</p>
              )}
            </div>

            {rejecting && !locked && (
              <div className="edit-box">
                <input className="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for rejecting (e.g. wrong helpline, needs escalation)" aria-label="Reason for rejecting" />
                <div className="msg-actions">
                  <button className="secondary" onClick={() => setRejecting(false)}>Cancel</button>
                  <button className="danger" onClick={() => { onUpdate({ status: "rejected", note, decided: new Date().toISOString() }); setRejecting(false); }}>Confirm reject</button>
                </div>
              </div>
            )}

            {!editing && !rejecting && (
              <div className="msg-actions">
                <button className="secondary" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
                {!locked && <button className="secondary" onClick={() => setEditing(true)}>Edit</button>}
                {!locked && <button className="secondary danger-outline" onClick={() => setRejecting(true)}>Reject</button>}
                {!locked && <button className="approve" onClick={() => onUpdate({ status: "approved", decided: new Date().toISOString() })}>Approve</button>}
                {locked && <span className="small muted decided">{c.status === "approved" ? "Approved" : "Rejected"} {c.decided ? `· ${fmtTime(c.decided)}` : ""}{c.note ? ` · “${c.note}”` : ""}</span>}
              </div>
            )}
          </>
        ) : (
          <p className="lead">No reply needed: this review is praise or not something an agency can act on, so the agent skipped drafting.</p>
        )}

        <details className="how">
          <summary>How I got this</summary>
          <ol className="mini-trace">{(trace || []).map((t, i) => <li key={i}>{STEP_LABEL[t] || t}</li>)}</ol>
          {check && <p className="small"><b>Checker:</b> {check.reason}</p>}
          {response && (sources.length === 0
            ? <p className="small muted">No official guidance matched, so the reply gives no contact details.</p>
            : <ol className="sources">
                {sources.map((s) => (
                  <li key={s.n} className={response.cited_sources.includes(s.n) ? "cited" : ""}>
                    <div className="source-meta">[{s.n}] official reply · similarity {s.score.toFixed(2)}
                      {response.cited_sources.includes(s.n) && <span className="badge positive">used</span>}</div>
                    <p>{s.text}</p>
                  </li>
                ))}
              </ol>)}
          <p className="small muted">{(latency_ms / 1000).toFixed(1)} s · analyser {models.analyzer} · responder {models.responder} · checker {models.checker}</p>
        </details>
      </div>
    </div>
  );
}

export default function ChatPanel() {
  const [apps, setApps] = useState([]);
  const [appName, setAppName] = useState("");
  const [text, setText] = useState("");
  const [review, setReview] = useState(null);
  const [cases, setCases] = useState(loadCases);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    api.apps().then((a) => { setApps(a); setAppName((x) => x || a[0]?.name || ""); })
      .catch((e) => setError(`Cannot reach the API: ${e.message}`));
  }, []);
  useEffect(() => {
    const ping = () => fetch("/api/health").then((r) => setOnline(r.ok)).catch(() => setOnline(false));
    ping();
    const id = setInterval(ping, 20000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { saveCases(cases); }, [cases]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [cases.length, loading]);
  useEffect(() => {
    if (!loading) return undefined;
    setStep(0);
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEP_NAMES.length - 1)), 4000);
    return () => clearInterval(id);
  }, [loading]);

  const counts = useMemo(() => ({
    total: cases.length,
    pending: cases.filter((c) => c.status === "pending").length,
    approved: cases.filter((c) => c.status === "approved").length,
    rejected: cases.filter((c) => c.status === "rejected").length,
  }), [cases]);

  const updateCase = (id, patch) => setCases((xs) => xs.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  async function runCase(c) {
    setLoading(true);
    try {
      const result = await api.analyze({ text: c.text, app_name: c.app, review_id: c.review?.review_id ?? null });
      updateCase(c.id, { result, error: "", status: result.response ? "pending" : "no-reply" });
    } catch (e) {
      updateCase(c.id, { error: e.message });
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function send(t = text, app = appName, rev = review) {
    if (loading || t.trim().length < 3 || online === false) return;
    setError("");
    const n = (cases.reduce((m, c) => Math.max(m, c.n || 0), 0) || 0) + 1;
    const c = { id: Date.now(), n, caseId: `CFA-${String(n).padStart(4, "0")}`, created: new Date().toISOString(), app, text: t.slice(0, MAX_CHARS), review: rev, result: null, error: "", status: "pending" };
    setCases((xs) => [...xs, c]);
    setText(""); setReview(null);
    runCase(c);
  }

  async function loadRandom() {
    setError("");
    try { const r = await api.randomReview(appName); setReview(r); setText(r.text); inputRef.current?.focus(); }
    catch (e) { setError(e.message); }
  }

  return (
    <div className="chat-layout">
      <aside className="chat-side card">
        <div className={`api-status ${online === false ? "off" : online ? "on" : ""}`} role="status">
          <span className="led" aria-hidden="true" />
          {online === null ? "Checking service…" : online ? "Agent service online" : "Agent service offline"}
        </div>

        <h2>Service</h2>
        <select value={appName} onChange={(e) => { setAppName(e.target.value); setReview(null); }} aria-label="Service / app">
          {apps.map((a) => <option key={a.app_id} value={a.name}>{a.name}</option>)}
        </select>
        <button className="secondary full" onClick={loadRandom} disabled={loading}>Load a real Play Store review</button>

        <h3>Try an example</h3>
        <div className="examples">
          {EXAMPLES.map((ex, i) => (
            <button key={i} className="example" disabled={loading || online === false} onClick={() => { setAppName(ex.app); send(ex.text, ex.app, null); }}>
              <span className="ex-tag">{ex.tag} · {ex.app}</span>
              <span className="ex-text">{ex.text}</span>
            </button>
          ))}
        </div>

        <h3>Case summary</h3>
        <div className="case-stats">
          <div><b>{counts.total}</b><span>Total</span></div>
          <div className="warn"><b>{counts.pending}</b><span>Pending</span></div>
          <div className="ok"><b>{counts.approved}</b><span>Approved</span></div>
          <div className="bad"><b>{counts.rejected}</b><span>Rejected</span></div>
        </div>
        <div className="side-actions">
          <button className="secondary" onClick={() => exportCsv(cases)} disabled={!cases.some((c) => c.result)}>Export CSV</button>
          <button className="secondary" onClick={() => setCases([])} disabled={loading || cases.length === 0}>Clear</button>
        </div>
      </aside>

      <section className="chat-main card">
        <div className="chat-scroll" aria-live="polite">
          {cases.length === 0 && (
            <div className="welcome">
              <div className="welcome-icon" aria-hidden="true">AI</div>
              <h2>Citizen feedback assistant</h2>
              <p>Paste a citizen review of a government app, in English, Hindi or Hinglish. I will find what failed, look up the agency’s own official replies, draft an answer and check it for invented facts.</p>
              <p className="small muted">Every draft needs a support officer’s approval. Nothing is sent automatically.</p>
            </div>
          )}
          {cases.map((c) => (
            <div key={c.id} className="turn">
              <div className="case-line"><span className="case-id">{c.caseId}</span> · {fmtTime(c.created)}</div>
              <div className="msg user">
                <div className="bubble user-bubble">
                  <span className="app-pill">{c.app}</span>
                  <p>{c.text}</p>
                  {c.review && <span className="small user-meta">Real review · {c.review.rating}★ · {c.review.review_date?.slice(0, 10)}</span>}
                </div>
                <div className="avatar user-av" aria-hidden="true">You</div>
              </div>
              {c.result && <AgentAnswer c={c} onUpdate={(patch) => updateCase(c.id, patch)} />}
              {c.error && (
                <div className="msg agent">
                  <div className="avatar agent-av" aria-hidden="true">AI</div>
                  <div className="bubble agent-bubble">
                    <p className="error">The agent could not finish: {c.error}</p>
                    <div className="msg-actions"><button onClick={() => runCase(c)} disabled={loading}>Retry</button></div>
                  </div>
                </div>
              )}
            </div>
          ))}
          {loading && <Typing step={step} />}
          <div ref={endRef} />
        </div>

        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <span className="app-pill composer-pill">{appName || "—"}</span>
          <div className="composer-field">
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={2}
              maxLength={MAX_CHARS}
              value={text}
              placeholder={online === false ? "Agent service is offline. Start the backend to continue." : "Type or paste a citizen review…  (Enter to send, Shift+Enter for a new line)"}
              onChange={(e) => { setText(e.target.value); setReview(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              aria-label="Citizen review"
            />
            <span className="counter">{text.length}/{MAX_CHARS}</span>
          </div>
          <button type="submit" disabled={loading || text.trim().length < 3 || !appName || online === false} aria-label="Send">
            {loading ? "…" : "Send ➤"}
          </button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  );
}
