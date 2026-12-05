"use client"

import { useEffect, useState } from "react"
import { theme } from "@/lib/theme"
import type {
  ClusterSummary,
  ComponentStatus,
  NodeMetrics,
  NodeMode,
  ProxmoxHost,
} from "@/lib/cluster-metrics"

const REFRESH_MS = 30_000

const MODE_STYLES: Record<NodeMode, { label: string; tile: string; dot: string }> = {
  kubernetes: {
    label: "Kubernetes",
    tile: "border-blue-500/40 bg-blue-500/10",
    dot: "bg-blue-500",
  },
  slurm: {
    label: "Slurm",
    tile: "border-emerald-500/40 bg-emerald-500/10",
    dot: "bg-emerald-500",
  },
  online: {
    label: "Online",
    tile: "border-theme-border bg-theme-hover",
    dot: "bg-gray-400",
  },
  offline: {
    label: "Offline",
    tile: "border-red-500/30 bg-red-500/5 opacity-70",
    dot: "bg-red-500",
  },
  unknown: {
    label: "Unavailable",
    tile: "border-dashed border-theme-border opacity-60",
    dot: "bg-gray-300 dark:bg-gray-600",
  },
}

const STATUS_DOT: Record<ComponentStatus, string> = {
  up: "bg-green-500",
  down: "bg-red-500",
  unavailable: "bg-gray-300 dark:bg-gray-600",
}

const UNAVAILABLE = <span className="text-theme-muted">unavailable</span>

function formatPercent(value: number | null) {
  return value === null ? null : `${Math.round(Math.min(Math.max(value, 0), 1) * 100)}%`
}

function formatBytes(bytes: number | null) {
  if (bytes === null) return null
  const gib = bytes / 1024 ** 3
  return gib >= 1024 ? `${(gib / 1024).toFixed(1)} TiB` : `${gib.toFixed(gib < 10 ? 1 : 0)} GiB`
}

function formatUptime(seconds: number | null) {
  if (seconds === null) return null
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  return days > 0 ? `${days}d ${hours}h` : `${hours}h ${Math.floor((seconds % 3600) / 60)}m`
}

function UsageBar({ label, value, detail }: { label: string; value: number | null; detail?: string | null }) {
  const percent = formatPercent(value)
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="text-theme-muted">{label}</span>
        <span className="text-theme-secondary">
          {percent ?? "–"}
          {detail && <span className="text-theme-muted"> of {detail}</span>}
        </span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-theme-border overflow-hidden">
        {value !== null && (
          <div
            className={`h-full rounded-full ${value > 0.9 ? "bg-red-500" : value > 0.7 ? "bg-yellow-500" : "bg-accent"}`}
            style={{ width: percent ?? "0%" }}
          />
        )}
      </div>
    </div>
  )
}

