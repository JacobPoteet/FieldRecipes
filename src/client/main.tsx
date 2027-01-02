import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/eb-garamond/wght.css";
import "@fontsource-variable/eb-garamond/wght-italic.css";
import "@fontsource/im-fell-double-pica/400.css";
import "@fontsource/im-fell-double-pica-sc/400.css";
import "./styles.css";
import { App } from "./App.tsx";
import { Boundary } from "./Boundary.tsx";
import { watchForFaults } from "./faults.ts";

watchForFaults();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary>
      <App />
    </Boundary>
  </StrictMode>,
);
