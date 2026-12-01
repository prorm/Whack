import type { ViralReelSpec } from "../types.ts";
import { pay01 } from "./pay-01-cumulative-refunds.ts";
import { pay02 } from "./pay-02-duplicate-retries-amount.ts";
import { pay03 } from "./pay-03-capped-exponential-backoff.ts";
import { pay04 } from "./pay-04-timeout-not-failure.ts";
import { pay05 } from "./pay-05-webhooks-lie.ts";
import { pay06 } from "./pay-06-unique-constraint-twins.ts";
import { pay07 } from "./pay-07-ai-pair-sabotage.ts";

/** Feed order: the first cut listed for a registry concept is its primary cut. */
export const VIRAL_REELS: ViralReelSpec[] = [pay01, pay02, pay03, pay04, pay05, pay06, pay07];
export const VIRAL_REEL_IDS = VIRAL_REELS.map((r) => r.id);
export function viralReel(id: string): ViralReelSpec {
  const spec = VIRAL_REELS.find((r) => r.id === id);
  if (!spec) throw new Error(`Unknown viral reel ${id}. Known: ${VIRAL_REEL_IDS.join(", ")}`);
  return spec;
}
