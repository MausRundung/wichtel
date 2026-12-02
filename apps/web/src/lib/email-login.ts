import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from './api';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function useEmailLogin() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const submitting = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function send(): Promise<boolean> {
    if (!isValidEmail(email)) {
      setError('Bitte eine gültige E-Mail angeben.');
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await api<{ devCode?: string }>('/auth/request-code', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setDevCode(response.devCode ?? null);
      setSent(true);
      setCooldown(45);
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function verify(value = code): Promise<boolean> {
    if (submitting.current || value.length !== 6) return false;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await api('/auth/verify', {
        method: 'POST',
        body: { email: email.trim(), code: value },
      });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  return {
    email,
    setEmail,
    code,
    setCode,
    sent,
    devCode,
    busy,
    error,
    setError,
    cooldown,
    send,
    verify,
    resend: send,
  };
}
