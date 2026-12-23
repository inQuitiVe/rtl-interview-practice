import { Fragment } from 'react';
import type { CompanyRef } from '../../../shared/types.ts';

/** Company names in a row; hovering one shows where the report came from. */
export function Companies({ companies }: { companies: CompanyRef[] }) {
  return (
    <>
      {companies.map((c, i) => (
        <Fragment key={c.name}>
          {i > 0 && ', '}
          <span title={c.note ? `${c.source} — ${c.note}` : c.source}>{c.name}</span>
        </Fragment>
      ))}
    </>
  );
}
