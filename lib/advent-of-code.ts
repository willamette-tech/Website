// Advent of Code integration.
//
// AoC has no OAuth or public API for third parties. The supported way to build
// a club leaderboard is a *private leaderboard*: members join it on
// adventofcode.com with a join code, and its standings are available as JSON to
// anyone who is a member of it. We fetch that JSON with one member's session
// cookie (AOC_SESSION) and match its entries to site users by the numeric AoC
// user ID each member links on their profile.
//
// AoC asks automated clients not to fetch a private leaderboard more than once
// every 15 minutes, so the response is cached for that long.

import { prisma } from "@/lib/prisma"

/** AoC's own cache guidance for private leaderboard JSON. */
const LEADERBOARD_CACHE_SECONDS = 15 * 60

/** Puzzles unlock at midnight US Eastern; AoC uses a fixed UTC-5 offset. */
const AOC_UTC_OFFSET_HOURS = -5

export interface AocConfig {
  leaderboardId: string
  session: string
  joinCode: string | null
}

/** Null when the integration is not configured; the feature then hides itself. */
export function getAocConfig(): AocConfig | null {
  const leaderboardId = process.env.AOC_LEADERBOARD_ID?.trim()
  const session = process.env.AOC_SESSION?.trim()
  if (!leaderboardId || !session) return null
  return {
    leaderboardId,
    session,
    joinCode: process.env.AOC_JOIN_CODE?.trim() || null,
  }
}

/** The current date as AoC sees it (US Eastern, no DST). */
function aocNow(now: Date) {
  return new Date(now.getTime() + AOC_UTC_OFFSET_HOURS * 60 * 60 * 1000)
}

/**
 * The AoC event year if Advent of Code is running right now, else null.
 *
 * The season is all of December, AoC time: puzzles unlock from December 1, and
 * the event stays open (and its leaderboards keep moving) for the rest of the
 * month after the last puzzle. Set AOC_PREVIEW=true to force the leaderboard on
 * outside December, e.g. for testing; it then shows the most recent event.
 */
export function getActiveAocYear(now: Date = new Date()): number | null {
  const aoc = aocNow(now)
  const year = aoc.getUTCFullYear()
  if (aoc.getUTCMonth() === 11) return year
  if (process.env.AOC_PREVIEW === "true") return year - 1
  return null
}

/** Number of puzzle days in an event: 25 through 2024, 12 from 2025 on. */
export function puzzleDaysFor(year: number): number {
  return year >= 2025 ? 12 : 25
}

// Shape of https://adventofcode.com/{year}/leaderboard/private/view/{id}.json
interface AocStarInfo {
  get_star_ts: number
}

interface AocMember {
  id: number
  name: string | null
  stars: number
  local_score: number
  last_star_ts: number
  completion_day_level: Record<string, Partial<Record<"1" | "2", AocStarInfo>>>
}

interface AocLeaderboardResponse {
  event: string
  members: Record<string, AocMember>
  num_days?: number
}

export interface AocLeaderboard {
  year: number
  numDays: number
  members: Map<number, AocMember>
}

/**
 * Fetch a private leaderboard. Returns null on any failure (bad or expired
 * session cookie, wrong leaderboard ID, network error), so the homepage never
 * breaks because AoC is unreachable.
 */
export async function fetchAocLeaderboard(
  year: number
): Promise<AocLeaderboard | null> {
  const config = getAocConfig()
  if (!config) return null

  const url = `https://adventofcode.com/${year}/leaderboard/private/view/${encodeURIComponent(
    config.leaderboardId
  )}.json`

  try {
    const response = await fetch(url, {
      headers: {
        Cookie: `session=${config.session}`,
        // AoC asks automated requests to identify themselves; set
        // AOC_USER_AGENT to include a contact (e.g. the club's repo URL).
        "User-Agent":
          process.env.AOC_USER_AGENT?.trim() || "tech-club-website aoc-leaderboard",
      },
      // An expired cookie redirects to the login page; don't follow it.
      redirect: "manual",
      next: { revalidate: LEADERBOARD_CACHE_SECONDS },
    })

    if (!response.ok) {
      console.error(`Advent of Code leaderboard fetch failed: ${response.status}`)
      return null
    }

    const data: AocLeaderboardResponse = await response.json()
    const members = new Map<number, AocMember>()
    for (const member of Object.values(data.members ?? {})) {
      members.set(member.id, member)
    }

    return {
      year,
      numDays: data.num_days ?? puzzleDaysFor(year),
      members,
    }
  } catch (error) {
    console.error("Advent of Code leaderboard fetch error:", error)
    return null
  }
}

/** Stars earned per day: 0, 1 or 2. Index 0 is day 1. */
export type DayStars = (0 | 1 | 2)[]

export interface AocRankedMember {
  rank: number
  id: string
  displayName: string | null
  image: string | null
  aocName: string | null
  score: number
  stars: number
  days: DayStars
}

export interface AocStandings {
  year: number
  numDays: number
  members: AocRankedMember[]
  /** Linked members who aren't on the club leaderboard (yet). */
  notJoinedCount: number
}

/**
 * Club members who linked their AoC account, ranked by their score on the
 * club's private leaderboard. Only approved members (and admins) are listed,
 * matching the GitHub activity graph. Null if the leaderboard is unavailable.
 */
export async function getAocStandings(
  year: number,
  limit?: number
): Promise<AocStandings | null> {
  const [leaderboard, users] = await Promise.all([
    fetchAocLeaderboard(year),
    prisma.user.findMany({
      where: {
        aocUserId: { not: null },
        OR: [{ isAdmin: true }, { isApproved: true }],
      },
      select: {
        id: true,
        displayName: true,
        name: true,
        image: true,
        aocUserId: true,
      },
    }),
  ])
  if (!leaderboard) return null

  let notJoinedCount = 0
  const rows = users.flatMap((user) => {
    const member = leaderboard.members.get(user.aocUserId!)
    if (!member) {
      notJoinedCount++
      return []
    }

    const days: DayStars = Array.from({ length: leaderboard.numDays }, (_, i) => {
      const day = member.completion_day_level?.[String(i + 1)]
      return day?.["2"] ? 2 : day?.["1"] ? 1 : 0
    })

    return [
      {
        id: user.id,
        displayName: user.displayName || user.name,
        image: user.image,
        aocName: member.name,
        score: member.local_score,
        stars: member.stars,
        days,
        lastStarTs: member.last_star_ts,
      },
    ]
  })

  // Highest score first; on a tie, whoever got their last star earlier.
  rows.sort(
    (a, b) =>
      b.score - a.score ||
      b.stars - a.stars ||
      (a.lastStarTs || Infinity) - (b.lastStarTs || Infinity)
  )

  // Competition ranks: equal scores share a rank.
  let rank = 0
  const ranked: AocRankedMember[] = rows.map((row, index) => {
    if (index === 0 || row.score !== rows[index - 1].score) rank = index + 1
    return {
      rank,
      id: row.id,
      displayName: row.displayName,
      image: row.image,
      aocName: row.aocName,
      score: row.score,
      stars: row.stars,
      days: row.days,
    }
  })

  return {
    year: leaderboard.year,
    numDays: leaderboard.numDays,
    members: limit === undefined ? ranked : ranked.slice(0, limit),
    notJoinedCount,
  }
}

/** Whether an AoC user ID appears on the club leaderboard for `year`. */
export async function isOnAocLeaderboard(
  aocUserId: number,
  year: number
): Promise<boolean | null> {
  const leaderboard = await fetchAocLeaderboard(year)
  if (!leaderboard) return null
  return leaderboard.members.has(aocUserId)
}
