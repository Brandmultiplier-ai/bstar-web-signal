const LIVE_INSIGHTS_URL = "https://www.clarity.ms/export-data/api/v1/project-live-insights";

/**
 * Per-call cap. Without it a stalled Clarity response holds the whole route
 * until the platform kills it at maxDuration, and the ingestion_runs row stays
 * "running" with no error. With it the call fails fast and the run records why.
 */
export const CLARITY_FETCH_TIMEOUT_MS = 30_000;

/** Dimensions the live-insights endpoint accepts, up to three per call. */
export type ClarityDimension = "URL" | "Device" | "Country" | "OS" | "Browser" | "Source";

/**
 * One entry per metric. Clarity returns a flat array of these, each carrying a
 * differently-shaped `information` payload, so callers pick fields by name.
 *
 * Values arrive inconsistently typed: the same field is a number on one metric
 * and a quoted string on another, so everything goes through `numeric()`.
 */
export type ClarityMetric = {
  metricName: string;
  information: Array<Record<string, string | number | null>>;
};

/**
 * Fetches Clarity's live-insights aggregate for the trailing `numOfDays`.
 *
 * Two hard limits shape everything downstream:
 *  - `numOfDays` accepts only 1, 2 or 3. There is no historical range.
 *    We persist each pull as yesterday and keep older rows, so the dashboard
 *    can show 10 or 20 stored days even though Microsoft never sends them
 *    in one call.
 *  - Each project is capped at 10 requests per day, and projects do not share
 *    that cap. One pull uses URL plus Device, Browser, Source, Country and
 *    OS — six calls for that project's own token.
 *
 * Passing `dimensions` breaks each metric down by those fields instead of
 * returning a single project-wide aggregate.
 */
export async function fetchClarityInsights(
  numOfDays: 1 | 2 | 3,
  dimensions: ClarityDimension[] = [],
  token: string,
): Promise<ClarityMetric[]> {
  if (!token.trim()) throw new Error("Clarity token is empty");

  const url = new URL(LIVE_INSIGHTS_URL);
  url.searchParams.set("numOfDays", String(numOfDays));
  dimensions.slice(0, 3).forEach((dimension, index) => {
    url.searchParams.set(`dimension${index + 1}`, dimension);
  });

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(CLARITY_FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    // Clarity explains a 400 in the body (bad dimension, daily cap, bad token).
    // Keep a short, token-free excerpt so the ingestion_runs row says why.
    let detail = "";
    try {
      detail = (await response.text()).replace(/\s+/g, " ").trim().slice(0, 200);
    } catch {
      detail = "";
    }
    const dims = dimensions.length > 0 ? ` dimensions=${dimensions.slice(0, 3).join(",")}` : "";
    throw new Error(
      `Clarity API returned ${response.status} for numOfDays=${numOfDays}${dims}${detail ? `: ${detail}` : ""}`,
    );
  }

  return (await response.json()) as ClarityMetric[];
}

/** Coerces Clarity's mixed string/number fields to a number, or null. */
export function numeric(raw: string | number | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function findMetric(
  metrics: ClarityMetric[],
  metricName: string,
): Array<Record<string, string | number | null>> {
  return metrics.find((metric) => metric.metricName === metricName)?.information ?? [];
}

/** Reads a numeric field from a named metric's first information entry. */
export function metricValue(
  metrics: ClarityMetric[],
  metricName: string,
  field: string,
): number | null {
  return numeric(findMetric(metrics, metricName)[0]?.[field]);
}
