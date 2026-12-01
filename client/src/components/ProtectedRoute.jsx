import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, allowAccess, fallbackPath = '/production/engine-production' }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowAccess && !allowAccess(user)) {
    return <Navigate to={fallbackPath} replace />;
  }

  return children;
}
