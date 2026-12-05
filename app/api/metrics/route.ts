import { NextResponse } from "next/server"
import { getClusterMetrics } from "@/lib/cluster-metrics"

/**
 * Public JSON summary of the club cluster, used by /cluster to refresh itself.
 * Runs a fixed set of server-side Prometheus queries (each cached for ~20s), so
 * nothing the browser sends reaches Prometheus.
 */
export async function GET() {
  const summary = await getClusterMetrics()
  return NextResponse.json(summary, {
    headers: { "Cache-Control": "public, max-age=15" },
  })
}
