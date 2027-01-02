# LifeOS agent guide

Offline-first planner PWA. TypeScript, React, Vite, Dexie (IndexedDB), npm workspaces. Deployed to GitHub Pages from `main`.

## How to work here
- Use the map below to choose files. Start with those, and open more when the code requires it. Don't scan the whole repo.
- Skip `node_modules/`, `dist/` and `package-lock.json`.
- Commands (repo root): `npm run dev`, `npm test`, `npm run typecheck`. Build: `npm run build -w @lifeos/web`.

## Rules
- `packages/core` holds pure logic (no React, no database). Put rules there, with tests.
- Save user data through `store.put` / `putMany`, never `db.<table>.put`, or the change won't sync.
- Delete records by setting `deletedAt` (soft delete).
- "Today" is the logical date (day starts 04:00): use `useToday` or `logicalDate`.
- A new table touches: `core/types.ts`, `core/events.ts` (EntityKind), `core/backup.ts`, `storage/db.ts` (new version), `storage/store.ts`.
- `useLive` subscribes once, so its query can't depend on changing props or state.

## Where to look
| Task | Start with |
|---|---|
| Sync | `storage/store.ts`, `storage/sync.ts`, `core/events.ts`, `core/hlc.ts` |
| Capture, Inbox | `web/Capture.tsx`, `web/Inbox.tsx`, `core/capture.ts` |
| Task notes, checklists | `web/DocPanel.tsx`, `web/NoteEditor.tsx`, `core/doc.ts` |
| Tickets (start, pause, finish) | `core/session.ts`, `web/actions.ts`, `web/Today.tsx`, `web/DocPanel.tsx` |
| Calendar | `core/calendar.ts`, `web/MonthCalendar.tsx`, `web/WeekView.tsx` |
| Look and layout | `web/styles.css`, `web/App.tsx`, `web/Dashboard.tsx` |

`core/` = `packages/core/src/`, `storage/` = `packages/storage/src/`, `web/` = `apps/web/src/`

## File map

### core (tests sit beside each file as `*.test.ts`)
- `types.ts`: all record types
- `index.ts`: public exports
- `today.ts`: Today view, which repeats apply on a date
- `planning.ts`: plan view, item edits (schedule, deadline, priority, order)
- `completion.ts`: logical date, ticking and unticking
- `capture.ts`: new inbox, done and area items
- `links.ts`: task link extraction, backlinks and label updates
- `recurrence.ts`: create and delete repeating things (test: `reccurrence.test.ts`)
- `history.ts`: date helpers, daily log, habit grid and streaks
- `area.ts`: areas, overview boxes, urgency sort, old category migration
- `calendar.ts`: month and week grids, dashboard stats
- `doc.ts`: task notes, templates, checklist progress, markdown export
- `session.ts`: work sessions and durations
- `concerns.ts`: open and answered questions
- `quotes.ts`: dashboard quotes
- `graph.ts`: live graph nodes and edges from areas, items and note links
- `shelf.ts`: completed-task shelf grouping and stable book dimensions
- `events.ts`: sync events, per-field merge, cursors
- `hlc.ts`: hybrid logical clock
- `backup.ts`: backup format, validation, import plan

### storage
- `db.ts`: Dexie tables and versions
- `store.ts`: all writes, sync events, merging remote events, settings, device id
- `sync.ts`: exchange between two stores (no network transport yet)
- `backup.ts`: export and import through the store
- `index.ts`: exports
- tests: `store`, `sync`, `areas`, `back` (`.test.ts`)

### web: app
- `main.tsx`: entry
- `App.tsx`: tabs, update banner
- `store.ts`: database instance, startup migrations
- `actions.ts`: every user action that writes data
- `styles.css`: all styles
- `scene.css`: responsive Dashboard scenes and scoped glass-panel styles
- `pwa.ts`, `vite-env.d.ts`: service worker, types

### web: screens
- `Dashboard.tsx`: time-aware scene, today's tasks, greeting, stats, area boxes, resizable layout
- `Today.tsx`: in progress, leftovers, today's list
- `Plan.tsx`: plan a day
- `Inbox.tsx`: untriaged items, open tasks from their text
- `History.tsx`: calendar of finished work
- `Graph.tsx`: live, interactive canvas graph of areas, tasks and note links
- `Shelf.tsx`: finished tasks displayed as a filtered bookshelf by year and month
- `Area.tsx`: Areas tab (manage areas)
- `AreaPage.tsx`: one area's tasks
- `Backup.tsx`: export and import
- `Sync.tsx`: Google sign-in and app-data Drive connectivity check
- `googleAuth.ts`: in-memory Google Identity Services token model
- `driveRemote.ts`: Drive appDataFolder REST transport
- `autoSync.ts`: automatic Drive sync scheduling and tap-to-sync state

### web: components and hooks
- `Capture.tsx`: capture box
- `TaskPanel.tsx`: task drawer and its context
- `DocPanel.tsx`: task properties, notes, work controls
- `NoteEditor.tsx`: Tiptap markdown editor, task-link picker and navigation
- `SectionHintsExtension.ts`, `sectionHints.ts`: hints under note headings
- `MonthCalendar.tsx`, `WeekView.tsx`: dashboard calendar
- `Concerns.tsx`, `Repeating.tsx`, `ArchivedTasks.tsx`: panel sections
- `AreaPicker.tsx`, `AreaTag.tsx`, `StatusMark.tsx`, `ProgressBar.tsx`, `PastDone.tsx`: small controls
- `useSnapshot.ts`, `useLive.ts`, `useToday.ts`, `useNow.ts`: data and time hooks
- `dates.ts`, `download.ts`: formatting, file download

All in `apps/web/src/`.

### config
- `package.json`, `tsconfig.base.json`, per-package `package.json` and `tsconfig.json`
- `apps/web/vite.config.ts`: PWA manifest, base path
- `apps/web/index.html`, `apps/web/public/icon.svg`
- `.github/workflows/deploy.yml`: test, build, deploy

## Keeping this file current
Update this map in the same change when you add, delete or rename a file, or change what a file is for. Don't update it for other edits. Keep one line per file.