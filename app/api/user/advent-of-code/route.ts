import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getActiveAocYear, isOnAocLeaderboard } from "@/lib/advent-of-code"

/**
 * Link (or unlink, with `aocUserId: null`) the signed-in member's Advent of
 * Code account. Responds with `onLeaderboard`: whether that ID is on the club's
 * private leaderboard right now (null if that can't be checked, e.g. outside
 * December). It is advisory only — the leaderboard JSON is cached for 15
 * minutes, so someone who just joined may not show up yet.
 */
export async function PATCH(request: NextRequest) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
  }

  const raw = (body as { aocUserId?: unknown })?.aocUserId
  let aocUserId: number | null
  if (raw === null || raw === undefined || raw === "") {
    aocUserId = null
  } else {
    const parsed = typeof raw === "number" ? raw : Number(String(raw).trim().replace(/^#/, ""))
    // Postgres INT4 upper bound.
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 2147483647) {
      return NextResponse.json(
        { error: "Your Advent of Code user ID is a whole number, like 123456" },
        { status: 400 }
      )
    }
    aocUserId = parsed
  }

  try {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { aocUserId },
    })
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "That Advent of Code account is already linked to another member" },
        { status: 409 }
      )
    }
    console.error("Advent of Code link error:", error)
    return NextResponse.json(
      { error: "An error occurred while linking your account" },
      { status: 500 }
    )
  }

  const year = getActiveAocYear()
  const onLeaderboard =
    aocUserId !== null && year !== null
      ? await isOnAocLeaderboard(aocUserId, year)
      : null

  return NextResponse.json({ success: true, aocUserId, onLeaderboard })
}
