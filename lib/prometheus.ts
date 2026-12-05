// Minimal server-side Prometheus client.
//
// Prometheus is only reachable inside the cluster (by its Service name) and is
// never exposed publicly: the site runs a fixed set of queries server-side and
// hands the browser a small JSON summary. No query text or credentials from the
// browser ever reach Prometheus.

/**
 * In-cluster URL of the kube-prometheus-stack Prometheus Service. Override with
 * PROMETHEUS_URL if the release name or namespace differs.
 */
const DEFAULT_PROMETHEUS_URL =
  "http://kube-prometheus-stack-prometheus.monitoring.svc:9090"

/** How long a query result is reused before Prometheus is asked again. */
export const METRICS_CACHE_SECONDS = 20

/** Give up on a query quickly so a slow Prometheus can't hang the page. */
const QUERY_TIMEOUT_MS = 4000

export function getPrometheusUrl(): string {
  return (process.env.PROMETHEUS_URL?.trim() || DEFAULT_PROMETHEUS_URL).replace(/\/+$/, "")
}

export interface PromSample {
  labels: Record<string, string>
  value: number
}

interface PromVectorResponse {
  status: "success" | "error"
  data?: {
    resultType: string
    result: Array<{ metric: Record<string, string>; value: [number, string] }>
  }
  error?: string
}

/**
 * Run an instant query. Returns the samples (possibly an empty list, meaning
 * "Prometheus is up but has no such series"), or null if Prometheus could not
 * be queried at all. Callers show both as "unavailable"; the distinction is
 * kept so the page can say whether Prometheus itself is reachable.
 */
export async function queryPrometheus(query: string): Promise<PromSample[] | null> {
  const url = `${getPrometheusUrl()}/api/v1/query?query=${encodeURIComponent(query)}`

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(QUERY_TIMEOUT_MS),
      next: { revalidate: METRICS_CACHE_SECONDS },
    })
    if (!response.ok) {
      console.error(`Prometheus query failed (${response.status}): ${query}`)
      return null
    }

    const body: PromVectorResponse = await response.json()
    if (body.status !== "success" || body.data?.resultType !== "vector") {
      console.error(`Prometheus query error: ${body.error ?? body.data?.resultType}: ${query}`)
      return null
    }

    return body.data.result.flatMap((r) => {
      const value = Number(r.value?.[1])
      return Number.isFinite(value) ? [{ labels: r.metric ?? {}, value }] : []
    })
  } catch (error) {
    console.error(`Prometheus unreachable for query: ${query}`, error)
    return null
  }
}
