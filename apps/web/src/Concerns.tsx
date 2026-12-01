import { useState } from "react";
import { listConcerns, type Concern } from "@lifeos/core";
import { addConcern, answerConcern, reopenConcernAction, removeConcern } from "./actions";
import { useSnapshot } from "./useSnapshot";

export function Concerns() {
  const snap = useSnapshot();
  const [text, setText] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  if (!snap) return <section className="concerns-card"><h2>Concerns</h2><p className="empty">Loading…</p></section>;
  const { open, answered } = listConcerns(snap.concerns);

  async function add() {
    try {
      await addConcern(text);
      setText("");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add concern");
    }
  }

  async function markAnswered(concern: Concern) {
    try {
      await answerConcern(concern, answer);
      setExpandedId(null);
      setAnswer("");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update concern");
    }
  }

  return (
    <section className="concerns-card">
      <header className="concerns-head">
        <div>
          <h2>Concerns</h2>
          <p>Questions to clarify, one at a time.</p>
        </div>
        <div className="concern-add">
          <input
            placeholder="What’s on your mind?"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") void add(); }}
          />
          <button onClick={() => void add()}>Add</button>
        </div>
      </header>
      {open.length === 0 ? <p className="empty">No open questions. Keep this space clear.</p> : (
        <ul className="concern-list">
          {open.map((concern) => (
            <li key={concern.id}>
              <button
                className="concern-text"
                aria-expanded={expandedId === concern.id}
                onClick={() => {
                  setExpandedId(expandedId === concern.id ? null : concern.id);
                  setAnswer(concern.answer ?? "");
                }}
              >
                <span aria-hidden="true">•</span>{concern.text}
              </button>
              {expandedId === concern.id && (
                <div className="concern-answer">
                  <textarea
                    aria-label={`Answer to ${concern.text}`}
                    placeholder="What would help clarify this?"
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                  />
                  <button onClick={() => void markAnswered(concern)}>Mark answered</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {answered.length > 0 && (
        <details className="answered-list">
          <summary>Answered ({answered.length})</summary>
          <ul className="concern-list">
            {answered.map((concern) => (
              <li key={concern.id} className="answered-concern">
                <p><span aria-hidden="true">•</span>{concern.text}</p>
                {concern.answer && <p className="concern-saved-answer">{concern.answer}</p>}
                <div className="concern-actions">
                  <button onClick={() => void reopenConcernAction(concern)}>Reopen</button>
                  <button className="danger" onClick={() => void removeConcern(concern)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
