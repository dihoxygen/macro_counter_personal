import type { ChangedType } from '../../data/changes';
import { useDataChanges } from './useDataChanges';

/** A counter that rises when another device changes these kinds of record, for effects to reload on (FR-005). */
export function useRemoteChanges(...types: ChangedType[]): number {
  return useDataChanges('remote', ...types);
}
