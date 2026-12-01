import { createsCycle } from './requisite-graph.js';

describe('createsCycle', () => {
  it('finds a direct cycle', () => {
    expect(createsCycle([{ from: 'b', to: 'a' }], 'a', 'b')).toBe(true);
  });

  it('finds a cycle through other subjects', () => {
    const edges = [
      { from: 'c', to: 'b' },
      { from: 'b', to: 'a' },
    ];
    expect(createsCycle(edges, 'a', 'c')).toBe(true);
  });

  it('allows a chain and shared prerequisites', () => {
    const edges = [
      { from: 'b', to: 'a' },
      { from: 'c', to: 'a' },
    ];
    expect(createsCycle(edges, 'c', 'b')).toBe(false);
    expect(createsCycle(edges, 'd', 'c')).toBe(false);
  });

  it('ends on a cycle that is already there', () => {
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ];
    expect(createsCycle(edges, 'x', 'a')).toBe(false);
  });
});
