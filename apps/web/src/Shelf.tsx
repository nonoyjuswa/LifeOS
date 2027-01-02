import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildShelf, formatDuration } from "@lifeos/core";
import type { ShelfBook } from "@lifeos/core";
import { useSnapshot } from "./useSnapshot";
import { useTaskPanel } from "./TaskPanel";
import type { Area } from "@lifeos/core";

const ALL_AREAS = "all";
const UNFILED = "unfiled";

function contrastText(color: string): string {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return "#fff8e8";
  const expanded = hex.length === 3 ? [...hex].map((part) => part + part).join("") : hex;
  const channels = [0, 2, 4].map((offset) => parseInt(expanded.slice(offset, offset + 2), 16) / 255);
  const luminance = channels
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index]!, 0);
  return luminance > 0.18 ? "#281b12" : "#fff8e8";
}

function monthName(year: number, month: number): string {
  return new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

function finishedDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    year: "numeric", month: "long", day: "numeric",
  });
}

function BookSpine({
  book, area, selected, arriving, onSelect, onOpen, onArrivalEnd,
}: {
  book: ShelfBook;
  area?: Area;
  selected: boolean;
  arriving: boolean;
  onSelect: (id: string | null) => void;
  onOpen: () => void;
  onArrivalEnd: () => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const [cardLeft, setCardLeft] = useState<number | null>(null);
  const item = book.item;
  const color = area?.color ?? "#77756f";
  const areaName = area?.name ?? "Unfiled";

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    const card = cardRef.current;
    if (!selected || !wrapper || !card) return;
    const updatePosition = () => {
      const wrapperBounds = wrapper.getBoundingClientRect();
      const cardWidth = card.getBoundingClientRect().width;
      const desired = wrapperBounds.left + (wrapperBounds.width - cardWidth) / 2;
      const left = Math.max(12, Math.min(desired, window.innerWidth - cardWidth - 12));
      setCardLeft(left - wrapperBounds.left);
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [selected, item.id]);

  return (
    <div
      ref={wrapperRef}
      className={`shelf-book-wrap${selected ? " selected" : ""}${arriving ? " shelf-book-arriving" : ""}`}
      onPointerEnter={(event) => { if (event.pointerType !== "touch") onSelect(item.id); }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch" && selected) onSelect(null);
      }}
      onAnimationEnd={onArrivalEnd}
    >
      <button
        type="button"
        className="shelf-book-spine"
        data-task-trigger
        aria-label={item.text}
        aria-pressed={selected}
        title={item.text}
        style={{ width: book.width, height: book.height, backgroundColor: color, color: contrastText(color) }}
        onFocus={() => onSelect(item.id)}
        onPointerUp={(event) => {
          if (event.pointerType !== "touch") {
            onSelect(item.id);
          } else if (selected) {
            onOpen();
          } else {
            onSelect(item.id);
          }
        }}
        onClick={() => onSelect(item.id)}
      >
        <span className="shelf-book-title">{item.text}</span>
      </button>
      {selected && (
        <button
          type="button"
          className="shelf-book-card"
          ref={cardRef}
          data-task-trigger
          aria-label={`Open ${item.text}`}
          style={cardLeft === null
            ? undefined
            : { left: cardLeft, transform: "none" }}
          onClick={onOpen}
        >
          <strong>{item.text}</strong>
          <span>{areaName}</span>
          <span>Finished {finishedDate(book.completedOn)}</span>
          <span>Worked {formatDuration(book.workedMs)}</span>
        </button>
      )}
    </div>
  );
}

