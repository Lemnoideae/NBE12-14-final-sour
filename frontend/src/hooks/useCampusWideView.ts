import { useCallback, useState } from 'react';
import { createCampusWideViewStore } from '../utils/campusWideView';

const defaultStore = createCampusWideViewStore();
export function useCampusWideView(store = defaultStore) {
  const [wide, setValue] = useState(() => store.load());
  const setWide = useCallback((value: boolean) => {
    setValue(value);
    store.save(value);
  }, [store]);
  return { wide, setWide };
}
