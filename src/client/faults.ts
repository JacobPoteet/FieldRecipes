import { cleanMessage, framesOf, worthReporting, type FaultReport } from "../shared/faults.ts";

// Tells the server about an error this page hit (src/server/faults.ts). Nothing
// here may throw or wait.

// A page stuck in a loop says so a few times.
const MAX = 5;
const told = new Set<string>();

export function reportFault(kind: FaultReport["kind"], error: unknown, caught = true): void {
  try {
    if (!(error instanceof Error)) return;
    const { name, message, stack = "" } = error;
    const key = `${name}: ${message}`;
    if (!worthReporting({ name, message, stack }, caught) || told.has(key) || told.size >= MAX) return;
    told.add(key);
    const report: FaultReport = { kind, name, message: cleanMessage(message), stack: framesOf(stack).join("\n") };
    void fetch("/api/faults", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report), keepalive: true }).catch(() => undefined);
  } catch {
    // Lost. The page matters more.
  }
}

export function watchForFaults(): void {
  addEventListener("error", (event) => reportFault("script", event.error, false));
  addEventListener("unhandledrejection", (event) => reportFault("script", event.reason, false));
}
