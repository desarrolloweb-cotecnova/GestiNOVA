import React, { Suspense } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import IntersectObserver from '@/components/common/IntersectObserver';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppLayout } from '@/components/layouts/AppLayout';
import { panelRoutes, publicRoutes } from './routes';

/** Pantalla de carga mientras se descarga el código de la ruta. */
function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary" />
    </div>
  );
}

const App: React.FC = () => {
  return (
    <Router>
      <AuthProvider>
        <IntersectObserver />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            {publicRoutes.map(r => (
              <Route key={r.path} path={r.path} element={r.element} />
            ))}
            <Route element={<AppLayout />}>
              {panelRoutes.map(r => (
                <Route
                  key={r.path}
                  path={r.path}
                  element={<Suspense fallback={<RouteFallback />}>{r.element}</Suspense>}
                />
              ))}
            </Route>
            <Route path="*" element={<Navigate to="/404" replace />} />
          </Routes>
        </Suspense>
        <Toaster richColors position="top-right" />
      </AuthProvider>
    </Router>
  );
};

export default App;
