/**
 * Computes the current consecutive-day streak from a set of YYYY-MM-DD dates.
 * If today is completed, counts backwards from today; otherwise starts from yesterday
 * so an active streak doesn't prematurely reset to 0 before today's check-in.
 */
export function computeCurrentStreak(completedDates: Set<string>, maxDays = 60): number {
  const toISO = (d: Date) => d.toISOString().slice(0, 10);
  const d = new Date();

  if (!completedDates.has(toISO(d))) {
    d.setDate(d.getDate() - 1);
    if (!completedDates.has(toISO(d))) return 0;
  }

  let streak = 0;
  for (let i = 0; i < maxDays; i++) {
    if (completedDates.has(toISO(d))) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Computes the longest consecutive-day streak across the provided YYYY-MM-DD dates.
 */
export function computeBestStreak(completedDates: Set<string>): number {
  if (completedDates.size === 0) return 0;
  const sorted = Array.from(completedDates).sort();
  let best = 1;
  let current = 1;

  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${sorted[i]}T00:00:00Z`).getTime();
    const diffDays = Math.round((curr - prev) / 86400000);
    if (diffDays === 1) {
      current++;
      if (current > best) best = current;
    } else if (diffDays > 1) {
      current = 1;
    }
  }
  return best;
}
