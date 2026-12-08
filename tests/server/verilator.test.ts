import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSimulation, runLint } from '../../server/sim/verilator.ts';

const opts = (rtl: string) => ({
  rtlFiles: [`tests/fixtures/sim/${rtl}`],
  tbDir: 'tests/fixtures/sim/tbdir',
  workDir: mkdtempSync(join(tmpdir(), 'sim work-')), // a space on purpose: outputs may live in spaced paths
  buildTimeoutMs: 120_000,
  runTimeoutMs: 3_000,
});

describe('runSimulation', () => {
  it('good passes and keeps the waveform', async () => {
    const r = await runSimulation(opts('good.sv'));
    expect(r.status).toBe('pass');
    expect(r.tests.length).toBe(2);
    expect(r.tests.every((t) => t.passed)).toBe(true);
    expect(r.vcdPath && existsSync(r.vcdPath)).toBeTruthy();
  });

  it('bad fails with details', async () => {
    const r = await runSimulation(opts('bad.sv'));
    expect(r.status).toBe('fail');
    expect(r.tests.find((t) => !t.passed)).toMatchObject({ expected: expect.any(String), got: expect.any(String) });
  });

  it('hang times out', async () => {
    const t0 = Date.now();
    const r = await runSimulation(opts('hang.sv'));
    expect(r.status).toBe('timeout');
    expect(Date.now() - t0).toBeLessThan(3_000 + 120_000);
  });

  it('wrong ports is a compile error with the raw log', async () => {
    const r = await runSimulation(opts('wrongports.sv'));
    expect(r.status).toBe('compile_error');
    expect(r.log).toMatch(/strt|start/);
  });
});

describe('runLint', () => {
  it('reports warnings only for the bad file', async () => {
    expect(await runLint(['tests/fixtures/sim/lintwarn.sv'], 'dummy')).not.toHaveLength(0);
    expect(await runLint(['tests/fixtures/sim/good.sv'], 'dummy')).toEqual([]);
  });
});
