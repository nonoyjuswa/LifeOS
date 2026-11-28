import { useState } from "react";
import { AREA_COLORS, activeAreas, archivedAreas, type Area } from "@lifeos/core";
import { useSnapshot } from "./useSnapshot";
import { newArea, editAreaName, editAreaColor, hideArea, showArea, shiftArea } from "./actions";
import { ArchivedTasks } from "./ArchivedTasks";

const SUGGESTED = ["Subjects", "SIP", "Mayor Responsibilities", "Thesis", "My Payments", "Personal"];

function Swatches({ value, onPick }: { value: string; onPick: (color: string) => void }) {
  return (
    <div className="swatches">
      {AREA_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          className={c === value ? "swatch on" : "swatch"}
          style={{ background: c }}
          onClick={() => onPick(c)}
        />
      ))}
    </div>
  );
}

function AreaRow({
  area, all, active, index,
}: { area: Area; all: Area[]; active: Area[]; index: number }) {
  const [editing, setEditing] = useState(false);
  const [colors, setColors] = useState(false);
  const [name, setName] = useState(area.name);
  const [error, setError] = useState("");

  async function save() {
    try {
      await editAreaName(area, name, all);
      setEditing(false);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    }
  }

  function cancel() {
    setEditing(false);
    setName(area.name);
    setError("");
  }

  return (
    <li className="card">
      <div className="area-line">
        <span className="dot" style={{ background: area.color }} />
        {editing ? (
          <input
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") cancel();
            }}
          />
        ) : (
          <strong>{area.name}</strong>
        )}
      </div>
      <div className="actions">
        {editing ? (
          <>
            <button onClick={() => void save()}>Save</button>
            <button onClick={cancel}>Cancel</button>
          </>
        ) : (
          <>
            <button disabled={index === 0} onClick={() => void shiftArea(active, index, -1)}>↑</button>
            <button disabled={index === active.length - 1} onClick={() => void shiftArea(active, index, 1)}>↓</button>
            <button onClick={() => setEditing(true)}>Rename</button>
            <button onClick={() => setColors(!colors)}>Color</button>
            <button className="danger" onClick={() => void hideArea(area)}>Archive</button>
          </>
        )}
      </div>
      {colors && <Swatches value={area.color} onPick={(c) => void editAreaColor(area, c)} />}
      {error && <p className="error">{error}</p>}
    </li>
  );
}

export function Areas() {
  const snap = useSnapshot();
  const [name, setName] = useState("");
  const [color, setColor] = useState(AREA_COLORS[0]!);
  const [error, setError] = useState("");
  if (!snap) return <p className="empty">Loading…</p>;

  const all = snap.areas ?? [];
  const active = activeAreas(all);
  const archived = archivedAreas(all);
  const taken = new Set(all.filter((a) => !a.deletedAt).map((a) => a.name.toLowerCase()));
  const suggestions = SUGGESTED.filter((s) => !taken.has(s.toLowerCase()));

  async function add(n: string, c: string) {
    try {
      await newArea(n, c, all);
      setName("");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add");
    }
  }

  return (
    <section>
      <h2>Areas</h2>
      <p className="meta">The sections of your notebook. Each task can belong to one.</p>

      <ul className="list">
        {active.map((a, i) => (
          <AreaRow key={a.id} area={a} all={all} active={active} index={i} />
        ))}
        {active.length === 0 && <li className="empty">No areas yet. Add your first below.</li>}
      </ul>

      <div className="card form">
        <input
          placeholder="e.g. Thesis"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void add(name, color); }}
        />
        <Swatches value={color} onPick={setColor} />
        <div className="form-row">
          <button onClick={() => void add(name, color)}>Add area</button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>

      {suggestions.length > 0 && (
        <div className="block">
          <h4>Quick add</h4>
          <div className="days">
            {suggestions.map((s) => (
              <button
                key={s}
                className="chip"
                onClick={() => void add(s, AREA_COLORS[all.length % AREA_COLORS.length]!)}
              >
                + {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {archived.length > 0 && (
        <div className="block">
          <h3>Archived <span className="count">{archived.length}</span></h3>
          <ul className="list">
            {archived.map((a) => (
              <li key={a.id} className="card">
                <div className="area-line">
                  <span className="dot" style={{ background: a.color }} />
                  <span>{a.name}</span>
                </div>
                <div className="actions">
                  <button onClick={() => void showArea(a)}>Restore</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ArchivedTasks areas={all} items={snap.items} />
    </section>
  );
}