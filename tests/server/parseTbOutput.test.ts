import { parseTbOutput } from '../../server/sim/parseTbOutput.ts';

describe('parseTbOutput', () => {
  it('parses PASS/FAIL/DONE and ignores noise', () => {
    const r = parseTbOutput('hello\nTEST a PASS\nTEST b FAIL cycle=12 expected=0x3 got=0x2\n- Verilator: $finish at 66ps\nDONE\n');
    expect(r.done).toBe(true);
    expect(r.tests).toEqual([
      { name: 'a', passed: true },
      { name: 'b', passed: false, cycle: 12, expected: '0x3', got: '0x2' },
    ]);
  });

  it('counts a FAIL line whose details do not parse as a failure, keeping the raw details', () => {
    const r = parseTbOutput('TEST a PASS\nTEST b FAIL cycle=43 expected=resp_hit:1_for_ read got=resp_hit:0\nDONE\n');
    expect(r.tests).toEqual([
      { name: 'a', passed: true },
      { name: 'b', passed: false, expected: 'cycle=43 expected=resp_hit:1_for_ read got=resp_hit:0' },
    ]);
  });

  it('reports not done when DONE is missing', () => {
    expect(parseTbOutput('TEST a PASS\n').done).toBe(false);
  });
});
