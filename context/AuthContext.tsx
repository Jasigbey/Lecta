import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { safeStorage } from '../lib/storage';
import { Session, User } from '@supabase/supabase-js';
import { setMonitoringUser } from '../lib/logger';

type Role = 'student' | 'rep' | 'lecturer';

interface AuthContextType {
  role: Role;
  isAuthenticated: boolean;
  isSigningOut: boolean;
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  logout: () => Promise<void>;
  clearSigningOut: () => void;
}

const VALID_ROLES: Role[] = ['student', 'rep', 'lecturer'];

// Role is authoritative only in public.profiles (protected by RLS + trigger).
// user_metadata is user-editable and must never be trusted for authorization.
// Reps/lecturers only get elevated UI once an admin has verified them.
async function fetchTrustedRole(userId: string): Promise<Role> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('role, is_verified')
      .eq('id', userId)
      .maybeSingle();
    if (error || !data) return 'student';
    const r = data.role as Role;
    if (!VALID_ROLES.includes(r)) return 'student';
    if ((r === 'rep' || r === 'lecturer') && !data.is_verified) return 'student';
    return r;
  } catch {
    return 'student';
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role>('student');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Get initial session (honoring "Keep me signed in" preference on cold launch)
    (async () => {
      try {
        const [{ data: { session } }, keepSignedInPref] = await Promise.all([
          supabase.auth.getSession(),
          safeStorage.getItem('@lecta_keep_signed_in'),
        ]);

        if (session && keepSignedInPref === 'false') {
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {}
          setSession(null);
          setUser(null);
          setRole('student');
          setIsAuthenticated(false);
        } else {
          setSession(session);
          setUser(session?.user ?? null);
          if (session?.user) {
            setIsAuthenticated(true);
            setRole(await fetchTrustedRole(session.user.id));
          }
        }
      } finally {
        setIsLoading(false);
      }
    })();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setMonitoringUser(session?.user?.id ?? null);
      setSession(session);
      setUser(session?.user ?? null);
      setIsAuthenticated(!!session);
      if (session?.user) {
         setIsSigningOut(false);
         // Defer to avoid calling Supabase inside the auth callback (can deadlock)
         const uid = session.user.id;
         setTimeout(() => {
           fetchTrustedRole(uid).then(setRole);
         }, 0);
      } else {
         setRole('student');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const clearSigningOut = () => {
    setIsSigningOut(false);
  };

  const logout = async () => {
    setIsSigningOut(true);
    // Detach this device's push token from the account being signed out, so the
    // device doesn't keep receiving (duplicate) pushes for an account it left.
    const uid = user?.id;
    if (uid) {
      await Promise.race([
        supabase.from('profiles').update({ push_token: null }).eq('id', uid).then(() => {}, () => {}),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
    }
    setSession(null);
    setUser(null);
    setRole('student');
    setIsAuthenticated(false);
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      try {
        await supabase.auth.signOut();
      } catch {}
    }
  };

  return (
    <AuthContext.Provider value={{ role, isAuthenticated, isSigningOut, user, session, isLoading, logout, clearSigningOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
