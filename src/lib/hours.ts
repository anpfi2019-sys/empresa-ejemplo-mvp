// Hours deduplication: a worker can have several HoursLog rows for the same
// month (Excel, PDF, manual). They must NOT be summed. Pick exactly one per
// worker+month+year by priority:
//   1. validated + excel_hours
//   2. validated + hours_pdf
//   3. validated + manual
//   4. pending (only if no validated exists)
//   5. inconsistentPeriod rows lose to any other row of the same status

export interface HoursLogLike {
  workerId: string | null
  detectedWorkerName?: string | null
  month: number
  year: number
  totalHours: number | null
  status: string
  sourceType: string
  inconsistentPeriod?: boolean
}

function scoreLog(h: HoursLogLike): number {
  const statusBase = h.status === 'validated' ? 1000 : h.status === 'pending' ? 100 : 10
  const src = h.sourceType === 'excel_hours' ? 3 : h.sourceType === 'hours_pdf' ? 2 : h.sourceType === 'manual' ? 1 : 0
  return statusBase + src - (h.inconsistentPeriod ? 5 : 0)
}

function keyOf(h: HoursLogLike): string {
  const w = h.workerId ?? `name:${(h.detectedWorkerName ?? '').toUpperCase()}`
  return `${w}-${h.month}-${h.year}`
}

/** Returns one HoursLog per worker+month+year (the highest-priority record). Excludes 'ignored'. */
export function dedupeHoursLogs<T extends HoursLogLike>(logs: T[]): T[] {
  const best = new Map<string, T>()
  for (const h of logs) {
    if (h.status === 'ignored') continue
    const key = keyOf(h)
    const cur = best.get(key)
    if (!cur || scoreLog(h) > scoreLog(cur)) best.set(key, h)
  }
  return [...best.values()]
}

/** Sum of deduplicated hours (no over-counting). */
export function sumHours(logs: HoursLogLike[]): number {
  return dedupeHoursLogs(logs).reduce((s, h) => s + (h.totalHours ?? 0), 0)
}
