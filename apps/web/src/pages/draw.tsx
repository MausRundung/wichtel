import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, DiceFive } from '@phosphor-icons/react';
import { toast } from 'sonner';
import type {
  DrawResetResult,
  DrawRunResult,
  DrawSummary,
  DrawValidation,
} from '@wichteln/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState } from '@/components/common/empty-state';
import { ThemeToggle } from '@/components/common/theme';
import { api, errorMessage } from '@/lib/api';
import { useGroup } from '@/lib/queries';

export function DrawPage() {
  const { gid } = useParams();
  const queryClient = useQueryClient();
  const group = useGroup(gid);
  const isOrganizer = group.data?.me.role === 'ORGANIZER';

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetReason, setResetReason] = useState('');
  const [force, setForce] = useState(false);

  const validation = useQuery({
    queryKey: ['draw-validation', gid],
    queryFn: () => api<DrawValidation>(`/groups/${gid}/draw/validate`, { method: 'POST' }),
    enabled: Boolean(isOrganizer) && group.data?.status === 'OPEN',
    retry: false,
  });

  const summary = useQuery({
    queryKey: ['draw-summary', gid],
    queryFn: () => api<DrawSummary>(`/groups/${gid}/draw`),
    enabled: Boolean(isOrganizer) && group.data?.status === 'DRAWN',
  });

  const run = useMutation({
    mutationFn: () =>
      api<DrawRunResult>(`/groups/${gid}/draw`, { method: 'POST', body: { confirm: true } }),
    onSuccess: async (result) => {
      setConfirmOpen(false);
      toast.success(`${result.participantCount} Personen ausgelost.`);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const reset = useMutation({
    mutationFn: () =>
      api<DrawResetResult>(`/groups/${gid}/draw/reset`, {
        method: 'POST',
        body: { confirm: 'RESET', reason: resetReason || 'Neu auslosen', force },
      }),
    onSuccess: async () => {
      setResetOpen(false);
      setResetReason('');
      setForce(false);
      toast.success('Zurückgesetzt.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (group.isLoading) {
    return <Skeleton className="h-40 w-full rounded-2xl bg-secondary" />;
  }
  if (!group.data) return <EmptyState title="Gruppe nicht gefunden" />;
  if (!isOrganizer) return <Navigate to={`/g/${gid}`} replace />;

  const status = group.data.status;
  const check = validation.data;
  const revealed = summary.data?.revealedCount ?? 0;
  const hint = !check
    ? 'Wird geprüft …'
    : check.ok
      ? 'Bereit.'
      : check.unclaimed.length > 0
        ? `Warten auf ${check.unclaimed.length} ${check.unclaimed.length === 1 ? 'Person' : 'Personen'}.`
        : (check.problems[0]?.message ?? 'Noch nicht bereit.');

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
      <h1 className="mt-6 text-[30px] font-medium tracking-tight">Auslosung</h1>

      {status === 'OPEN' && (
        <section className="mt-10 border-t border-border pt-6">
          <p className={`text-sm ${check?.ok ? 'text-accent-green' : 'text-accent-yellow'}`}>{hint}</p>
          {check?.warnings.map((warning) => (
            <p key={warning.code} className="mt-2 text-xs text-faint">
              {warning.message}
            </p>
          ))}
          <Button
            className="mt-6 w-full"
            disabled={!check?.ok || run.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            <DiceFive size={20} weight="duotone" className="text-accent-green" />
            Auslosen
          </Button>
        </section>
      )}

      {status === 'DRAWN' && (
        <section className="mt-10 border-t border-border pt-6">
          <p className="text-sm text-faint">Alle Zuweisungen sind raus.</p>
          <Button variant="secondary" className="mt-6 w-full" onClick={() => setResetOpen(true)}>
            Neu losen
          </Button>
        </section>
      )}

      {status !== 'OPEN' && status !== 'DRAWN' && (
        <p className="mt-10 text-sm text-faint">In diesem Status gibt es nichts zu losen.</p>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Jetzt auslosen?"
        description={`${check?.counts.participants ?? 0} Personen. Danach ist alles fix.`}
        confirmLabel="Auslosen"
        busy={run.isPending}
        onConfirm={() => run.mutate()}
      />

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Wirklich neu losen?</DialogTitle>
            <DialogDescription>Alle Zuweisungen werden ungültig.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reset-reason">Grund</Label>
              <Input
                id="reset-reason"
                value={resetReason}
                onChange={(event) => setResetReason(event.target.value)}
                placeholder="z. B. Person fehlt"
                maxLength={300}
              />
            </div>
            {revealed > 0 && (
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="reset-force" className="font-normal text-muted-foreground">
                  Trotzdem zurücksetzen.
                </Label>
                <Switch id="reset-force" checked={force} onCheckedChange={setForce} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>
              Abbrechen
            </Button>
            <Button
              variant="destructive"
              onClick={() => reset.mutate()}
              disabled={reset.isPending || (revealed > 0 && !force)}
            >
              {reset.isPending ? 'Zurücksetzen …' : 'Neu losen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
