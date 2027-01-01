import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/jost/wght.css";
import "@fontsource/zilla-slab/400.css";
import "@fontsource/zilla-slab/400-italic.css";
import "@fontsource/zilla-slab/600.css";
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
