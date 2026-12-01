"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  AuthUser,
  api,
  getAuthToken,
  setAuthToken,
  clearAuthToken,
  getAdminReturnSession,
  setAdminReturnSession,
  clearAdminReturnSession,
} from "@/lib/api";

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  isImpersonating: boolean;
  impersonatedByEmail: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName?: string) => Promise<void>;
  impersonateUser: (userId: number) => Promise<void>;
  exitImpersonation: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [impersonatedByEmail, setImpersonatedByEmail] = useState<string | null>(null);

  const logout = useCallback(() => {
    clearAdminReturnSession();
    clearAuthToken();
    setImpersonatedByEmail(null);
    setUser(null);
  }, []);

  const exitImpersonation = useCallback(async () => {
    const saved = getAdminReturnSession();
    if (!saved) {
      clearAdminReturnSession();
      setImpersonatedByEmail(null);
      return;
    }
    setAuthToken(saved.token);
    clearAdminReturnSession();
    setImpersonatedByEmail(null);
    try {
      const adminMe = await api.getMe();
      setUser(adminMe);
    } catch {
      clearAuthToken();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      const savedAdmin = getAdminReturnSession();
      if (savedAdmin && active) {
        setImpersonatedByEmail(savedAdmin.email);
      }

      const token = getAuthToken();
      if (!token) {
        if (active) setIsLoading(false);
        return;
      }
      try {
        const me = await api.getMe();
        if (active) setUser(me);
      } catch {
        // If impersonation token expired, try restoring the admin session automatically
        if (savedAdmin) {
          setAuthToken(savedAdmin.token);
          clearAdminReturnSession();
          if (active) setImpersonatedByEmail(null);
          try {
            const adminMe = await api.getMe();
            if (active) setUser(adminMe);
          } catch {
            clearAuthToken();
            if (active) setUser(null);
          }
        } else {
          clearAuthToken();
          if (active) setUser(null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    initAuth();

    const handleUnauthorized = () => {
      const saved = getAdminReturnSession();
      if (saved) {
        exitImpersonation();
      } else {
        setUser(null);
      }
    };
    window.addEventListener("mydoc:unauthorized", handleUnauthorized);
    return () => {
      active = false;
      window.removeEventListener("mydoc:unauthorized", handleUnauthorized);
    };
  }, [exitImpersonation]);

  const login = async (email: string, password: string) => {
    clearAdminReturnSession();
    setImpersonatedByEmail(null);
    const res = await api.login({ email, password });
    setAuthToken(res.access_token);
    setUser(res.user);
  };

  const register = async (email: string, password: string, fullName?: string) => {
    clearAdminReturnSession();
    setImpersonatedByEmail(null);
    const res = await api.register({ email, password, full_name: fullName });
    setAuthToken(res.access_token);
    setUser(res.user);
  };

  const impersonateUser = async (userId: number) => {
    const currentToken = getAuthToken();
    const existingAdmin = getAdminReturnSession();
    const res = await api.adminImpersonateUser(userId);
    // Preserve the original admin token if not already impersonating
    if (!existingAdmin && currentToken && user) {
      setAdminReturnSession(currentToken, user.email);
      setImpersonatedByEmail(user.email);
    }
    setAuthToken(res.access_token);
    setUser(res.user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isImpersonating: Boolean(impersonatedByEmail),
        impersonatedByEmail,
        login,
        register,
        impersonateUser,
        exitImpersonation,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
