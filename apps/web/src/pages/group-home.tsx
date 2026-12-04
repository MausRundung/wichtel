import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowsClockwise,
  CheckCircle,
  Clock,
  DiceFive,
  DotsThree,
  EnvelopeSimple,
  Pause,
  PencilSimple,
  Play,
  Plus,
  StopCircle,
  Trash,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import type {
  AddParticipantResult,
  DrawValidation,
  GroupDetail,
  MyAssignment,
  ParticipantDto,
  RotateLinkResult,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { CopyButton } from '@/components/common/copy-button';
import { EmptyState } from '@/components/common/empty-state';
import { MatchCard } from '@/components/common/match-card';
import { ThemeToggle } from '@/components/common/theme';
import { WishlistEditor } from '@/components/common/wishlist-editor';
import { api, errorMessage } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useGroup, useParticipants } from '@/lib/queries';

const DAY = 24 * 60 * 60 * 1000;

export function GroupHomePage() {
  const { gid } = useParams();
  const group = useGroup(gid);

  if (group.isLoading) {
    return (
      <div className="mx-auto w-full max-w-md space-y-4">
        <Skeleton className="h-4 w-24 bg-secondary" />
        <Skeleton className="h-10 w-56 bg-secondary" />
        <Skeleton className="h-40 w-full rounded-2xl bg-secondary" />
      </div>
    );
  }

  if (group.error || !group.data) {
    return (
      <EmptyState
        title="Gruppe nicht gefunden"
        description="Vielleicht ist der Link falsch oder du bist nicht mehr Teil der Gruppe."
        action={
          <Button asChild variant="secondary">
            <Link to="/">Zur Startseite</Link>
          </Button>
        }
      />
    );
  }

  return (
    <GroupHomeBody key={`${group.data.id}-${group.data.me.participantId}`} group={group.data} />
  );
}

