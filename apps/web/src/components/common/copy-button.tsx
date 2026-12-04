import { useState } from 'react';
import { Check, Copy } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

async function writeClipboard(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      /* fall back to the selection-based copy below */
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, value.length);
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('copy failed');
}

export function CopyButton({
  value,
  label = 'Kopieren',
  size = 'sm',
  variant = 'ghost',
  className,
}: {
  value: string;
  label?: string;
  size?: 'default' | 'sm' | 'lg' | 'icon';
  variant?: 'default' | 'secondary' | 'outline' | 'ghost';
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await writeClipboard(value);
      setCopied(true);
      toast.success('Kopiert.');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Kopieren fehlgeschlagen.');
    }
  }

  return (
    <Button type="button" size={size} variant={variant} className={className} onClick={copy}>
      {copied ? (
        <Check size={16} weight="duotone" className="text-accent-green" />
      ) : (
        <Copy size={16} weight="duotone" />
      )}
      {label}
    </Button>
  );
}
