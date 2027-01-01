import { Activity, useSyncExternalStore } from "react";
import SectorsPage from "./SectorsPage.tsx";
import TickersPage from "./TickersPage.tsx";

// 再読み込みや「戻る」でも同じタブを開けるよう、選んだタブは URL に残す
const Tabs = [
  { hash: "#tickers", label: "銘柄", Page: TickersPage },
  { hash: "#sectors", label: "セクター", Page: SectorsPage },
];

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const current = Tabs.find((tab) => tab.hash === hash) ?? Tabs[0];

  return (
    <main>
      <h1>米国株チャート</h1>
      <nav className="tabs" aria-label="ページ">
        {Tabs.map(({ hash, label }) => (
          <a key={hash} href={hash} aria-current={hash === current.hash ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {/* タブを切り替えても、入力や選んだ期間を残す */}
      {Tabs.map(({ hash, Page }) => (
        <Activity key={hash} mode={hash === current.hash ? "visible" : "hidden"}>
          <Page />
        </Activity>
      ))}
    </main>
  );
}

export default App;