function NodeTile({ node }: { node: NodeMetrics }) {
  const style = MODE_STYLES[node.mode]
  const showUsage = node.mode !== "offline" && node.mode !== "unknown"
  return (
    <div className={`rounded-xl border p-4 ${style.tile}`}>
      <div className="flex items-center justify-between">
        <span className="font-mono font-semibold text-theme-primary">{node.name}</span>
        <span className="flex items-center gap-1.5 text-xs text-theme-secondary">
          <span className={`w-2 h-2 rounded-full ${style.dot}`} />
          {style.label}
        </span>
      </div>
      {showUsage && (
        <div className="mt-3 space-y-2">
          <UsageBar label="CPU" value={node.cpuUsage} />
          <UsageBar label="Memory" value={node.memoryUsage} detail={formatBytes(node.memoryTotalBytes)} />
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between py-1.5 text-sm">
      <span className="text-theme-secondary">{label}</span>
      <span className="font-medium text-theme-primary">{value}</span>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={`${theme.card.className} p-6`}>
      <h2 className={`text-lg ${theme.text.heading} mb-3`}>{title}</h2>
      {children}
    </div>
  )
}

function ProxmoxRow({ host }: { host: ProxmoxHost }) {
  const memory =
    host.memoryUsedBytes !== null && host.memoryTotalBytes
      ? host.memoryUsedBytes / host.memoryTotalBytes
      : null
  return (
    <div className="py-2 space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 font-mono text-theme-primary">
          <span
            className={`w-2 h-2 rounded-full ${
              host.up === null ? STATUS_DOT.unavailable : host.up ? STATUS_DOT.up : STATUS_DOT.down
            }`}
          />
          {host.name}
        </span>
        <span className="text-xs text-theme-muted">
          up {formatUptime(host.uptimeSeconds) ?? "–"}
        </span>
      </div>
      <UsageBar label="CPU" value={host.cpuUsage} />
      <UsageBar label="Memory" value={memory} detail={formatBytes(host.memoryTotalBytes)} />
    </div>
  )
}

export function ClusterDashboard({ initial }: { initial: ClusterSummary }) {
  const [data, setData] = useState(initial)
  const [stale, setStale] = useState(false)

  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const response = await fetch("/api/metrics", { cache: "no-store" })
        if (!response.ok) throw new Error(String(response.status))
        setData(await response.json())
        setStale(false)
      } catch {
        // Keep showing the last good data, flagged as stale.
        setStale(true)
      }
    }, REFRESH_MS)
    return () => clearInterval(id)
  }, [])

  const counts = data.nodes.reduce<Partial<Record<NodeMode, number>>>((acc, n) => {
    acc[n.mode] = (acc[n.mode] ?? 0) + 1
    return acc
  }, {})
  const { kubernetes, slurm, proxmox } = data
  const podEntries = kubernetes.pods
    ? Object.entries(kubernetes.pods).filter(([, n]) => n > 0)
    : null

  return (
    <div className="space-y-8">
      {!data.prometheusReachable && (
        <div className="p-4 rounded-lg bg-yellow-50 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-300 text-sm">
          Live metrics are unavailable right now. Check back soon.
        </div>
      )}

      {/* Nodes */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <h2 className={`text-xl ${theme.text.heading}`}>Nodes</h2>
          <div className="flex flex-wrap gap-4 text-xs text-theme-secondary">
            {(Object.keys(MODE_STYLES) as NodeMode[])
              .filter((mode) => counts[mode])
              .map((mode) => (
                <span key={mode} className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${MODE_STYLES[mode].dot}`} />
                  {MODE_STYLES[mode].label} {counts[mode]}
                </span>
              ))}
          </div>
        </div>
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {data.nodes.map((node) => (
            <NodeTile key={node.name} node={node} />
          ))}
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-3">
        <Card title="Kubernetes">
          {kubernetes.controlPlane.map((c) => (
            <Stat
              key={c.name}
              label={c.name}
              value={
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${STATUS_DOT[c.status]}`} />
                  {c.status === "unavailable" ? UNAVAILABLE : c.status === "up" ? "Healthy" : "Down"}
                </span>
              }
            />
          ))}
          <Stat
            label="Nodes ready"
            value={
              kubernetes.nodesReady !== null && kubernetes.nodesTotal !== null
                ? `${kubernetes.nodesReady} / ${kubernetes.nodesTotal}`
                : UNAVAILABLE
            }
          />
          <div className="mt-2 pt-2 border-t border-theme-border">
            {podEntries === null ? (
              <Stat label="Pods" value={UNAVAILABLE} />
            ) : (
              podEntries.map(([phase, n]) => <Stat key={phase} label={`Pods ${phase.toLowerCase()}`} value={n} />)
            )}
          </div>
        </Card>

        <Card title="Slurm">
          <Stat label="Jobs running" value={slurm.jobsRunning ?? UNAVAILABLE} />
          <Stat label="Jobs queued" value={slurm.jobsPending ?? UNAVAILABLE} />
        </Card>

        <Card title="Proxmox hosts">
          {proxmox.length === 0 ? (
            <p className="text-sm text-theme-muted">Unavailable</p>
          ) : (
            <div className="divide-y divide-theme-border">
              {proxmox.map((host) => (
                <ProxmoxRow key={host.name} host={host} />
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="text-xs text-theme-muted">
        Updated{" "}
        <time dateTime={data.generatedAt} suppressHydrationWarning>
          {new Date(data.generatedAt).toLocaleTimeString()}
        </time>
        {stale && " · couldn't refresh, showing the last update"} · refreshes every 30 seconds
      </p>
    </div>
  )
}
