import { useQuery } from '@tanstack/react-query';
import type { GroupCard, GroupDetail, ParticipantDto } from '@wichteln/shared';
import { api } from './api';

export function useGroups(enabled = true) {
  return useQuery({
    queryKey: ['groups'],
    queryFn: () => api<GroupCard[]>('/me/groups'),
    enabled,
  });
}

export function useGroup(gid?: string) {
  return useQuery({
    queryKey: ['group', gid],
    queryFn: () => api<GroupDetail>(`/groups/${gid}`),
    enabled: Boolean(gid),
    retry: false,
  });
}

export function useParticipants(gid?: string, enabled = true) {
  return useQuery({
    queryKey: ['participants', gid],
    queryFn: () => api<ParticipantDto[]>(`/groups/${gid}/participants`),
    enabled: Boolean(gid) && enabled,
    retry: false,
  });
}
