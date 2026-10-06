export type AuditChange = {
  op: "add" | "remove" | "replace";
  path: (string | number)[];
  before?: unknown;
  after?: unknown;
};

// Reversible changes preserve evidence without copying the entire organization
// into the audit table for every reading or notification acknowledgement.
export function auditChanges(before: unknown, after: unknown): AuditChange[] {
  const changes: AuditChange[] = [];
  function visit(old: unknown, next: unknown, path: (string | number)[]) {
    if (JSON.stringify(old) === JSON.stringify(next)) return;
    if (Array.isArray(old) && Array.isArray(next)) {
      const shared = Math.min(old.length, next.length);
      const sameRows = old
        .slice(0, shared)
        .every((row, index) =>
          row && typeof row === "object" && "id" in row
            ? row.id === next[index]?.id
            : true,
        );
      if (!sameRows) {
        changes.push({ op: "replace", path, before: old, after: next });
        return;
      }
      for (let index = 0; index < shared; index++)
        visit(old[index], next[index], [...path, index]);
      for (let index = old.length - 1; index >= next.length; index--)
        changes.push({
          op: "remove",
          path: [...path, index],
          before: old[index],
        });
      for (let index = old.length; index < next.length; index++)
        changes.push({ op: "add", path: [...path, index], after: next[index] });
      return;
    }
    if (
      old &&
      next &&
      typeof old === "object" &&
      typeof next === "object" &&
      !Array.isArray(old) &&
      !Array.isArray(next)
    ) {
      const a = old as Record<string, unknown>,
        b = next as Record<string, unknown>;
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (!(key in b))
          changes.push({ op: "remove", path: [...path, key], before: a[key] });
        else if (!(key in a))
          changes.push({ op: "add", path: [...path, key], after: b[key] });
        else visit(a[key], b[key], [...path, key]);
      }
      return;
    }
    changes.push({ op: "replace", path, before: old, after: next });
  }
  visit(before, after, []);
  return changes;
}
