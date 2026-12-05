// Node-mode colours shared by the /cluster page and the homepage widget.

import type { NodeMode } from "@/lib/cluster-metrics"

export const MODE_STYLES: Record<NodeMode, { label: string; tile: string; dot: string }> = {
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
