// Summary of the club cluster for the public /cluster page.
//
// Every figure is optional: Prometheus may be unreachable, an exporter may not
// be deployed yet (pve-exporter), or a node may be powered off. Missing data is
// returned as null and shown as "unavailable"; it never throws.
//
// Expected sources (all scraped by the kube-prometheus-stack Prometheus):
//   - node_exporter on :9100 on every node, plus a textfile-collector metric
//     node_cluster_mode{mode="kubernetes"|"slurm"} = 1 saying what the node is
//     currently running as.
//   - kube-state-metrics and the control-plane jobs from kube-prometheus-stack.
//   - A Slurm exporter (vpenso/prometheus-slurm-exporter metric names).
//   - prometheus-pve-exporter for the Proxmox hosts.

import { queryPrometheus, type PromSample } from "@/lib/prometheus"

export type NodeMode = "kubernetes" | "slurm" | "online" | "offline" | "unknown"

export interface NodeMetrics {
  name: string
  /**
   * kubernetes/slurm: up and reporting its mode. online: up, but no mode
   * metric. offline: node_exporter is scraped but down. unknown: no data for
   * this node (not scraped, or Prometheus unreachable), so we can't say.
   */
  mode: NodeMode
  /** 0–1, or null if unavailable. */
  cpuUsage: number | null
  /** 0–1, or null if unavailable. */
  memoryUsage: number | null
  memoryTotalBytes: number | null
}

export type ComponentStatus = "up" | "down" | "unavailable"

export interface ControlPlaneComponent {
  name: string
  status: ComponentStatus
}

export interface ProxmoxHost {
  name: string
  up: boolean | null
  cpuUsage: number | null
  memoryUsedBytes: number | null
  memoryTotalBytes: number | null
  uptimeSeconds: number | null
}

export interface ClusterSummary {
  generatedAt: string
  prometheusReachable: boolean
  nodes: NodeMetrics[]
  kubernetes: {
    controlPlane: ControlPlaneComponent[]
    nodesReady: number | null
    nodesTotal: number | null
    /** Pod counts by phase (Running, Pending, ...), or null if unavailable. */
    pods: Record<string, number> | null
  }
  slurm: {
    jobsRunning: number | null
    jobsPending: number | null
  }
  /** Empty when pve-exporter isn't reporting (e.g. not deployed yet). */
  proxmox: ProxmoxHost[]
}

/** The cluster's nodes, n01–n14 unless CLUSTER_NODES (comma-separated) says otherwise. */
export function getClusterNodeNames(): string[] {
  const configured = process.env.CLUSTER_NODES?.split(",")
    .map((n) => n.trim())
    .filter(Boolean)
  if (configured && configured.length > 0) return configured
  return Array.from({ length: 14 }, (_, i) => `n${String(i + 1).padStart(2, "0")}`)
}

const CONTROL_PLANE_JOBS: Array<{ job: string; name: string }> = [
  { job: "apiserver", name: "API server" },
  { job: "kube-scheduler", name: "Scheduler" },
  { job: "kube-controller-manager", name: "Controller manager" },
  { job: "kube-etcd", name: "etcd" },
]

const NODE_EXPORTER_INSTANCE = 'instance=~".+:9100"'
const PVE_NODE = 'id=~"node/.+"'

const QUERIES = {
  nodeUp: `up{${NODE_EXPORTER_INSTANCE}}`,
  // Over the last week, so a node that is down now (and reports nothing) can
  // still be matched to its name when it is scraped by IP address.
  nodeUname: `max by (instance, nodename) (last_over_time(node_uname_info{${NODE_EXPORTER_INSTANCE}}[7d]))`,
  nodeMode: `node_cluster_mode{${NODE_EXPORTER_INSTANCE}} == 1`,
  nodeCpu: `1 - avg by (instance) (rate(node_cpu_seconds_total{${NODE_EXPORTER_INSTANCE},mode="idle"}[2m]))`,
  nodeMemUsage: `1 - node_memory_MemAvailable_bytes{${NODE_EXPORTER_INSTANCE}} / node_memory_MemTotal_bytes{${NODE_EXPORTER_INSTANCE}}`,
  nodeMemTotal: `node_memory_MemTotal_bytes{${NODE_EXPORTER_INSTANCE}}`,
  controlPlane: `max by (job) (up{job=~"${CONTROL_PLANE_JOBS.map((c) => c.job).join("|")}"})`,
  k8sNodesReady: `sum(kube_node_status_condition{condition="Ready",status="true"})`,
  k8sNodesTotal: `count(kube_node_info)`,
  pods: `sum by (phase) (kube_pod_status_phase)`,
  slurmRunning: `sum(slurm_queue_running)`,
  slurmPending: `sum(slurm_queue_pending)`,
  pveUp: `pve_up{${PVE_NODE}}`,
  pveCpu: `pve_cpu_usage_ratio{${PVE_NODE}}`,
  pveMemUsed: `pve_memory_usage_bytes{${PVE_NODE}}`,
  pveMemTotal: `pve_memory_size_bytes{${PVE_NODE}}`,
  pveUptime: `pve_uptime_seconds{${PVE_NODE}}`,
} as const

type QueryKey = keyof typeof QUERIES

