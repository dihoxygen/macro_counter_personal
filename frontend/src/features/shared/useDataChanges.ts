import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { ChangedType, ChangeSource } from '../../data/changes';

/**
 * A counter that rises when these kinds of record change, for effects to reload on. `remote` counts only changes from
 * another device (screens that refresh after their own writes); `any` also counts this device's writes (feature 008).
 */
export function useDataChanges(scope: 'remote' | 'any', ...types: ChangedType[]): number {
  const { changes } = useServices();
  const [count, setCount] = useState(0);
  const watched = types.join();

  useEffect(
    () =>
      changes.subscribe((changed, source: ChangeSource) => {
        if (scope === 'remote' && source !== 'remote') return;
        if (watched.split(',').some((type) => changed.has(type as ChangedType))) setCount((c) => c + 1);
      }),
    [changes, watched, scope],
  );

  return count;
}
