import { lazy, StrictMode, Suspense, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const LanguageCity = lazy(() => import("./languages/LanguageCity"));

const watchHash = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};

/** The city that learned, or with #languages the city that several languages drive. */
// eslint-disable-next-line react-refresh/only-export-components
function Root() {
  const hash = useSyncExternalStore(watchHash, () => window.location.hash);
  if (hash !== "#languages") return <App />;
  return (
    <Suspense>
      <LanguageCity />
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
