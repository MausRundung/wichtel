import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { GroupDetail } from '@wichteln/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Wizard } from '@/components/common/wizard';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';

type PersonRow = { name: string; email: string };

export function NewGroupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useSession();
  const host = session.data;
  const [index, setIndex] = useState(0);
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [people, setPeople] = useState<PersonRow[]>([{ name: '', email: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const budgetRef = useRef<HTMLInputElement>(null);
  const peopleNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus =
      index === 0
        ? nameRef.current
        : index === 1
          ? budgetRef.current
          : peopleNameRef.current;
    focus?.focus({ preventScroll: true });
  }, [index]);

  function updatePerson(rowIndex: number, patch: Partial<PersonRow>) {
    setPeople((current) => {
      const next = current.map((person, i) =>
        i === rowIndex ? { ...person, ...patch } : person,
      );
      if (
        patch.name !== undefined &&
        rowIndex === current.length - 1 &&
        patch.name.trim()
      ) {
        next.push({ name: '', email: '' });
      }
      return next;
    });
  }

  async function create() {
    const budgetRaw = budget.trim();
    const parsedBudget = budgetRaw
      ? Number.parseFloat(budgetRaw.replace(',', '.'))
      : null;
    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 0)) {
      setError('Bitte ein gültiges Budget angeben.');
      setIndex(1);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const group = await api<GroupDetail>('/groups', {
        method: 'POST',
        body: {
          name: name.trim(),
          budgetCents:
            parsedBudget !== null ? Math.round(parsedBudget * 100) : undefined,
          participants: people
            .filter((person) => person.name.trim())
            .map((person) => ({
              displayName: person.name,
              email: person.email.trim() || undefined,
            })),
        },
      });
      await queryClient.invalidateQueries();
      navigate(`/g/${group.id}`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (index < 2) {
      setIndex((value) => value + 1);
    } else {
      await create();
    }
  }

  const nameStep = (
    <div className="flex flex-1 flex-col justify-center">
      <h1 className="text-[30px] font-medium leading-tight tracking-tight">
        Wie heißt die Gruppe?
      </h1>
      <Input
        ref={nameRef}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && name.trim()) void next();
        }}
        placeholder="Familie Müller"
        aria-label="Gruppenname"
        maxLength={120}
        className="mt-8"
      />
      {error && <p className="mt-3 text-sm text-[#de0078]">{error}</p>}
    </div>
  );

  const budgetStep = (
    <div className="flex flex-1 flex-col justify-center">
      <h1 className="text-[30px] font-medium leading-tight tracking-tight">
        Wie viel Budget?
      </h1>
      <Input
        ref={budgetRef}
        inputMode="decimal"
        value={budget}
        onChange={(event) => {
          setBudget(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void next();
        }}
        placeholder="25"
        aria-label="Budget in Euro"
        className="mt-8"
      />
      {error && <p className="mt-3 text-sm text-[#de0078]">{error}</p>}
    </div>
  );

  const lastFilled = people.reduce(
    (last, person, personIndex) => (person.name.trim() ? personIndex : last),
    -1,
  );
  const visibleCount = Math.min(people.length, Math.max(1, lastFilled + 2));

  const peopleStep = (
    <div className="flex flex-1 flex-col">
      <div className="my-auto">
        <h1 className="text-[30px] font-medium leading-tight tracking-tight">Wer macht mit?</h1>

        <div className="mt-8 space-y-4">
          {host && (
            <div className="flex items-baseline justify-between border-b border-white/[0.09] pb-3.5 pt-2">
              <span className="truncate text-[1.25rem] font-[350] tracking-[-0.01em] text-[#eef1f7]">
                {host.displayName}
              </span>
              <span className="shrink-0 pl-3 text-[10px] uppercase tracking-[0.18em] text-[#5b5b63]">
                Du
              </span>
            </div>
          )}
          {people.slice(0, visibleCount).map((person, rowIndex) => (
            <div
              key={rowIndex}
              className="space-y-2 animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none"
            >
              <Input
                ref={rowIndex === 0 ? peopleNameRef : undefined}
                value={person.name}
                onChange={(event) => updatePerson(rowIndex, { name: event.target.value })}
                placeholder="Name"
                aria-label={`Name ${rowIndex + 1}`}
                autoComplete="name"
                maxLength={80}
                subdued={
                  lastFilled >= 0 &&
                  rowIndex === visibleCount - 1 &&
                  !person.name.trim()
                }
              />
              {person.name.trim() && (
                <Input
                  type="email"
                  value={person.email}
                  onChange={(event) => updatePerson(rowIndex, { email: event.target.value })}
                  placeholder="E-Mail"
                  aria-label={`E-Mail ${rowIndex + 1}`}
                  autoComplete="email"
                  className="animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none"
                />
              )}
            </div>
          ))}
        </div>
        {error && <p className="mt-3 text-sm text-[#de0078]">{error}</p>}
      </div>
    </div>
  );

  const steps = [nameStep, budgetStep, peopleStep];
  const valid =
    (index === 0 || index === 2) ? Boolean(name.trim()) : true;

  return (
    <Wizard
      index={index}
      onIndexChange={setIndex}
      onNext={() => void next()}
      steps={steps}
      canGoNext={valid}
      footer={
        <Button
          className="w-full"
          size="lg"
          onClick={() => void next()}
          disabled={!valid || busy}
        >
          {index === 2 ? (busy ? 'Erstellen …' : 'Gruppe erstellen') : 'Weiter'}
        </Button>
      }
    />
  );
}
