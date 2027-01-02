import { useRef, useState } from "react";
import { saveCaptureLines } from "./actions";

export function Capture() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  async function save(alreadyDone: boolean) {
    if (!text.trim()) return;
    let count: number;
    try {
      count = await saveCaptureLines(text, alreadyDone);
    } catch (e) {
      console.error(e);
      return; // keep the text in the box so nothing is lost
    }
    if (!count) return;
    setText("");
    setSaved(alreadyDone ? `Logged ${count} as done ✓` : `Saved ${count} to Inbox ✓`);
    setTimeout(() => setSaved(""), 1200);
    box.current?.focus();
  }

  return (
    <section className="capture">
      <textarea
        ref={box}
        autoFocus
        rows={3}
        placeholder="What's on your mind?"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void save(false);
          }
        }}
      />
      <div className="capture-row">
        <span className="hint">{saved || "Enter to save · Shift+Enter for a new line"}</span>
        <span className="capture-buttons">
          <button className="secondary" onClick={() => void save(true)} disabled={!text.trim()}>
            Already done
          </button>
          <button onClick={() => void save(false)} disabled={!text.trim()}>
            Capture
          </button>
        </span>
      </div>
    </section>
  );
}