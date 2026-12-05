import Link from "next/link"
import { theme } from "@/lib/theme"
import { getClusterMetrics, type NodeMode } from "@/lib/cluster-metrics"
import { MODE_STYLES } from "@/lib/cluster-styles"

function percent(value: number | null) {
  return value === null ? "–" : `${Math.round(Math.min(Math.max(value, 0), 1) * 100)}%`
}

function average(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null)
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0) / present.length
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-2xl font-bold text-theme-primary">{value}</div>
      <div className="text-xs text-theme-muted">{label}</div>
    </div>
  )
}

/**
 * Brief cluster stats for the homepage. Renders nothing when there's no node or
 * Proxmox data at all (e.g. monitoring not set up yet), so the homepage doesn't
 * show an empty section. Wrap in <Suspense> so a slow Prometheus can't hold up the
 * rest of the page.
 */
export async function ClusterWidget() {
  const data = await getClusterMetrics()
  const host = data.proxmox[0] ?? null
  const hasNodeData = data.nodes.some((n) => n.mode !== "unknown")
  if (!hasNodeData && !host) return null

  const counts = data.nodes.reduce<Partial<Record<NodeMode, number>>>((acc, n) => {
    acc[n.mode] = (acc[n.mode] ?? 0) + 1
    return acc
  }, {})
  const online = data.nodes.filter((n) => n.mode !== "offline" && n.mode !== "unknown")
  const hostMemory =
    host && host.memoryUsedBytes !== null && host.memoryTotalBytes
      ? host.memoryUsedBytes / host.memoryTotalBytes
      : null

  return (
    <section className={theme.section}>
      <div className={theme.container}>
        <div className="flex justify-between items-end mb-8">
          <div>
            <h2 className={`text-3xl ${theme.text.heading}`}>Cluster</h2>
            <p className={`mt-2 ${theme.text.muted}`}>
              Live status of the club&apos;s compute nodes
            </p>
          </div>
          <Link
            href="/cluster"
            className="text-accent hover:text-accent-hover font-medium flex items-center gap-1 transition-colors"
          >
            View cluster
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
        <div className={`${theme.card.className} p-6`}>
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Node status">
            {data.nodes.map((node) => (
              <span
                key={node.name}
                title={`${node.name}: ${MODE_STYLES[node.mode].label}`}
                className={`w-6 h-6 rounded-md ${MODE_STYLES[node.mode].dot} ${
                  node.mode === "unknown" || node.mode === "offline" ? "opacity-50" : ""
                }`}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-theme-secondary">
            {(Object.keys(MODE_STYLES) as NodeMode[])
              .filter((mode) => counts[mode])
              .map((mode) => (
                <span key={mode} className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${MODE_STYLES[mode].dot}`} />
                  {MODE_STYLES[mode].label} {counts[mode]}
                </span>
              ))}
          </div>

          <div className="mt-6 pt-6 border-t border-theme-border grid grid-cols-2 sm:grid-cols-4 gap-6">
            <Figure label="Nodes online" value={`${online.length} / ${data.nodes.length}`} />
            <Figure label="Avg node CPU" value={percent(average(online.map((n) => n.cpuUsage)))} />
            <Figure
              label="Avg node memory"
              value={percent(average(online.map((n) => n.memoryUsage)))}
            />
            <Figure
              label={host ? `Control Plane CPU · memory ${percent(hostMemory)}` : "Control Plane"}
              value={host ? percent(host.cpuUsage) : "–"}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
