import type { MouseEvent } from 'react';

// The next button appears where the last one was, so the second click of a double click must not press it.
export const once = (press: () => void) => (e: MouseEvent) => {
  if (e.detail <= 1) press();
};
