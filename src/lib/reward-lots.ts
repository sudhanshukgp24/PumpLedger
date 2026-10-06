import type { State, RewardEvent } from "./domain";
export function rewardLots(s: State, member: string) {
  const lots: { event: RewardEvent; remaining: number }[] = [];
  const allocations = new Map<string, { id: string; points: number }[]>();
  for (const event of s.rewards.filter((e) => e.member === member)) {
    if (
      event.kind === "earn" ||
      (event.kind === "adjust" && event.points > 0)
    ) {
      lots.push({ event, remaining: event.points });
      continue;
    }
    if (event.kind === "reverse" && event.reverses) {
      const original = s.rewards.find((e) => e.id === event.reverses);
      if (original?.kind === "redeem") {
        for (const allocation of allocations.get(original.id) ?? []) {
          const lot = lots.find((l) => l.event.id === allocation.id);
          if (lot) lot.remaining += allocation.points;
        }
        continue;
      }
      const lot = lots.find((l) => l.event.id === event.reverses);
      if (lot) lot.remaining = Math.max(0, lot.remaining + event.points);
      continue;
    }
    if (event.kind === "expire" && event.reverses) {
      const lot = lots.find((l) => l.event.id === event.reverses);
      if (lot) lot.remaining = Math.max(0, lot.remaining + event.points);
      continue;
    }
    if (event.points < 0) {
      let spend = -event.points;
      const consumed: { id: string; points: number }[] = [];
      for (const lot of lots) {
        const points = Math.min(spend, lot.remaining);
        lot.remaining -= points;
        spend -= points;
        if (points) consumed.push({ id: lot.event.id, points });
        if (!spend) break;
      }
      allocations.set(event.id, consumed);
    }
  }
  return lots;
}
