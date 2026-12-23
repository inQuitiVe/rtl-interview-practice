/** How a failed run went, in counts. One without a failing test ended before the testbench was done. */
export function failedRunText(failed: number, total: number): string {
  if (failed > 0) return `${failed} of ${total} failed`;
  return total > 0 ? `Stopped early after ${total} passed test${total === 1 ? '' : 's'}` : 'No results';
}
