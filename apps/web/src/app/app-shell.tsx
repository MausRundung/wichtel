import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation } from 'react-router';
import { toast } from 'sonner';
import { SERVER_EVENTS } from '@wichteln/shared';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/session';
import { getSocket } from '@/lib/socket';

export function AppShell() {
  const { data: user, isLoading } = useSession();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const location = useLocation();

  useEffect(() => {
    const socket = getSocket();
    if (!userId) {
      socket.disconnect();
      return;
    }

    const invalidate = () => {
      void queryClient.invalidateQueries();
    };
    const onFilled = () => {
      toast.success('Deine Person hat ihre Wünsche eingetragen.');
      invalidate();
    };
    const onNudge = () => {
      toast('Jemand wartet auf deine Wünsche.');
      invalidate();
    };
    for (const event of SERVER_EVENTS) socket.on(event, invalidate);
    socket.on('wishlist.filled', onFilled);
    socket.on('nudge.received', onNudge);
    socket.on('connect', invalidate);
    socket.disconnect();
    socket.connect();

    return () => {
      for (const event of SERVER_EVENTS) socket.off(event, invalidate);
      socket.off('wishlist.filled', onFilled);
      socket.off('nudge.received', onNudge);
      socket.off('connect', invalidate);
      socket.disconnect();
    };
  }, [queryClient, userId]);

  if (isLoading) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-6 py-10">
        <Skeleton className="h-4 w-24 bg-secondary" />
        <Skeleton className="h-10 w-52 bg-secondary" />
        <Skeleton className="h-40 w-full rounded-2xl bg-secondary" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }

  return (
    <div className="min-h-dvh">
      <main className="mx-auto w-full max-w-lg px-6 pb-20 pt-10 sm:pt-14">
        <Outlet />
      </main>
    </div>
  );
}
