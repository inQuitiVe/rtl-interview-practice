import type { Pose } from '../lib/mascot.ts';
import { SeaLion } from './SeaLion.tsx';

/** The sea lion on its own, in one of its four poses. What it means is said in words beside it. */
export function Mascot({ pose }: { pose: Pose }) {
  return (
    <svg className={`mascot pose-${pose}`} viewBox="0 0 64 64" aria-hidden="true">
      <SeaLion pose={pose} />
    </svg>
  );
}
