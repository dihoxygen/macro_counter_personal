import { useCallback, useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import { DEFAULT_WEIGHT_UNIT } from '../../data/settingsRepository';
import type { WeightUnit } from '../../domain/weight/units';
import { useDataChanges } from '../shared/useDataChanges';

/** The unit every weight is shown in, synced across devices (FR-006). Pounds until a choice is read. */
export function useWeightUnit(): [WeightUnit, (unit: WeightUnit) => void] {
  const { settings } = useServices();
  const changed = useDataChanges('any', 'settings');
  const [unit, setUnit] = useState<WeightUnit>(DEFAULT_WEIGHT_UNIT);

  useEffect(() => {
    let active = true;
    void settings.getWeightUnit().then((stored) => {
      if (active) setUnit(stored);
    });
    return () => {
      active = false;
    };
  }, [settings, changed]);

  const choose = useCallback(
    (next: WeightUnit) => {
      setUnit(next);
      void settings.setWeightUnit(next);
    },
    [settings],
  );

  return [unit, choose];
}
