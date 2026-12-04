export function ProgressBar({ done, total, label }: { done: number; total: number; label?: boolean }) {
  if (total === 0) return null;

  return (
    <div className="progress-wrap">
      <div
        className={done === total ? "progress complete" : "progress"}
        role="progressbar"
        aria-label="Checklist progress"
        aria-valuemin={0}
        aria-valuenow={done}
        aria-valuemax={total}
      >
        <span style={{ width: `${(done / total) * 100}%` }} />
      </div>
      {label && <span className="progress-label">{done}/{total}</span>}
    </div>
  );
}
