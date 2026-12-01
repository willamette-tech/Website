"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { theme } from "@/lib/theme"

interface AdventOfCodeFormProps {
  currentAocUserId: number | null
  joinCode: string | null
  /** Not yet approved: the join code is withheld until an admin approves them. */
  awaitingApproval: boolean
}

export function AdventOfCodeForm({
  currentAocUserId,
  joinCode,
  awaitingApproval,
}: AdventOfCodeFormProps) {
  const [value, setValue] = useState(currentAocUserId?.toString() ?? "")
  const [linkedId, setLinkedId] = useState(currentAocUserId)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ kind: "success" | "warning"; text: string } | null>(null)
  const router = useRouter()

  const save = async (aocUserId: string | null) => {
    setIsLoading(true)
    setError(null)
    setNotice(null)

    try {
      const response = await fetch("/api/user/advent-of-code", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aocUserId }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || "Failed to update Advent of Code account")
      }

      setLinkedId(data.aocUserId)
      setValue(data.aocUserId?.toString() ?? "")
      if (data.aocUserId === null) {
        setNotice({ kind: "success", text: "Advent of Code account unlinked." })
      } else if (data.onLeaderboard === false) {
        setNotice({
          kind: "warning",
          text:
            "Linked! We don't see you on the club leaderboard yet. Join it with the code above; it can take up to 15 minutes to show up.",
        })
      } else {
        setNotice({ kind: "success", text: "Advent of Code account linked!" })
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setIsLoading(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    save(value.trim() || null)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <ol className="list-decimal pl-5 space-y-2 text-sm text-theme-secondary">
        <li>
          Sign in at{" "}
          <a
            href="https://adventofcode.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:text-accent-hover"
          >
            adventofcode.com
          </a>
          .
        </li>
        {awaitingApproval && (
          <li>
            Join the club&apos;s private leaderboard. The join code appears here once a
            club admin approves your membership.
          </li>
        )}
        {!awaitingApproval && joinCode && (
          <li>
            Join the club&apos;s{" "}
            <a
              href="https://adventofcode.com/leaderboard/private"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:text-accent-hover"
            >
              private leaderboard
            </a>{" "}
            with the code{" "}
            <code className="px-1.5 py-0.5 rounded bg-theme-hover text-theme-primary font-mono text-xs select-all">
              {joinCode}
            </code>
            .
          </li>
        )}
        <li>
          Find your user ID on your{" "}
          <a
            href="https://adventofcode.com/settings"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:text-accent-hover"
          >
            settings page
          </a>
          . It&apos;s the number in &ldquo;(anonymous user #123456)&rdquo;. Enter it below.
        </li>
      </ol>

      <div>
        <label htmlFor="aocUserId" className={theme.label.className}>
          Advent of Code user ID
        </label>
        <input
          type="text"
          inputMode="numeric"
          id="aocUserId"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="123456"
          className={theme.input.className}
        />
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
          {error}
        </div>
      )}

      {notice && (
        <div
          className={`p-3 rounded-lg text-sm ${
            notice.kind === "success"
              ? "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400"
              : "bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-300"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="flex justify-end gap-3">
        {linkedId !== null && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => save(null)}
            className={theme.button.secondary}
          >
            Unlink
          </button>
        )}
        <button type="submit" disabled={isLoading} className={theme.button.primary}>
          {isLoading ? "Saving..." : linkedId === null ? "Link account" : "Update"}
        </button>
      </div>
    </form>
  )
}
