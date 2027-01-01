import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { SignInPage } from './components/SignInPage';
import {
  clearSession,
  ensureGuestSession,
  saveSession,
  type PratyakshSession,
} from './utils/session';

const DashboardView = React.lazy(() => import('./components/DashboardView'));

type RoutePath = '/' | '/sign-in' | '/dashboard';

function normalizePath(rawPath: string): RoutePath {
  const clean = rawPath.replace(/\/+$/, '') || '/';
  if (clean === '/sign-in') return '/sign-in';
  if (clean === '/dashboard') return '/dashboard';
  return '/';
}

export function App() {
  const [route, setRoute] = useState<RoutePath>(() =>
    normalizePath(window.location.pathname)
  );
  const [transitionActive, setTransitionActive] = useState(false);

  // Auto-initialize Judge / Guest session if someone lands directly on /dashboard
  useEffect(() => {
    if (route === '/dashboard') {
      ensureGuestSession();
    }
  }, [route]);

  useEffect(() => {
    const onPopState = () => {
      const next = normalizePath(window.location.pathname);
      if (next === '/dashboard') {
        ensureGuestSession();
      }
      setRoute(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: RoutePath) => {
    if (nextPath === '/dashboard') {
      ensureGuestSession();
      setTransitionActive(true);
      window.history.pushState({}, '', nextPath);
      setRoute(nextPath);
      setTimeout(() => {
        setTransitionActive(false);
      }, 420);
      return;
    }

    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleCompleteSignIn = useCallback(
    (session: PratyakshSession) => {
      saveSession(session);
      navigate('/dashboard');
    },
    [navigate]
  );

  const handleLaunchGuest = useCallback(() => {
    saveSession({
      email: 'judge.guest@jnpa.gov.in',
      role: 'Judge / Guest',
      mode: 'guest',
      signedInAt: new Date().toISOString(),
    });
    navigate('/dashboard');
  }, [navigate]);

  const handleSignOut = useCallback(() => {
    clearSession();
    navigate('/');
  }, [navigate]);

  return (
    <>
      {route === '/' && (
        <LandingPage
          onNavigateSignIn={() => navigate('/sign-in')}
          onLaunchDemo={handleLaunchGuest}
        />
      )}

      {route === '/sign-in' && (
        <SignInPage
          onBackHome={() => navigate('/')}
          onCompleteSignIn={handleCompleteSignIn}
          onContinueGuest={handleLaunchGuest}
        />
      )}

      {route === '/dashboard' && (
        <Suspense
          fallback={
            <div className="flex h-screen w-screen items-center justify-center bg-[#070D17] text-xs font-medium tracking-wider text-slate-300 uppercase">
              Initializing JNPA 3D Digital Twin&hellip;
            </div>
          }
        >
          <DashboardView
            onReturnHome={() => navigate('/')}
            onSignOut={handleSignOut}
          />
        </Suspense>
      )}

      {/* Smooth ~400ms #070D17 transition fade when entering /dashboard */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-[100] bg-[#070D17] transition-opacity duration-400 ${
          transitionActive ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </>
  );
}

export default App;
