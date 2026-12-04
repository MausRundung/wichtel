import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from '@phosphor-icons/react';
import type { GuestLinkPreview } from '@wichteln/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Wizard } from '@/components/common/wizard';
import { api, errorMessage } from '@/lib/api';
import { isValidEmail, useEmailLogin } from '@/lib/email-login';
import { useSession } from '@/lib/session';

export function SecretPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const session = useSession();
  const login = useEmailLogin();
  const [index, setIndex] = useState(0);
  const [guestFlow, setGuestFlow] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const preview = useQuery({
    queryKey: ['link-preview', token],
    queryFn: () => api<GuestLinkPreview>(`/s/${token}/preview`),
    retry: false,
  });

  const member = Boolean(session.data) && !guestFlow;

  useEffect(() => {
    if (index === 1) emailRef.current?.focus({ preventScroll: true });
    if (index === 2) codeRef.current?.focus({ preventScroll: true });
  }, [index]);

  async function claim() {
    setClaiming(true);
    setError(null);
    try {
      const result = await api<{ redirect: string }>(`/s/${token}/claim`, { method: 'POST' });
      navigate(result.redirect);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setClaiming(false);
    }
  }

  async function next() {
    if (index === 0) {
      if (member) {
        await claim();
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
    if (verified) await claim();
  }

  async function onCode(value: string) {
    login.setCode(value);
    login.setError(null);
    if (value.length !== 6 || login.busy) return;
    const verified = await login.verify(value);
    if (verified) await claim();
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
        <p className="text-2xl font-medium">Link ungültig.</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          Frag die Person, die dir den Link geschickt hat, nach einem neuen.
        </p>
        <Button asChild variant="secondary">
          <Link to="/">
            <ArrowLeft size={16} weight="duotone" /> Start
          </Link>
        </Button>
      </div>
    );
  }

  const data = preview.data;

  const confirmStep = (
    <div className="flex flex-1 flex-col justify-center">
      <p className="mb-4 text-xs uppercase tracking-[0.22em] text-faint">{data.groupName}</p>
      <h1 className="text-[34px] font-medium leading-tight tracking-tight">{data.displayName}</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        {data.claimed ? 'Dieser Platz ist schon verknüpft.' : 'Ist das dein Platz?'}
      </p>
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
        onChange={(event) => void onCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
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

  const steps = member ? [confirmStep] : [confirmStep, emailStep, codeStep];
  const label =
    index === 0
      ? member
        ? claiming
          ? 'Öffnen …'
          : data.claimed
            ? 'Gruppe öffnen'
            : 'Beitreten'
        : 'Weiter'
      : index === 1
        ? login.busy
          ? 'Senden …'
          : 'Weiter'
        : claiming
          ? 'Beitreten …'
          : 'Beitreten';

  return (
    <Wizard
      index={index}
      onIndexChange={setIndex}
      onNext={() => void next()}
      steps={steps}
      canGoNext={
        index === 0
          ? Boolean(!member)
          : index === 1 && isValidEmail(login.email) && !login.busy
      }
      footer={
        <Button
          className="w-full"
          size="lg"
          onClick={() => void next()}
          disabled={
            login.busy ||
            claiming ||
            (index === 1 && !isValidEmail(login.email)) ||
            (index === 2 && login.code.length !== 6)
          }
        >
          {label}
        </Button>
      }
    />
  );
}