/** First DNS label of an instance's host, e.g. "n03.cluster.internal:9100" → "n03". */
function hostOf(instance: string): string {
  const host = instance.replace(/:\d+$/, "").replace(/^\[|\]$/g, "")
  return /^[\d.:]+$/.test(host) ? host : host.split(".")[0]
}

/** A single scalar from an aggregation query, or null if absent. */
function scalar(samples: PromSample[] | null): number | null {
  return samples && samples.length > 0 ? samples[0].value : null
}

export async function getClusterMetrics(): Promise<ClusterSummary> {
  const keys = Object.keys(QUERIES) as QueryKey[]
  const results = await Promise.all(keys.map((key) => queryPrometheus(QUERIES[key])))
  const r = Object.fromEntries(keys.map((key, i) => [key, results[i]])) as Record<
    QueryKey,
    PromSample[] | null
  >

  const prometheusReachable = results.some((res) => res !== null)

  // Map each node_exporter instance to a node name: a `node` target label if
  // the scrape config sets one, else the kernel's nodename (works when targets
  // are scraped by IP), else the instance's hostname.
  const instanceToNode = new Map<string, string>()
  for (const s of r.nodeUname ?? []) {
    if (s.labels.instance && s.labels.nodename) {
      instanceToNode.set(s.labels.instance, s.labels.nodename.split(".")[0])
    }
  }
  const nodeOf = (labels: Record<string, string>) =>
    labels.node ||
    (labels.instance ? instanceToNode.get(labels.instance) ?? hostOf(labels.instance) : null)

  const byNode = (samples: PromSample[] | null) => {
    const map = new Map<string, PromSample>()
    for (const s of samples ?? []) {
      const node = nodeOf(s.labels)
      if (node) map.set(node, s)
    }
    return map
  }

  const up = byNode(r.nodeUp)
  const mode = byNode(r.nodeMode)
  const cpu = byNode(r.nodeCpu)
  const memUsage = byNode(r.nodeMemUsage)
  const memTotal = byNode(r.nodeMemTotal)

  const nodes: NodeMetrics[] = getClusterNodeNames().map((name) => {
    const upSample = up.get(name)
    const isUp = upSample?.value === 1
    const modeLabel = mode.get(name)?.labels.mode?.toLowerCase()

    // No `up` series at all means Prometheus isn't scraping this node (or
    // isn't reachable), so we can't tell; only a scraped-but-down target is
    // "offline". Scrape all nodes' :9100 statically, not just the Kubernetes
    // ones, so a powered-off or Slurm-mode node still has an `up` series.
    let nodeMode: NodeMode
    if (!upSample) nodeMode = "unknown"
    else if (!isUp) nodeMode = "offline"
    else if (modeLabel === "kubernetes" || modeLabel === "slurm") nodeMode = modeLabel
    else nodeMode = "online"

    return {
      name,
      mode: nodeMode,
      cpuUsage: isUp ? cpu.get(name)?.value ?? null : null,
      memoryUsage: isUp ? memUsage.get(name)?.value ?? null : null,
      memoryTotalBytes: memTotal.get(name)?.value ?? null,
    }
  })

  const controlPlaneByJob = new Map(
    (r.controlPlane ?? []).map((s) => [s.labels.job, s.value])
  )
  const controlPlane: ControlPlaneComponent[] = CONTROL_PLANE_JOBS.map(({ job, name }) => {
    const value = controlPlaneByJob.get(job)
    return {
      name,
      status: value === undefined ? "unavailable" : value >= 1 ? "up" : "down",
    }
  })

  const pods =
    r.pods && r.pods.length > 0
      ? Object.fromEntries(
          r.pods
            .filter((s) => s.labels.phase)
            .map((s) => [s.labels.phase, Math.round(s.value)])
        )
      : null

  // Proxmox hosts, keyed by pve-exporter's id label ("node/<name>").
  const pveNames = new Set<string>()
  const pveBy = (samples: PromSample[] | null) => {
    const map = new Map<string, number>()
    for (const s of samples ?? []) {
      const name = s.labels.id?.replace(/^node\//, "")
      if (!name) continue
      pveNames.add(name)
      map.set(name, s.value)
    }
    return map
  }
  const pveUp = pveBy(r.pveUp)
  const pveCpu = pveBy(r.pveCpu)
  const pveMemUsed = pveBy(r.pveMemUsed)
  const pveMemTotal = pveBy(r.pveMemTotal)
  const pveUptime = pveBy(r.pveUptime)

  const proxmox: ProxmoxHost[] = [...pveNames].sort().map((name) => ({
    name,
    up: pveUp.has(name) ? pveUp.get(name) === 1 : null,
    cpuUsage: pveCpu.get(name) ?? null,
    memoryUsedBytes: pveMemUsed.get(name) ?? null,
    memoryTotalBytes: pveMemTotal.get(name) ?? null,
    uptimeSeconds: pveUptime.get(name) ?? null,
  }))

  return {
    generatedAt: new Date().toISOString(),
    prometheusReachable,
    nodes,
    kubernetes: {
      controlPlane,
      nodesReady: scalar(r.k8sNodesReady),
      nodesTotal: scalar(r.k8sNodesTotal),
      pods,
    },
    slurm: {
      jobsRunning: scalar(r.slurmRunning),
      jobsPending: scalar(r.slurmPending),
    },
    proxmox,
  }
}
