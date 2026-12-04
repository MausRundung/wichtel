import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { SignOut } from '@phosphor-icons/react';
import { toast } from 'sonner';
import type { GroupCard } from '@wichteln/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Logo } from '@/components/common/logo';
import { GroupStatusBadge } from '@/components/common/status-badge';
import { ThemeToggle } from '@/components/common/theme';
import { api } from '@/lib/api';
import { formatDate, formatMoney, plural } from '@/lib/format';
import { useGroups } from '@/lib/queries';
import { useSession } from '@/lib/session';

function codeFromInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed, window.location.origin);
    const match = /^\/j\/([A-Za-z0-9]+)/.exec(url.pathname);
    if (match) return match[1]!.toUpperCase();
  } catch {
    /* not a URL */
  }
  return /^[A-Za-z0-9]{6,64}$/.test(trimmed) ? trimmed.toUpperCase() : null;
}

function GroupRow({ group }: { group: GroupCard }) {
  const meta = [
    plural(group.participantCount, 'Person', 'Personen'),
    formatMoney(group.budgetCents, group.currency),
    group.eventDate ? formatDate(group.eventDate) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      to={`/g/${group.id}`}
      className="flex items-center gap-3 border-b border-border/70 py-4 last:border-b-0"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[15px] font-medium text-foreground">{group.name}</span>
          <GroupStatusBadge status={group.status} />
        </div>
        <p className="mt-1 truncate text-xs text-faint">{meta}</p>
      </div>
    </Link>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user } = useSession();
  const groups = useGroups(Boolean(user));
  const [value, setValue] = useState('');

  function join(event: React.FormEvent) {
    event.preventDefault();
    const code = codeFromInput(value);
    if (!code) {
      toast.error('Code oder Link eingeben.');
      return;
    }
    navigate(`/j/${code}`);
  }

  function handleValue(next: string) {
    setValue(next);
    const code = codeFromInput(next);
    if (code) navigate(`/j/${code}`);
  }

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* session might already be gone */
    }
    queryClient.clear();
    toast.success('Abgemeldet.');
    navigate('/');
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 py-10">
      <header className="flex items-center justify-between">
        <Logo className="size-[22px]" />
        <div className="flex items-center gap-3">
          <ThemeToggle />
          {user && (
            <button
              type="button"
              onClick={() => void logout()}
              className="flex items-center gap-1.5 text-xs text-faint transition-colors hover:text-muted-foreground"
            >
              <SignOut size={14} weight="duotone" /> Abmelden
            </button>
          )}
        </div>
      </header>

      <div className="mt-20">
        <Button asChild className="w-full" size="lg">
          <Link to={user ? '/groups/new' : '/login?next=/groups/new'}>Gruppe erstellen</Link>
        </Button>

        <form onSubmit={join} className="mt-6">
          <Input
            id="join-code"
            value={value}
            onChange={(event) => handleValue(event.target.value)}
            placeholder="Code oder Link"
            aria-label="Einladungscode"
            autoComplete="off"
            spellCheck={false}
          />
        </form>
      </div>

      {user && groups.data && groups.data.length > 0 && (
        <div className="mt-16">
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-faint">Deine Gruppen</p>
          {groups.data.map((group) => (
            <GroupRow key={group.id} group={group} />
          ))}
        </div>
      )}

      {!user && (
        <p className="mt-10 text-xs text-faint">
          Schon dabei?{' '}
          <Link to="/login?next=/" className="text-accent-blue hover:underline">
            Anmelden
          </Link>
        </p>
      )}
    </div>
  );
}
