import type { Metadata } from "next"
import { theme } from "@/lib/theme"
import { getClusterMetrics } from "@/lib/cluster-metrics"
import { ClusterDashboard } from "@/components/cluster-dashboard"

export const metadata: Metadata = {
  title: "Cluster",
}

export default async function ClusterPage() {
  const initial = await getClusterMetrics()

  return (
    <div className="min-h-screen bg-theme-bg py-12">
      <div className={theme.container}>
        <div className="mb-8">
          <h1 className={`text-3xl ${theme.text.heading}`}>Cluster</h1>
          <p className={`mt-2 ${theme.text.muted}`}>
            Live status of the club&apos;s compute cluster. Nodes switch between Kubernetes and
            Slurm depending on what they&apos;re being used for.
          </p>
        </div>
        <ClusterDashboard initial={initial} />
      </div>
    </div>
  )
}
