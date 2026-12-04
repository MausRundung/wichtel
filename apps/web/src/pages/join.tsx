import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from '@phosphor-icons/react';
import type { JoinPreview } from '@wichteln/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Wizard } from '@/components/common/wizard';
import { ApiError, api, errorMessage } from '@/lib/api';
import { isValidEmail, useEmailLogin } from '@/lib/email-login';
import { useSession } from '@/lib/session';

export function JoinPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const session = useSession();
  const login = useEmailLogin();
  const [index, setIndex] = useState(0);
  const [name, setName] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [guestFlow, setGuestFlow] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const preview = useQuery({
    queryKey: ['join-preview', code],
    queryFn: () => api<JoinPreview>(`/join/${code}`),
    retry: false,
  });

  const member = Boolean(session.data) && !guestFlow;
  const stepCount = member ? 1 : 3;

  useEffect(() => {
    const target =
      index === 0 ? nameRef.current : index === 1 ? emailRef.current : codeRef.current;
    target?.focus({ preventScroll: true });
  }, [index]);

  async function finishJoin() {
    setJoining(true);
    setError(null);
    try {
      const result = await api<{ redirect: string }>(`/join/${code}`, {
        method: 'POST',
        body: selectedId ? { participantId: selectedId } : { displayName: name.trim() },
      });
      navigate(result.redirect);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'ALREADY_MEMBER') {
        const target =
          preview.data ?? (await api<JoinPreview>(`/join/${code}`));
        navigate(`/g/${target.groupId}`);
        return;
      }
      setError(errorMessage(cause));
    } finally {
      setJoining(false);
    }
  }

  async function next() {
    if (index === 0) {
      if (!name.trim() && !selectedId) {
        setError('Bitte deinen Namen eingeben.');
        return;
      }
      setError(null);
      if (member) {
        await finishJoin();
      } else {
        setGuestFlow(true);
        setIndex(1);
      }
      return;
    }
    if (index === 1) {
      const sent = await login.send();
      if (sent) setIndex(2);
      return;
    }
    const verified = await login.verify();
    if (verified) await finishJoin();
  }

  async function verifyCode(value: string) {
    login.setCode(value);
    login.setError(null);
    setError(null);
    if (value.length !== 6 || login.busy) return;
    const verified = await login.verify(value);
    if (verified) await finishJoin();
  }

  if (preview.isLoading || session.isLoading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background px-6">
        <Skeleton className="h-32 w-full max-w-md rounded-2xl bg-secondary" />
      </div>
    );
  }

  if (preview.error || !preview.data) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="text-2xl font-medium">Einladung ungültig.</p>
        <p className="max-w-xs text-sm text-muted-foreground">Dieser Link ist nicht mehr aktiv.</p>
        <Button asChild variant="secondary">
          <Link to="/">
            <ArrowLeft size={16} weight="duotone" /> Start
          </Link>
        </Button>
      </div>
    );
  }

  const data = preview.data;
  const locked = data.status !== 'OPEN' || !data.joinEnabled;
  if (locked || data.full) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="text-2xl font-medium">{data.groupName}</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          {locked ? 'Beitreten ist gerade nicht möglich.' : 'Die Gruppe ist voll.'}
        </p>
        <Button asChild variant="secondary">
          <Link to="/">
            <ArrowLeft size={16} weight="duotone" /> Start
          </Link>
        </Button>
      </div>
    );
  }

  const nameStep = (
    <div className="flex flex-1 flex-col justify-center">
      <p className="mb-4 text-xs uppercase tracking-[0.22em] text-faint">{data.groupName}</p>
      <h1 className="text-[30px] font-medium leading-tight tracking-tight">Wie heißt du?</h1>
      <Input
        ref={nameRef}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setSelectedId(null);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void next();
        }}
        placeholder="Name"
        aria-label="Dein Name"
        autoComplete="name"
        maxLength={80}
        className="mt-8"
      />
      {data.participants.length > 0 && (
        <div className="mt-7">
          <p className="mb-2 text-xs uppercase tracking-[0.22em] text-faint">
            In der Gruppe
          </p>
          <div className="flex flex-wrap gap-2">
            {data.participants.map((person) =>
              person.claimed ? (
                <span
                  key={person.id}
                  className="rounded-full border border-border px-3 py-1 text-sm text-faint"
                >
                  {person.displayName}
                </span>
              ) : (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={selectedId === person.id}
                  onClick={() => {
                    setSelectedId(person.id);
                    setName(person.displayName);
                    setError(null);
                  }}
                  className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                    selectedId === person.id
                      ? 'border-accent-blue bg-accent-blue/15 text-foreground'
                      : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground'
                  }`}
                >
                  {person.displayName}
                </button>
              ),
            )}
          </div>
          <p className="mt-2 text-xs text-faint">
            Tippe deinen Namen an, wenn du schon eingetragen bist.
          </p>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-accent-pink">{error}</p>}
    </div>
  );

  const emailStep = (
    <div className="flex flex-1 flex-col justify-center">
      <p className="mb-4 text-xs uppercase tracking-[0.22em] text-faint">Dein Konto</p>
      <h1 className="text-[30px] font-medium leading-tight tracking-tight">Deine E-Mail.</h1>
      <Input
        ref={emailRef}
        type="email"
        inputMode="email"
        autoComplete="email"
        value={login.email}
        onChange={(event) => {
          login.setEmail(event.target.value);
          login.setCode('');
          login.setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void next();
        }}
        placeholder="du@example.com"
        aria-label="Deine E-Mail"
        className="mt-8"
      />
      {login.error && <p className="mt-3 text-sm text-accent-pink">{login.error}</p>}
    </div>
  );

  const codeStep = (
    <div className="flex flex-1 flex-col justify-center">
      <p className="mb-4 text-xs uppercase tracking-[0.22em] text-faint">
        {login.email.trim()}
      </p>
      <h1 className="text-[30px] font-medium leading-tight tracking-tight">Dein Code.</h1>
      <Input
        ref={codeRef}
        inputMode="numeric"
        autoComplete="one-time-code"
        value={login.code}
        onChange={(event) => void verifyCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void next();
        }}
        placeholder="000000"
        aria-label="6-stelliger Code"
        maxLength={6}
        className="mt-8 text-center text-2xl tracking-[0.45em]"
      />
      {(login.error || error) && (
        <p className="mt-3 text-sm text-accent-pink">{login.error ?? error}</p>
      )}
      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => void login.resend()}
          disabled={login.busy || login.cooldown > 0}
          className="text-xs text-faint transition-colors hover:text-muted-foreground disabled:opacity-50"
        >
          {login.cooldown > 0 ? `Neu senden (${login.cooldown}s)` : 'Neu senden'}
        </button>
        {import.meta.env.DEV && login.devCode && (
          <span className="text-xs text-faint">Dev {login.devCode}</span>
        )}
      </div>
    </div>
  );

  const steps = member ? [nameStep] : [nameStep, emailStep, codeStep];
  const valid =
    index === 0
      ? Boolean(name.trim() || selectedId)
      : index === 1
        ? isValidEmail(login.email)
        : login.code.length === 6;
  const label =
    index === 0 && member
      ? joining
        ? 'Beitreten …'
        : 'Beitreten'
      : index === 1
        ? login.busy
          ? 'Senden …'
          : 'Weiter'
        : joining
          ? 'Beitreten …'
          : 'Beitreten';

  return (
    <Wizard
      index={index}
      onIndexChange={setIndex}
      onNext={() => void next()}
      steps={steps}
      canGoNext={valid && index < stepCount - 1 && !login.busy && !joining}
      footer={
        <Button
          className="w-full"
          size="lg"
          onClick={() => void next()}
          disabled={!valid || login.busy || joining}
        >
          {label}
        </Button>
      }
    />
  );
}
