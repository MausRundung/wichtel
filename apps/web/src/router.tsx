import { lazy, Suspense, type ComponentType } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/app/app-shell';

function page<M extends object, K extends keyof M & string>(
  load: () => Promise<M>,
  exportName: K,
) {
  const Component = lazy(async () => {
    const module = await load();
    return { default: module[exportName] as ComponentType };
  });

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md space-y-3 px-6 py-10" role="status" aria-label="Lädt">
          <div className="h-4 w-24 animate-pulse rounded-md bg-[#141416]" />
          <div className="h-40 w-full animate-pulse rounded-2xl bg-[#141416]" />
        </div>
      }
    >
      <Component />
    </Suspense>
  );
}

export const router = createBrowserRouter([
  { path: '/', element: page(() => import('@/pages/landing'), 'LandingPage') },
  { path: '/dashboard', element: page(() => import('@/pages/landing'), 'LandingPage') },
  { path: '/login', element: page(() => import('@/pages/login'), 'LoginPage') },
  { path: '/j/:code', element: page(() => import('@/pages/join'), 'JoinPage') },
  { path: '/s/:token', element: page(() => import('@/pages/secret'), 'SecretPage') },
  {
    element: <AppShell />,
    children: [
      { path: '/groups/new', element: page(() => import('@/pages/new-group'), 'NewGroupPage') },
      { path: '/g/:gid', element: page(() => import('@/pages/group-home'), 'GroupHomePage') },
      {
        path: '/g/:gid/exclusions',
        element: page(() => import('@/pages/exclusions'), 'ExclusionsPage'),
      },
      { path: '/g/:gid/draw', element: page(() => import('@/pages/draw'), 'DrawPage') },
      { path: '/g/:gid/reveal', element: page(() => import('@/pages/reveal'), 'RevealPage') },
      {
        path: '/g/:gid/wishlist',
        element: page(() => import('@/pages/wishlist'), 'WishlistPage'),
      },
    ],
  },
  { path: '*', element: page(() => import('@/pages/not-found'), 'NotFoundPage') },
]);
