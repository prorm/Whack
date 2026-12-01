// Scene data access: scenes ask the validated spec's simulators for traces, never for free-form numbers.
import {
  backoff, formatPaise, keyScope, refundInvariant, timeoutVsFailed, webhookRetry, type Trace,
} from "../../../app/src/capx/motion/simulate.ts";
import { resolveText, type MotionLessonSpec } from "../../../app/src/capx/motion/spec.ts";

export { formatPaise, resolveText };
export type { MotionLessonSpec, Trace };

function run(spec: MotionLessonSpec, alias: string) {
  const entry = spec.simulators[alias];
  if (!entry) throw new Error(`Unknown simulator alias ${alias}`);
  const params = entry.params as Record<string, never>;
  switch (entry.id) {
    case "payments.webhook-retry/1": return { kind: "webhook" as const, data: webhookRetry(params) };
    case "payments.refund-invariant/1": return { kind: "refund" as const, data: refundInvariant(params) };
    case "payments.backoff/1": return { kind: "backoff" as const, data: backoff(params) };
    case "payments.timeout-vs-failed/1": return { kind: "timeout" as const, data: timeoutVsFailed(params) };
    case "payments.key-scope/1": return { kind: "scope" as const, data: keyScope(params) };
    default: throw new Error(`Simulator ${entry.id} is not whitelisted`);
  }
}

export function traceOf(spec: MotionLessonSpec, ref: string): Trace {
  const [alias, id] = ref.split(".");
  const result = run(spec, alias);
  const traces = "traces" in result.data ? (result.data.traces as Record<string, Trace>) : {};
  const trace = traces[id];
  if (!trace) throw new Error(`Unknown trace ${ref}`);
  return trace;
}

export const refundOf = (spec: MotionLessonSpec, alias: string) => {
  const result = run(spec, alias);
  if (result.kind !== "refund") throw new Error("Expected a refund simulator");
  return result.data;
};
export const backoffOf = (spec: MotionLessonSpec, alias: string) => {
  const result = run(spec, alias);
  if (result.kind !== "backoff") throw new Error("Expected a backoff simulator");
  return result.data;
};
export const timeoutOf = (spec: MotionLessonSpec, alias: string) => {
  const result = run(spec, alias);
  if (result.kind !== "timeout") throw new Error("Expected a timeout simulator");
  return result.data;
};

/** Resolve placeholders in a scene's text. */
export const textOf = (spec: MotionLessonSpec, value: unknown) => resolveText(String(value ?? ""), spec.facts);
