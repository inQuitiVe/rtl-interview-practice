import type { Pose } from '../lib/mascot.ts';

const line = { fill: 'none', stroke: '#16181b', strokeWidth: 1.8, strokeLinecap: 'round' } as const;

/** The sea lion of the personal site, with a gull on its head, drawn in a 64 × 64 box. Decoration only. */
export function SeaLion({ pose = 'standing' }: { pose?: Pose }) {
  const look = pose === 'thinking' ? -1.2 : 0; // thinking: the eyes look up
  return (
    <g>
      <ellipse cx="32" cy="58.5" rx="19" ry="3.6" fill="rgba(0,0,0,.2)" />
      {pose === 'pleased' ? (
        <>
          <ellipse cx="13" cy="38" rx="9" ry="4.2" fill="#3c4148" transform="rotate(48 13 38)" />
          <ellipse cx="51" cy="38" rx="9" ry="4.2" fill="#3c4148" transform="rotate(-48 51 38)" />
        </>
      ) : (
        <>
          <ellipse cx="14" cy="51" rx="9" ry="4.4" fill="#3c4148" transform="rotate(-18 14 51)" />
          <ellipse cx="50" cy="51" rx="9" ry="4.4" fill="#3c4148" transform="rotate(18 50 51)" />
        </>
      )}
      <path d="M16 55c-3-16 2-29 16-29s19 13 16 29z" fill="#4a5058" />
      <g transform={pose === 'asleep' ? 'translate(0 4) rotate(-7 32 40)' : undefined}>
        <circle cx="32" cy="25" r="13" fill="#555b64" />
        <ellipse cx="32" cy="30" rx="7.5" ry="5.4" fill="#6d747e" />
        <circle cx="32" cy="27.6" r="2" fill="#22262a" />
        {pose === 'asleep' && <path d="M24.2 22.6q2.3 2 4.6 0M35.2 22.6q2.3 2 4.6 0" {...line} />}
        {pose === 'pleased' && <path d="M24.2 23.4q2.3-3 4.6 0M35.2 23.4q2.3-3 4.6 0M29.4 31.2q2.6 2.4 5.2 0" {...line} />}
        {(pose === 'standing' || pose === 'thinking') && (
          <>
            <circle cx="26.5" cy="22.5" r="2.4" fill="#16181b" />
            <circle cx="37.5" cy="22.5" r="2.4" fill="#16181b" />
            <circle cx="27.3" cy={21.7 + look} r=".8" fill="#fff" />
            <circle cx="38.3" cy={21.7 + look} r=".8" fill="#fff" />
          </>
        )}
        <ellipse cx="32" cy="10" rx="6" ry="3.6" fill="#fbfaf6" stroke="#22262a" strokeWidth=".9" />
        {pose === 'pleased' && <path d="M29 8.4q-5-5.6-9.4-4.6q3.4 1.6 5 6.2z" fill="#fbfaf6" stroke="#22262a" strokeWidth=".9" strokeLinejoin="round" />}
        <circle cx="37.4" cy="7.4" r="2.7" fill="#fbfaf6" stroke="#22262a" strokeWidth=".9" />
        <path d="M39.9 7.2l3.4.9-3.3 1z" fill="#e39a2d" />
        <circle cx="38" cy="6.9" r=".55" fill="#22262a" />
      </g>
      {pose === 'thinking' && (
        <g className="thinking-dots" fill="#22262a">
          <circle cx="48" cy="18" r="1.5" />
          <circle cx="53" cy="14" r="2" />
          <circle cx="58.6" cy="9" r="2.6" />
        </g>
      )}
      {pose === 'asleep' && <path d="M48 17h5l-5 6h5M55 7h5.6l-5.6 6.6h5.6" fill="none" stroke="#22262a" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  );
}
