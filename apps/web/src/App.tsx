import { useEffect, useState } from "react";
import { updateSW } from "./pwa";
import { Capture } from "./Capture";
import { Today } from "./Today";
import { Plan } from "./Plan";
import { Inbox } from "./Inbox";
import { Dashboard } from "./Dashboard";
import { AreaPage } from "./AreaPage";
import { History } from "./History";
import { Backup } from "./Backup";
import { Areas } from "./Area";
import { Graph } from "./Graph";
import { Shelf } from "./Shelf";
import { TaskPanelProvider } from "./TaskPanel";
import { startAutoSync, subscribeAutoSync, tapToSync } from "./autoSync";

type Tab = "dashboard" | "today" | "plan" | "inbox" | "history" | "areas" | "shelf" | "graph" | "backup";
const TABS: { id: Tab; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "today", label: "Today" },
  { id: "plan", label: "Plan" },
  { id: "inbox", label: "Inbox" },
  { id: "history", label: "History" },
  { id: "areas", label: "Areas" }, 
  { id: "shelf", label: "Shelf" },
  { id: "graph", label: "Graph" },
  { id: "backup", label: "Backup" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [planDate, setPlanDate] = useState<string | null>(null);
  const [openArea, setOpenArea] = useState<{ areaId: string; itemId?: string } | null>(null);
  const [update, setUpdate] = useState(false);
  const [showTapToSync, setShowTapToSync] = useState(false);
  useEffect(() => {
    const on = () => setUpdate(true);
    window.addEventListener("lifeos-update", on);
    return () => window.removeEventListener("lifeos-update", on);
  }, []);
  useEffect(() => {
    startAutoSync();
    return subscribeAutoSync((next) => setShowTapToSync(next.needsTap));
  }, []);

  return (
    <TaskPanelProvider>
      <main className={tab === "dashboard" || tab === "graph" || tab === "shelf" ? "wide" : ""}>
        {update && (
          <div className="banner">
            <p>A new version is ready.</p>
            <button onClick={() => void updateSW(true)}>Reload</button>
          </div>
        )}
        <div className="app-header">
          <h1>LifeOS</h1>
          {showTapToSync && (
            <button type="button" className="tap-sync" onClick={() => void tapToSync()}>
              Tap to sync
            </button>
          )}
        </div>
        <Capture />

        <nav className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? "tab on" : "tab"}
              onClick={() => {
                if (t.id === "plan") setPlanDate(null); // opening Plan always starts at tomorrow
                setOpenArea(null);
                setTab(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {tab === "dashboard" && (
          openArea ? (
            <AreaPage
              areaId={openArea.areaId}
              highlightId={openArea.itemId}
              onBack={() => setOpenArea(null)}
            />
          ) : <Dashboard onOpenArea={(areaId, itemId) => setOpenArea({ areaId, itemId })} />
        )}
        {tab === "today" && (
          <Today onPlan={(d) => { setPlanDate(d); setTab("plan"); }} />
        )}
        {tab === "plan" && <Plan date={planDate} setDate={setPlanDate} />}
        {tab === "inbox" && <Inbox />}
        {tab === "history" && <History />}
        {tab === "areas" && <Areas />}
        <div className="shelf-tab" hidden={tab !== "shelf"}>
          <Shelf />
        </div>
        <div className="graph-tab" hidden={tab !== "graph"}>
          <Graph active={tab === "graph"} />
        </div>
        {tab === "backup" && <Backup />}
      </main>
    </TaskPanelProvider>
  );
}