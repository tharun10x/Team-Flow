import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute(){
    const {isAuthenticated, isLoading} = useAuth();
    const location = useLocation();
    if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <p className="text-sm text-muted" role="status">Verifying session…</p>
      </div>
    );
  }

  if(!isAuthenticated){
    // The landing page is a static file outside the SPA, so it needs a full page load
    if (location.pathname === '/') {
      window.location.replace('/landing/');
      return null;
    }
    return <Navigate to="/login" replace />;
  }
   return <Outlet />;
   
}