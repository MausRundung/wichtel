import { useQuery } from '@tanstack/react-query';
import type { UserDto } from '@wichteln/shared';
import { api, ApiError } from './api';

export function useSession() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async (): Promise<UserDto | null> => {
      try {
        const data = await api<{ user: UserDto }>('/auth/me');
        return data.user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    retry: false,
    staleTime: 30_000,
  });
}
