import Link from "next/link"
import type { AocRankedMember } from "@/lib/advent-of-code"

interface AdventOfCodeLeaderboardProps {
  members: AocRankedMember[]
}

const RANK_STYLES: Record<number, string> = {
  1: "bg-yellow-500/20 text-yellow-600 dark:text-yellow-400 font-bold",
  2: "bg-gray-300/30 text-gray-500 dark:text-gray-400 font-bold",
  3: "bg-amber-600/20 text-amber-700 dark:text-amber-500 font-bold",
}

/** One cell per puzzle day: gold for both stars, silver for one, empty for none. */
function DayStrip({ days }: { days: AocRankedMember["days"] }) {
  return (
    <div className="hidden sm:flex items-center gap-0.5" aria-hidden="true">
      {days.map((stars, i) => (
        <span
          key={i}
          title={`Day ${i + 1}: ${stars} ${stars === 1 ? "star" : "stars"}`}
          className={`w-2.5 h-2.5 rounded-sm ${
            stars === 2
              ? "bg-yellow-400"
              : stars === 1
                ? "bg-gray-400 dark:bg-gray-500"
                : "bg-theme-hover"
          }`}
        />
      ))}
    </div>
  )
}

export function AdventOfCodeLeaderboard({ members }: AdventOfCodeLeaderboardProps) {
  return (
    <ul className="space-y-1">
      {members.map((member) => {
        const name = member.displayName || member.aocName || "Anonymous"
        return (
          <li key={member.id}>
            <Link
              href={`/members/${member.id}`}
              className="flex items-center gap-3 rounded-lg -mx-2 px-2 py-1.5 hover:bg-theme-hover transition-colors group"
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-sm shrink-0 ${
                  RANK_STYLES[member.rank] ?? "text-theme-muted"
                }`}
              >
                {member.rank}
              </span>
              {member.image ? (
                <img src={member.image} alt={name} className="w-7 h-7 rounded-full" />
              ) : (
                <div className="w-7 h-7 text-xs rounded-full bg-accent/10 flex items-center justify-center text-accent font-medium">
                  {name[0].toUpperCase()}
                </div>
              )}
              <span className="flex-1 min-w-0 text-sm text-theme-primary group-hover:text-accent transition-colors truncate">
                {name}
              </span>
              <DayStrip days={member.days} />
              <div className="text-right shrink-0 w-20">
                <span className="text-sm font-semibold text-theme-primary">
                  {member.score.toLocaleString()} pts
                </span>
                <span className="block text-xs text-theme-muted">
                  <span className="text-yellow-500">★</span> {member.stars}
                </span>
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
