import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context';
import type { UserRole } from '../types';
import { getDefaultRouteForRole } from '../utils';

function FullScreenLoader() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-primary-50/40 px-4">
      <div className="w-10 h-10 rounded-full border-3 border-primary-200 border-t-primary-500 animate-spin" />
      <p className="mt-4 text-base font-medium text-slate-700">Memuat data SIPOSYANDU...</p>
    </div>
  );
}

export function RequireAuth({
  allowedRoles,
  allowMustChangePassword = false,
  children,
}: {
  allowedRoles?: UserRole[];
  allowMustChangePassword?: boolean;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullScreenLoader />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (user.must_change_password && !allowMustChangePassword) {
    return <Navigate to="/ganti-password" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
  }

  return <>{children}</>;
}

export function GuestOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <FullScreenLoader />;
  }

  if (user) {
    if (user.must_change_password) {
      return <Navigate to="/ganti-password" replace />;
    }
    return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
  }

  return <>{children}</>;
}

export function RoleRedirect() {
  const { user, loading } = useAuth();

  if (loading) {
    return <FullScreenLoader />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.must_change_password) {
    return <Navigate to="/ganti-password" replace />;
  }

  return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
}
