import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Plus, X } from '@phosphor-icons/react';
import { toast } from 'sonner';
import type { DrawValidation, ExclusionDto } from '@wichteln/shared';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { EmptyState } from '@/components/common/empty-state';
import { ThemeToggle } from '@/components/common/theme';
import { api, errorMessage } from '@/lib/api';
import { useGroup, useParticipants } from '@/lib/queries';

export function ExclusionsPage() {
  const { gid } = useParams();
  const queryClient = useQueryClient();
  const group = useGroup(gid);
  const isOrganizer = group.data?.me.role === 'ORGANIZER';
  const people = useParticipants(gid, Boolean(isOrganizer));
  const open = group.data?.status === 'OPEN';

  const exclusions = useQuery({
    queryKey: ['exclusions', gid],
    queryFn: () => api<ExclusionDto[]>(`/groups/${gid}/exclusions`),
    enabled: Boolean(isOrganizer),
  });
  const validation = useQuery({
    queryKey: ['draw-validation', gid],
    queryFn: () => api<DrawValidation>(`/groups/${gid}/draw/validate`, { method: 'POST' }),
    enabled: Boolean(isOrganizer) && open,
    retry: false,
  });

  const [giver, setGiver] = useState('');
  const [receiver, setReceiver] = useState('');
  const [mutual, setMutual] = useState(true);
  const invalidate = () => queryClient.invalidateQueries();

  const add = useMutation({
    mutationFn: () =>
      api(`/groups/${gid}/exclusions`, {
        method: 'POST',
        body: {
          giverParticipantId: giver,
          receiverParticipantId: receiver,
          mutual,
        },
      }),
    onSuccess: async () => {
      setGiver('');
      setReceiver('');
      toast.success('Ausschließung gespeichert.');
      await invalidate();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (exclusionId: string) =>
      api(`/groups/${gid}/exclusions/${exclusionId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success('Entfernt.');
      await invalidate();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (group.isLoading) {
    return <Skeleton className="h-40 w-full rounded-2xl bg-secondary" />;
  }
  if (!group.data) return <EmptyState title="Gruppe nicht gefunden" />;
  if (!isOrganizer) return <Navigate to={`/g/${gid}`} replace />;

  const roster = people.data ?? [];
  const check = validation.data;
  const blocked = check?.problems[0]?.message;

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="flex items-center justify-between">
        <Link
          to={`/g/${gid}`}
          className="inline-flex items-center gap-1.5 text-xs text-faint transition-colors hover:text-muted-foreground"
        >
          <ArrowLeft size={14} weight="duotone" /> Zurück
        </Link>
        <ThemeToggle />
      </div>
      <h1 className="mt-6 text-[30px] font-medium tracking-tight">Ausschließen</h1>

      {open && check && (
        <p className={`mt-3 text-xs ${blocked ? 'text-accent-yellow' : 'text-accent-green'}`}>
          {blocked ?? 'Auslosung möglich.'}
        </p>
      )}

      {open && (
        <section className="mt-10 border-t border-border pt-6">
          <div className="space-y-3">
            <Select value={giver || undefined} onValueChange={setGiver}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Wer" />
              </SelectTrigger>
              <SelectContent>
                {roster.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={receiver || undefined} onValueChange={setReceiver}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Zieht nicht" />
              </SelectTrigger>
              <SelectContent>
                {roster.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-center justify-between gap-3 py-1">
              <span className="text-xs text-muted-foreground">Auch andersherum</span>
              <Switch checked={mutual} onCheckedChange={setMutual} aria-label="Beidseitig" />
            </div>
            <Button
              className="w-full"
              disabled={add.isPending || !giver || !receiver || giver === receiver}
              onClick={() => {
                if (!giver || !receiver || giver === receiver) {
                  toast.error('Zwei verschiedene Personen wählen.');
                  return;
                }
                add.mutate();
              }}
            >
              <Plus size={18} weight="duotone" className="text-accent-pink" />
              Hinzufügen
            </Button>
          </div>
        </section>
      )}

      {exclusions.data && exclusions.data.length > 0 ? (
        <div className="mt-10 border-t border-border">
          {exclusions.data.map((exclusion) => (
            <div
              key={exclusion.id}
              className="flex items-center gap-3 border-b border-border py-3.5"
            >
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                {exclusion.giver.displayName}
                <ArrowRight className="mx-1.5 inline size-3.5 text-faint" weight="duotone" />
                {exclusion.receiver.displayName}
              </span>
              {open && (
                <Button
                  variant="ghost"
                  size="icon"
                  title="Entfernen"
                  onClick={() => remove.mutate(exclusion.id)}
                >
                  <X size={16} weight="duotone" className="text-faint" />
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState title="Keine Ausschließungen." className="py-8" />
      )}
    </div>
  );
}
