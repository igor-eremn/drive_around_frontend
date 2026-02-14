import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import CommsProvider from "./comms/CommsProvider";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CommsProvider>
      <App />
    </CommsProvider>
  </StrictMode>,
);
