import { describe, expect, it } from 'vitest';

import { describeSubject, findSourceLine } from './likec4SourceLine';

const source = `model {
  orders = context 'orders module' {
    Handler = component 'Handler'
  }
  billing = context 'billing module' {
    Port = component 'Port'
  }
  Handler -> Port 'first()'
  orders.Handler -[async]-> billing.Port 'second()'
}
views {
  dynamic view flow {
    Handler -> Port 'first()'
  }
}`;

describe('findSourceLine', () => {
  it('finds where an element is declared, by the last part of its name', () => {
    expect(findSourceLine(source, { kind: 'element', fqn: 'billing.Port' })).toBe(6);
  });

  it('finds the first relationship between two elements', () => {
    expect(
      findSourceLine(source, {
        kind: 'relationship',
        source: 'orders.Handler',
        target: 'billing.Port',
      }),
    ).toBe(8);
  });

  it('prefers the relationship whose label matches, including kinds and full names', () => {
    expect(
      findSourceLine(source, {
        kind: 'relationship',
        source: 'orders.Handler',
        target: 'billing.Port',
        label: 'second()',
      }),
    ).toBe(9);
  });

  it('returns null when nothing matches', () => {
    expect(findSourceLine(source, { kind: 'element', fqn: 'Missing' })).toBeNull();
    expect(
      findSourceLine(source, { kind: 'relationship', source: 'Port', target: 'Handler' }),
    ).toBeNull();
  });
});

describe('describeSubject', () => {
  it('writes elements by name and relationships in LikeC4 notation', () => {
    expect(describeSubject({ kind: 'element', fqn: 'a.B' })).toBe('B');
    expect(
      describeSubject({ kind: 'relationship', source: 'a.B', target: 'C', label: 'calls' }),
    ).toBe("B -> C 'calls'");
  });
});
