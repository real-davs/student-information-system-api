/** A prerequisite link: `from` requires `to`. */
export type PrerequisiteEdge = { from: string; to: string };

/**
 * Whether making `from` require `to` closes a cycle: true when `from` can
 * already be reached from `to` by following prerequisites.
 */
export const createsCycle = (edges: readonly PrerequisiteEdge[], from: string, to: string) => {
  const requires = new Map<string, string[]>();
  for (const edge of edges) {
    requires.set(edge.from, [...(requires.get(edge.from) ?? []), edge.to]);
  }

  const seen = new Set<string>();
  const queue = [to];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    if (next === from) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    queue.push(...(requires.get(next) ?? []));
  }
  return false;
};
