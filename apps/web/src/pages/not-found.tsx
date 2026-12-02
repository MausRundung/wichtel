import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center justify-center gap-3 px-5 text-center">
      <p className="text-sm font-medium text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">Diese Seite gibt es nicht.</h1>
      <Button asChild variant="secondary" className="mt-2">
        <Link to="/">Zur Startseite</Link>
      </Button>
    </div>
  );
}
