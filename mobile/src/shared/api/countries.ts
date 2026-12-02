import { useQuery } from '@tanstack/react-query';

import { api } from './client';

export type CountryOption = { code: string; label: string };

export function useCountries() {
  return useQuery({
    queryKey: ['catalog', 'countries'],
    queryFn: () => api.get<CountryOption[]>('/catalog/countries/', undefined, { auth: false }),
    staleTime: Infinity,
  });
}
