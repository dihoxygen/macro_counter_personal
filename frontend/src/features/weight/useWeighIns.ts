import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { WeighIn } from '../../data/records';
import { useDataChanges } from '../shared/useDataChanges';

/** Every weigh-in, oldest day first, reloaded after any weigh-in change here or from another device. Null while loading. */
export function useWeighIns(): WeighIn[] | null {
  const { weighIns } = useServices();
  const changed = useDataChanges('any', 'weighIn');
  const [list, setList] = useState<WeighIn[] | null>(null);

  useEffect(() => {
    let active = true;
    void weighIns.listAll().then((all) => {
      if (active) setList(all);
    });
    return () => {
      active = false;
    };
  }, [weighIns, changed]);

  return list;
}