function GroupHomeBody({ group }: { group: GroupDetail }) {
  const queryClient = useQueryClient();
  const isOrganizer = group.me.role === 'ORGANIZER';
  const roster = useParticipants(group.id);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const assignment = useQuery({
    queryKey: ['assignment', group.id],
    queryFn: () => api<MyAssignment>(`/groups/${group.id}/my-assignment`),
    enabled: group.status === 'DRAWN' || group.status === 'ARCHIVED',
  });
  const receiverId =
    assignment.data?.state === 'REVEALED' ? assignment.data.receiver.id : undefined;
  const [adding, setAdding] = useState(false);
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const addEmailRef = useRef<HTMLInputElement>(null);
  const [newLink, setNewLink] = useState<{ name: string; url: string } | null>(null);
  const [linkDialog, setLinkDialog] = useState<{ title: string; url: string } | null>(null);
  const [renameTarget, setRenameTarget] = useState<ParticipantDto | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [emailTarget, setEmailTarget] = useState<ParticipantDto | null>(null);
  const [emailValue, setEmailValue] = useState('');
  const [removeTarget, setRemoveTarget] = useState<ParticipantDto | null>(null);
  const [cancelArmedAt, setCancelArmedAt] = useState<number | null>(null);
  const [cancelWait, setCancelWait] = useState(0);

  useEffect(() => {
    if (!cancelArmedAt) {
      setCancelWait(0);
      return;
    }
    const update = () => {
      const elapsed = Date.now() - cancelArmedAt;
      if (elapsed >= 10_000) {
        setCancelArmedAt(null);
        setCancelWait(0);
        return;
      }
      setCancelWait(Math.max(0, Math.ceil((3_000 - elapsed) / 1000)));
    };
    update();
    const timer = setInterval(update, 200);
    return () => clearInterval(timer);
  }, [cancelArmedAt]);

  const saveWishlist = useMutation({
    mutationFn: (items: string[]) =>
      api(`/groups/${group.id}/my-wishlist`, { method: 'PUT', body: { items } }),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const toggleJoin = useMutation({
    mutationFn: (enabled: boolean) =>
      api(`/groups/${group.id}/join`, { method: 'PATCH', body: { enabled } }),
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const regenerate = useMutation({
    mutationFn: () =>
      api<{ url: string }>(`/groups/${group.id}/join/regenerate`, { method: 'POST' }),
    onSuccess: async () => {
      setConfirmRegenerate(false);
      toast.success('Neuer Einladungscode.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const addPerson = useMutation({
    mutationFn: () =>
      api<AddParticipantResult>(`/groups/${group.id}/participants`, {
        method: 'POST',
        body: { displayName: addName, email: addEmail.trim() || undefined },
      }),
    onSuccess: async (result) => {
      setAdding(false);
      setAddName('');
      setAddEmail('');
      if (result.accessUrl) {
        setNewLink({ name: result.participant.displayName, url: result.accessUrl });
      } else {
        setNewLink(null);
        toast.success('Person hinzugefügt.');
      }
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const rotate = useMutation({
    mutationFn: (participantId: string) =>
      api<RotateLinkResult>(`/groups/${group.id}/participants/${participantId}/rotate-link`, {
        method: 'POST',
      }),
    onSuccess: async (result) => {
      if (result.url) {
        setLinkDialog({ title: 'Neuer Link', url: result.url });
      } else {
        toast.success('Neuer Link per E-Mail verschickt.');
      }
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const rename = useMutation({
    mutationFn: () =>
      api(`/groups/${group.id}/participants/${renameTarget?.id}`, {
        method: 'PATCH',
        body: { displayName: renameValue },
      }),
    onSuccess: async () => {
      setRenameTarget(null);
      toast.success('Umbenannt.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const updateEmail = useMutation({
    mutationFn: ({ participantId, email }: { participantId: string; email: string | null }) =>
      api(`/groups/${group.id}/participants/${participantId}`, {
        method: 'PATCH',
        body: { email },
      }),
    onSuccess: async (_result, variables) => {
      setEmailTarget(null);
      toast.success(variables.email ? 'E-Mail gespeichert.' : 'E-Mail entfernt.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (participantId: string) =>
      api(`/groups/${group.id}/participants/${participantId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setRemoveTarget(null);
      toast.success('Entfernt.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const cancelGroup = useMutation({
    mutationFn: () =>
      api(`/groups/${group.id}/status`, {
        method: 'POST',
        body: { status: 'CANCELLED', confirm: 'CANCEL' },
      }),
    onSuccess: async () => {
      setCancelArmedAt(null);
      toast.success('Gruppe abgebrochen.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      setCancelArmedAt(null);
      toast.error(errorMessage(error));
    },
  });

  const joinLink = group.joinLink;
  const showInvite = isOrganizer && group.status === 'OPEN' && joinLink;
  const cancelLabel = !cancelArmedAt
    ? 'Gruppe abbrechen'
    : cancelWait > 0
      ? `Warte ${cancelWait} s`
      : 'Wirklich abbrechen?';
  const canAddPeople = isOrganizer && group.status === 'OPEN';
  const groupOpen = group.status === 'OPEN';
  const canRotateLinks = groupOpen || group.status === 'DRAWN';

  function toggleAdd() {
    if (adding) {
      setAdding(false);
      setAddName('');
      setAddEmail('');
      setNewLink(null);
      return;
    }
    setNewLink(null);
    setAdding(true);
  }

  const addContent =
    canAddPeople && (adding || newLink) ? (
      <div className="mb-4 space-y-2">
        {adding && (
          <form
            className="space-y-2 animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none"
            onSubmit={(event) => {
              event.preventDefault();
              if (!addName.trim() || addPerson.isPending) return;
              addPerson.mutate();
            }}
          >
            <Input
              value={addName}
              onChange={(event) => setAddName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && addName.trim()) {
                  event.preventDefault();
                  addEmailRef.current?.focus();
                }
              }}
              placeholder="Name"
              aria-label="Neue Person"
              autoFocus
              maxLength={80}
            />
            {addName.trim() && (
              <Input
                ref={addEmailRef}
                type="email"
                value={addEmail}
                onChange={(event) => setAddEmail(event.target.value)}
                placeholder="E-Mail"
                aria-label="E-Mail der neuen Person"
                className="animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none"
              />
            )}
            {addName.trim() && (
              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={addPerson.isPending}>
                  {addPerson.isPending ? 'Anlegen …' : 'Hinzufügen'}
                </Button>
              </div>
            )}
          </form>
        )}
        {newLink && (
          <div className="space-y-2 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
            <p className="text-xs text-faint">Link für {newLink.name}</p>
            <Input
              readOnly
              value={newLink.url}
              onFocus={(event) => event.currentTarget.select()}
            />
            <CopyButton
              value={newLink.url}
              label="Link kopieren"
              className="self-start"
            />
          </div>
        )}
      </div>
    ) : undefined;

  return (
    <div className="mx-auto w-full max-w-md">
      <header>
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="min-w-0 max-w-[70%] truncate text-xs font-medium uppercase tracking-[0.22em] text-faint transition-colors hover:text-muted-foreground"
          >
            {group.name}
          </Link>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            {isOrganizer && ['OPEN', 'DRAWN'].includes(group.status) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Menü">
                  <DotsThree size={22} weight="duotone" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {group.status === 'DRAWN' && (
                  <>
                    <DropdownMenuItem asChild>
                      <Link to={`/g/${group.id}/draw`}>
                        <DiceFive size={18} weight="duotone" className="text-accent-green" />
                        Auslosung
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                {group.status === 'OPEN' && joinLink && (
                  <>
                    <DropdownMenuItem onSelect={() => toggleJoin.mutate(!joinLink.enabled)}>
                      {joinLink.enabled ? (
                        <Pause size={18} weight="duotone" className="text-accent-yellow" />
                      ) : (
                        <Play size={18} weight="duotone" className="text-accent-green" />
                      )}
                      {joinLink.enabled ? 'Einladung pausieren' : 'Einladung aktivieren'}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setConfirmRegenerate(true)}>
                      <ArrowsClockwise
                        size={18}
                        weight="duotone"
                        className="text-accent-pink"
                      />
                      Neuer Code
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={(event) => {
                    if (!cancelArmedAt || cancelWait > 0) {
                      event.preventDefault();
                      if (!cancelArmedAt) setCancelArmedAt(Date.now());
                      return;
                    }
                    cancelGroup.mutate();
                  }}
                  className={cancelWait > 0 ? 'opacity-60' : undefined}
                >
                  <StopCircle size={18} weight="duotone" />
                  {cancelLabel}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            )}
          </div>
        </div>

        {showInvite && joinLink && (
          <div className="mt-5 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <CopyButton
                value={joinLink.code}
                label={joinLink.code}
                variant="ghost"
                size="sm"
                className="font-mono tracking-[0.25em] text-accent-blue"
              />
              <CopyButton
                value={joinLink.url}
                label="Link"
                variant="ghost"
                size="sm"
                className="text-faint"
              />
            </div>
            {!joinLink.enabled && <span className="text-xs text-accent-yellow">Pausiert</span>}
          </div>
        )}
      </header>

      {group.status === 'CANCELLED' ? (
        <p className="mt-16 text-sm text-faint">Diese Gruppe wurde abgebrochen.</p>
      ) : (
        <>
          {(group.status === 'DRAWN' || group.status === 'ARCHIVED') && (
            <AssignmentSection group={group} />
          )}

          {group.status === 'DRAWN' && (
            <section className="mt-12">
              <p className="mb-3 text-xs uppercase tracking-[0.22em] text-faint">
                Deine Wünsche
              </p>
              <WishlistEditor
                initial={group.me.wishlist}
                onSave={async (wishlist) => {
                  await saveWishlist.mutateAsync(wishlist.items);
                }}
              />
            </section>
          )}

          {group.status === 'ARCHIVED' && (
            <section className="mt-12">
              <p className="mb-3 text-xs uppercase tracking-[0.22em] text-faint">
                Deine Wünsche
              </p>
              {group.me.wishlist.items.length > 0 ? (
                <ol className="space-y-2">
                  {group.me.wishlist.items.map((item, index) => (
                    <li key={`${item}-${index}`} className="text-sm text-muted-foreground">
                      {item}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-faint">Keine Wünsche.</p>
              )}
            </section>
          )}

          <RosterSection
            roster={roster.data ?? []}
            receiverId={receiverId}
            onAdd={canAddPeople ? toggleAdd : undefined}
            adding={adding}
            addContent={addContent}
            isOrganizer={isOrganizer}
            groupOpen={groupOpen}
            canRotateLinks={canRotateLinks}
            onRename={(person) => {
              setRenameTarget(person);
              setRenameValue(person.displayName);
            }}
            onEditEmail={(person) => {
              setEmailTarget(person);
              setEmailValue(person.email ?? '');
            }}
            onRotate={(person) => rotate.mutate(person.id)}
            onRemove={(person) => setRemoveTarget(person)}
          />

          {group.status === 'OPEN' && isOrganizer && <DrawAction group={group} />}
          {group.status === 'OPEN' && !isOrganizer && (
            <p className="mt-10 text-sm text-faint">
              Warte auf die Losung, wenn alle da sind.
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmRegenerate}
        onOpenChange={setConfirmRegenerate}
        title="Neuen Code erzeugen?"
        description="Der bisherige Link funktioniert danach nicht mehr."
        confirmLabel="Neuen Code"
        busy={regenerate.isPending}
        onConfirm={() => regenerate.mutate()}
      />

      <Dialog
        open={Boolean(linkDialog)}
        onOpenChange={(value) => !value && setLinkDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{linkDialog?.title}</DialogTitle>
            <DialogDescription>Zum Weitergeben.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Input
              readOnly
              value={linkDialog?.url ?? ''}
              onFocus={(event) => event.currentTarget.select()}
            />
            <CopyButton
              value={linkDialog?.url ?? ''}
              label="Link kopieren"
              className="self-start"
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(renameTarget)}
        onOpenChange={(value) => !value && setRenameTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Umbenennen</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="rename-name">Name</Label>
            <Input
              id="rename-name"
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              maxLength={80}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>
              Abbrechen
            </Button>
            <Button
              onClick={() => rename.mutate()}
              disabled={!renameValue.trim() || rename.isPending}
            >
              {rename.isPending ? 'Speichern …' : 'Speichern'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(emailTarget)}
        onOpenChange={(value) => !value && setEmailTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>E-Mail</DialogTitle>
            <DialogDescription>
              {emailValue.trim()
                ? 'Neue Einladung geht an diese Adresse.'
                : 'Ohne E-Mail wird nichts verschickt.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="edit-email">{emailTarget?.displayName}</Label>
            <Input
              id="edit-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              value={emailValue}
              onChange={(event) => setEmailValue(event.target.value)}
              placeholder="name@example.com"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEmailTarget(null)}>
              Abbrechen
            </Button>
            <Button
              onClick={() =>
                emailTarget &&
                updateEmail.mutate({
                  participantId: emailTarget.id,
                  email: emailValue.trim() || null,
                })
              }
              disabled={updateEmail.isPending}
            >
              {updateEmail.isPending ? 'Speichern …' : 'Speichern'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(value) => !value && setRemoveTarget(null)}
        title="Person entfernen?"
        description={
          removeTarget
            ? `${removeTarget.displayName} und die Ausschließungen werden entfernt.`
            : ''
        }
        confirmLabel="Entfernen"
        destructive
        busy={remove.isPending}
        onConfirm={() => removeTarget && remove.mutate(removeTarget.id)}
      />
    </div>
  );
}

function RosterSection({
  roster,
  receiverId,
  onAdd,
  adding,
  addContent,
  isOrganizer,
  groupOpen,
  canRotateLinks,
  onRename,
  onEditEmail,
  onRotate,
  onRemove,
}: {
  roster: ParticipantDto[];
  receiverId?: string;
  onAdd?: () => void;
  adding?: boolean;
  addContent?: ReactNode;
  isOrganizer: boolean;
  groupOpen: boolean;
  canRotateLinks: boolean;
  onRename: (person: ParticipantDto) => void;
  onEditEmail: (person: ParticipantDto) => void;
  onRotate: (person: ParticipantDto) => void;
  onRemove: (person: ParticipantDto) => void;
}) {
  return (
    <section className="mt-12">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs uppercase tracking-[0.22em] text-faint">Leute</p>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            aria-label={adding ? 'Abbrechen' : 'Person hinzufügen'}
            className="-mr-2 inline-flex size-8 items-center justify-center rounded-lg text-faint transition-colors hover:bg-accent hover:text-muted-foreground"
          >
            {adding ? (
              <X size={16} weight="duotone" />
            ) : (
              <Plus size={16} weight="duotone" />
            )}
          </button>
        )}
      </div>
      {addContent}
      {roster.length === 0 ? (
        <p className="text-sm text-faint">Noch niemand dabei.</p>
      ) : (
        <ul>
          {roster.map((person) => {
            const canRename = isOrganizer && groupOpen;
            const canEditEmail = isOrganizer && groupOpen && !person.claimed;
            const canRotatePerson = isOrganizer && canRotateLinks && !person.claimed;
            const canRemove = isOrganizer && groupOpen && person.role !== 'ORGANIZER';
            const hasActions = canRename || canEditEmail || canRotatePerson || canRemove;

            return (
              <li
                key={person.id}
                className="flex items-center justify-between gap-3 border-b border-border/60 py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {person.claimed ? (
                      <CheckCircle
                        size={14}
                        weight="duotone"
                        aria-label="Dabei"
                        className={
                          person.id === receiverId ? 'text-accent-green' : 'text-accent-green/80'
                        }
                      />
                    ) : (
                      <Clock
                        size={14}
                        weight="duotone"
                        aria-label="Offen"
                        className={
                          person.id === receiverId ? 'text-accent-green' : 'text-accent-yellow/80'
                        }
                      />
                    )}
                    <span
                      className={`truncate text-[15px] ${
                        person.id === receiverId
                          ? 'text-accent-green'
                          : person.claimed
                            ? 'text-muted-foreground'
                            : 'text-faint'
                      }`}
                    >
                      {person.displayName}
                    </span>
                  </div>
                  {isOrganizer && person.email && (
                    <p className="truncate pl-[20px] text-xs text-faint">{person.email}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {person.role === 'ORGANIZER' && (
                    <span className="text-[10px] uppercase tracking-[0.18em] text-faint">
                      Host
                    </span>
                  )}
                  {hasActions && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label="Aktionen"
                          className="-mr-1 inline-flex size-7 items-center justify-center rounded-lg text-faint transition-colors hover:bg-accent hover:text-muted-foreground"
                        >
                          <DotsThree size={18} weight="duotone" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {canRename && (
                          <DropdownMenuItem onSelect={() => onRename(person)}>
                            <PencilSimple size={16} weight="duotone" /> Umbenennen
                          </DropdownMenuItem>
                        )}
                        {canEditEmail && (
                          <DropdownMenuItem onSelect={() => onEditEmail(person)}>
                            <EnvelopeSimple size={16} weight="duotone" />{' '}
                            {person.email ? 'E-Mail ändern' : 'E-Mail hinzufügen'}
                          </DropdownMenuItem>
                        )}
                        {canRotatePerson && (
                          <DropdownMenuItem onSelect={() => onRotate(person)}>
                            <ArrowsClockwise size={16} weight="duotone" /> Neuer Link
                          </DropdownMenuItem>
                        )}
                        {canRemove && (
                          <>
                            {(canRename || canEditEmail || canRotatePerson) && (
                              <DropdownMenuSeparator />
                            )}
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => onRemove(person)}
                            >
                              <Trash size={16} weight="duotone" /> Entfernen
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function DrawAction({ group }: { group: GroupDetail }) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const validation = useQuery({
    queryKey: ['draw-validation', group.id],
    queryFn: () => api<DrawValidation>(`/groups/${group.id}/draw/validate`, { method: 'POST' }),
    retry: false,
  });

  const draw = useMutation({
    mutationFn: () =>
      api(`/groups/${group.id}/draw`, { method: 'POST', body: { confirm: true } }),
    onSuccess: async () => {
      setConfirmOpen(false);
      toast.success('Ausgelost.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const check = validation.data;
  if (!check || !check.ok) return null;

  return (
    <div className="mt-10">
      <Button className="w-full" size="lg" onClick={() => setConfirmOpen(true)}>
        <DiceFive size={20} weight="duotone" className="text-accent-green" />
        Auslosen
      </Button>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Jetzt auslosen?"
        description={`${group.participantCount} Personen. Danach ist alles fix.`}
        confirmLabel="Auslosen"
        busy={draw.isPending}
        onConfirm={() => draw.mutate()}
      />
    </div>
  );
}

function AssignmentSection({ group }: { group: GroupDetail }) {
  const queryClient = useQueryClient();
  const assignment = useQuery({
    queryKey: ['assignment', group.id],
    queryFn: () => api<MyAssignment>(`/groups/${group.id}/my-assignment`),
  });
  const revealed = useRef(false);

  const reveal = useMutation({
    mutationFn: () => api(`/groups/${group.id}/my-assignment/reveal`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const nudge = useMutation({
    mutationFn: () => api(`/groups/${group.id}/nudge`, { method: 'POST' }),
    onSuccess: async () => {
      toast.success('Erinnerung gesendet.');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const state = assignment.data?.state;
  const mutateReveal = reveal.mutate;

  useEffect(() => {
    if (group.status === 'DRAWN' && state === 'LOCKED' && !revealed.current) {
      revealed.current = true;
      mutateReveal();
    }
  }, [group.status, state, mutateReveal]);

  if (assignment.isLoading) {
    return <Skeleton className="mt-12 h-36 w-full rounded-2xl bg-secondary" />;
  }

  if (assignment.data?.state === 'REVEALED') {
    const receiver = assignment.data.receiver;
    const budgetLabel = group.budgetCents
      ? `Budget ${formatMoney(group.budgetCents, group.currency)}`
      : undefined;
    const nudgedAt = group.signals?.nudgedAt ? new Date(group.signals.nudgedAt).getTime() : 0;
    const nudgedToday = nudgedAt > 0 && Date.now() - nudgedAt < DAY;
    const nudgeReady =
      new Date(assignment.data.revealedAt).getTime() + DAY <= Date.now();
    const canNudge =
      group.status === 'DRAWN' &&
      receiver.wishlist.items.length === 0 &&
      nudgeReady &&
      !nudgedToday;

    return (
      <div className="mt-12">
        <MatchCard
          name={receiver.displayName}
          wishlist={receiver.wishlist}
          budgetLabel={budgetLabel}
          onNudge={canNudge ? () => nudge.mutate() : undefined}
          nudgedToday={nudgedToday}
        />
      </div>
    );
  }

  if (assignment.data?.state === 'LOCKED' && group.status === 'DRAWN') {
    return <p className="mt-12 text-sm text-faint">Einen Moment …</p>;
  }

  return (
    <p className="mt-12 text-sm text-faint">
      {group.status === 'DRAWN' ? 'Noch keine Zuweisung.' : 'Diese Runde ist abgeschlossen.'}
    </p>
  );
}
