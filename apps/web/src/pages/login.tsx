import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Wizard } from '@/components/common/wizard';
import { isValidEmail, useEmailLogin } from '@/lib/email-login';
import { safeInternalPath } from '@/lib/safe-path';
import { useSession } from '@/lib/session';

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeInternalPath(params.get('next'));
  const navigate = useNavigate();
  const session = useSession();
  const login = useEmailLogin();
  const [index, setIndex] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (session.data) navigate(next, { replace: true });
  }, [session.data, next, navigate]);

  useEffect(() => {
    (index === 0 ? emailRef : codeRef).current?.focus({ preventScroll: true });
  }, [index]);

  async function nextStep() {
    if (index === 0) {
      const sent = await login.send();
      if (sent) setIndex(1);
      return;
    }
    const verified = await login.verify();
    if (verified) navigate(next, { replace: true });
  }

  async function onCode(value: string) {
    login.setCode(value);
    login.setError(null);
    if (value.length !== 6 || login.busy) return;
    const verified = await login.verify(value);
    if (verified) navigate(next, { replace: true });
  }

  if (session.isLoading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#080808] px-6">
        <Skeleton className="h-32 w-full max-w-md rounded-2xl bg-[#141416]" />
      </div>
    );
  }

  const emailStep = (
    <div className="flex flex-1 flex-col justify-center">
      <p className="mb-4 text-xs uppercase tracking-[0.22em] text-[#5b5b63]">Wichteln</p>
      <h1 className="text-[30px] font-medium leading-tight tracking-tight">Deine E-Mail.</h1>
      <Input
        ref={emailRef}
        type="email"
        inputMode="email"
        autoComplete="email"
        value={login.email}
        onChange={(event) => {
          login.setEmail(event.target.value);
          login.setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void nextStep();
        }}
        placeholder="du@example.com"
        aria-label="Deine E-Mail"
        className="mt-8"
      />
      {login.error && <p className="mt-3 text-sm text-[#de0078]">{login.error}</p>}
    </div>
  );

  const codeStep = (
    <div className="flex flex-1 flex-col justify-center">
      <p className="mb-4 text-xs uppercase tracking-[0.22em] text-[#5b5b63]">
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
          if (event.key === 'Enter') void nextStep();
        }}
        placeholder="000000"
        aria-label="6-stelliger Code"
        maxLength={6}
        className="mt-8 text-center text-2xl tracking-[0.45em]"
      />
      {login.error && <p className="mt-3 text-sm text-[#de0078]">{login.error}</p>}
      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => void login.resend()}
          disabled={login.busy || login.cooldown > 0}
          className="text-xs text-[#5b5b63] transition-colors hover:text-[#a1a1aa] disabled:opacity-50"
        >
          {login.cooldown > 0 ? `Neu senden (${login.cooldown}s)` : 'Neu senden'}
        </button>
        {import.meta.env.DEV && login.devCode && (
          <span className="text-xs text-[#5b5b63]">Dev {login.devCode}</span>
        )}
      </div>
    </div>
  );

  const valid = index === 0 ? isValidEmail(login.email) : login.code.length === 6;

  return (
    <Wizard
      index={index}
      onIndexChange={setIndex}
      onNext={() => void nextStep()}
      steps={[emailStep, codeStep]}
      canGoNext={valid && !login.busy}
      footer={
        <Button
          className="w-full"
          size="lg"
          onClick={() => void nextStep()}
          disabled={!valid || login.busy}
        >
          {login.busy ? 'Bitte warten …' : index === 0 ? 'Weiter' : 'Anmelden'}
        </Button>
      }
    />
  );
}
