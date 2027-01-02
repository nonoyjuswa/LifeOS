import { useEffect, useRef, useState } from "react";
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
import { sceneTimeAt } from "./Dashboard";
import type { SceneTime } from "./Dashboard";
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
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [captureText, setCaptureText] = useState("");
  const [captureSaved, setCaptureSaved] = useState("");
  const captureSeenRef = useRef(false);
  const [planDate, setPlanDate] = useState<string | null>(null);
  const [openArea, setOpenArea] = useState<{ areaId: string; itemId?: string } | null>(null);
  const [plainDashboard, setPlainDashboard] = useState(() => {
    try {
      return window.localStorage.getItem("lifeos.dashboardPlainLook") === "true";
    } catch (error) {
      console.error("Couldn't read the Dashboard look preference", error);
      return false;
    }
  });
  const [scenePreview, setScenePreview] = useState<SceneTime | "auto">("auto");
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
  useEffect(() => {
    captureSeenRef.current = true;
  }, []);

  function changePlainDashboard(plain: boolean) {
    setPlainDashboard(plain);
    try {
      window.localStorage.setItem("lifeos.dashboardPlainLook", String(plain));
    } catch (error) {
      console.error("Couldn't save the Dashboard look preference", error);
    }
  }

  useEffect(() => {
    if (tab !== "dashboard" || plainDashboard || scenePreview !== "auto") return;
    const refresh = () => {
      if (!document.hidden) setClockNow(Date.now());
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [tab, plainDashboard, scenePreview]);

  const sceneTime = scenePreview === "auto" ? sceneTimeAt(clockNow) : scenePreview;
  const sceneEnabled = tab === "dashboard" && !plainDashboard && !openArea;
  const mainClass = [
    tab === "dashboard" || tab === "graph" || tab === "shelf" ? "wide" : "",
    sceneEnabled ? `dashboard-mode scene-time-${sceneTime}` : "",
  ].filter(Boolean).join(" ");

  return (
    <TaskPanelProvider>
      <main className={mainClass}>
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
        {(tab !== "dashboard" || plainDashboard || openArea) && (
          <Capture
            text={captureText}
            onTextChange={setCaptureText}
            saved={captureSaved}
            onSavedChange={setCaptureSaved}
            autoFocus={!captureSeenRef.current && (tab !== "dashboard" || plainDashboard)}
          />
        )}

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
          ) : (
            <Dashboard
              onOpenArea={(areaId, itemId) => setOpenArea({ areaId, itemId })}
              plainLook={plainDashboard}
              onPlainLookChange={changePlainDashboard}
              sceneTime={sceneTime}
              scenePreview={scenePreview}
              onScenePreview={setScenePreview}
              captureText={captureText}
              onCaptureTextChange={setCaptureText}
              captureSaved={captureSaved}
              onCaptureSavedChange={setCaptureSaved}
            />
          )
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