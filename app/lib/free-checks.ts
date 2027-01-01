// Weekly allowance of free AI food checks for users without Premium.
// Counted on the device; resets every Monday.

export const FREE_CHECKS_PER_WEEK = 5

const STORAGE_KEY = 'free_checks_usage'

function currentWeekKey(): string {
  const now = new Date()
  const monday = new Date(now)
  const day = (now.getDay() + 6) % 7 // Monday = 0
  monday.setDate(now.getDate() - day)
  return monday.toISOString().split('T')[0]
}

function read(): { week: string; used: number } {
  if (typeof window === 'undefined') return { week: currentWeekKey(), used: 0 }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && parsed.week === currentWeekKey() && typeof parsed.used === 'number') {
      return parsed
    }
  } catch {
    // ignore bad data
  }
  return { week: currentWeekKey(), used: 0 }
}

export function getFreeChecksRemaining(): number {
  return Math.max(0, FREE_CHECKS_PER_WEEK - read().used)
}

export function recordFreeCheck(): void {
  const state = read()
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ week: state.week, used: state.used + 1 }))
}
