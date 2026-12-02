import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

type Props = { children: ReactNode };
type State = { failed: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-lg font-semibold">Etwas ist schiefgelaufen.</p>
        <p className="text-sm text-muted-foreground">Lade die Seite neu.</p>
        <Button onClick={() => window.location.reload()}>Neu laden</Button>
      </div>
    );
  }
}