export function Shelf() {
  const snap = useSnapshot();
  const { openTask } = useTaskPanel();
  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [selectedArea, setSelectedArea] = useState(ALL_AREAS);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [arrivingIds, setArrivingIds] = useState<Set<string>>(() => new Set());
  const [reducedMotion, setReducedMotion] = useState(false);
  const previousDoneIds = useRef<Set<string> | null>(null);
  const currentYear = new Date().getFullYear();
  const shelf = useMemo(() => buildShelf({
    items: snap?.items ?? [],
    docs: snap?.docs ?? [],
    sessions: snap?.sessions ?? [],
    year: selectedYear,
    nowMs: Date.now(),
  }), [snap, selectedYear]);
  const year = selectedYear ?? (shelf.year || currentYear);
  const areaById = useMemo(
    () => new Map((snap?.areas ?? []).filter((area) => !area.deletedAt).map((area) => [area.id, area])),
    [snap],
  );
  const visibleMonths = useMemo(() => shelf.months.map((month) => ({
    ...month,
    books: month.books.filter(({ item }) => {
      const area = item.areaId ? areaById.get(item.areaId) : undefined;
      if (selectedArea === UNFILED) return !area;
      if (selectedArea !== ALL_AREAS) return area?.id === selectedArea;
      return true;
    }),
  })).map((month) => ({ ...month, total: month.books.length }))
    .filter((month) => month.total > 0), [shelf, areaById, selectedArea]);
  const visibleTotal = visibleMonths.reduce((total, month) => total + month.total, 0);
  const visibleIds = useMemo(
    () => new Set(visibleMonths.flatMap((month) => month.books.map(({ item }) => item.id))),
    [visibleMonths],
  );

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!snap) return;
    const currentDoneIds = new Set(snap.items
      .filter((item) => item.status === "done" && !item.deletedAt && !!item.completedOn)
      .map((item) => item.id));
    const previous = previousDoneIds.current;
    previousDoneIds.current = currentDoneIds;
    if (!previous || reducedMotion) return;
    const added = [...currentDoneIds].filter((id) => !previous.has(id) && visibleIds.has(id));
    if (added.length > 0) {
      setArrivingIds((current) => new Set([...current, ...added]));
    }
  }, [snap, reducedMotion, year, selectedArea, visibleIds]);

  useEffect(() => {
    if (selectedBookId && !visibleIds.has(selectedBookId)) setSelectedBookId(null);
  }, [selectedBookId, visibleIds]);

  const areas = (snap?.areas ?? []).filter((area) => !area.deletedAt);
  const yearOptions = [...new Set([...shelf.years, year])].sort((a, b) => b - a);
  const removeArrival = (id: string) => {
    setArrivingIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  };

  return (
    <section className="shelf-screen">
      <header className="shelf-header">
        <div className="shelf-year-select">
          <label htmlFor="shelf-year">Year</label>
          <select
            id="shelf-year"
            value={year}
            onChange={(event) => {
              setSelectedYear(Number(event.target.value));
              setSelectedBookId(null);
            }}
          >
            {yearOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
        <p className="shelf-total" aria-live="polite">
          <strong>{visibleTotal}</strong> {visibleTotal === 1 ? "book" : "books"} finished this year
        </p>
        <div className="shelf-area-select">
          <label htmlFor="shelf-area">Area</label>
          <select
            id="shelf-area"
            value={selectedArea}
            onChange={(event) => {
              setSelectedArea(event.target.value);
              setSelectedBookId(null);
            }}
          >
            <option value={ALL_AREAS}>All areas</option>
            <option value={UNFILED}>Unfiled</option>
            {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
          </select>
        </div>
      </header>

      {!snap ? (
        <p className="shelf-empty">Opening the shelves…</p>
      ) : visibleTotal === 0 ? (
        <p className="shelf-empty">
          {shelf.total === 0
            ? "Your shelf is ready for its first finished task."
            : "No finished books match this area and year."}
        </p>
      ) : (
        <div className="shelf-month-grid">
          {visibleMonths.map((month) => (
            <section className="shelf-month" key={`${month.year}-${month.month}`}>
              <header className="shelf-month-heading">
                <h2>{monthName(month.year, month.month)}</h2>
                <span>{month.total} {month.total === 1 ? "book" : "books"}</span>
              </header>
              <div className="shelf-rack">
                <div className="shelf-books">
                  {month.books.map((book) => (
                    <BookSpine
                      key={book.item.id}
                      book={book}
                      area={book.item.areaId ? areaById.get(book.item.areaId) : undefined}
                      selected={selectedBookId === book.item.id}
                      arriving={arrivingIds.has(book.item.id)}
                      onSelect={setSelectedBookId}
                      onOpen={() => openTask(book.item.id)}
                      onArrivalEnd={() => removeArrival(book.item.id)}
                    />
                  ))}
                </div>
                <div className="shelf-board" aria-hidden="true" />
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
