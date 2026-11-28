import { useEffect, useState } from "react";
import { updateSW } from "./pwa";
import { Capture } from "./Capture";
import { Today } from "./Today";
import { Plan } from "./Plan";
import { Inbox } from "./Inbox";
import { Overview } from "./Overview";
import { History } from "./History";
import { Backup } from "./Backup";
import { Areas } from "./Area";

type Tab = "today" | "plan" | "inbox" | "overview" | "history" | "areas" | "backup";
const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "plan", label: "Plan" },
  { id: "inbox", label: "Inbox" },
  { id: "overview", label: "Overview" },
  { id: "history", label: "History" },
  { id: "areas", label: "Areas" }, 
  { id: "backup", label: "Backup" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("today");
  const [planDate, setPlanDate] = useState<string | null>(null);
  const [update, setUpdate] = useState(false);
  useEffect(() => {
    const on = () => setUpdate(true);
    window.addEventListener("lifeos-update", on);
    return () => window.removeEventListener("lifeos-update", on);
  }, []);

  return (
    <main>
      {update && (
        <div className="banner">
          <p>A new version is ready.</p>
          <button onClick={() => void updateSW(true)}>Reload</button>
        </div>
      )}
      <h1>LifeOS</h1>
      <Capture />

      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "tab on" : "tab"}
            onClick={() => {
              if (t.id === "plan") setPlanDate(null); // opening Plan always starts at tomorrow
              setTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "today" && (
        <Today onPlan={(d) => { setPlanDate(d); setTab("plan"); }} />
      )}
      {tab === "plan" && <Plan date={planDate} setDate={setPlanDate} />}
      {tab === "inbox" && <Inbox />}
      {tab === "overview" && <Overview />}
      {tab === "history" && <History />}
      {tab === "areas" && <Areas />}
      {tab === "backup" && <Backup />}
    </main>
  );
}