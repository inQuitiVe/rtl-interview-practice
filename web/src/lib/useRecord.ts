import { useEffect, useState } from 'react';
import type { SessionRecord } from '../../../shared/types.ts';
import { api } from '../api.ts';

/** Loads a session's record once per id; `error` holds the server's message if the load failed. */
export function useRecord(id: string): { record: SessionRecord | null; error: string | null } {
  const [state, setState] = useState<{ record: SessionRecord | null; error: string | null }>({ record: null, error: null });
  useEffect(() => {
    let active = true; // an answer for an id the page has left must not land
    setState({ record: null, error: null });
    api.record(id).then(
      (record) => active && setState({ record, error: null }),
      (e: Error) => active && setState({ record: null, error: e.message }),
    );
    return () => {
      active = false;
    };
  }, [id]);
  return state;
}
