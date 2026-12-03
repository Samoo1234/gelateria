import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { auditService } from '../services/auditService';

export interface EmployeeUser {
  id: string;
  name: string;
  role: 'Administrador' | 'Gerente' | 'Produção' | 'Caixa' | string;
  email?: string | null;
  status: 'Active' | 'Inactive' | string;
}

interface AuthContextType {
  user: EmployeeUser | null;
  loading: boolean;
  loginWithPin: (pin: string) => Promise<{ success: boolean; message?: string }>;
  loginWithEmail: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  switchUser: (pin: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
  hasRole: (allowedRoles: string[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LEGACY_STORAGE_KEY = 'gelato_manager_auth_user';

async function extractFunctionErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (!error || typeof error !== 'object') return fallback;
  const errObj = error as { message?: string; context?: Response };
  if (errObj.context && typeof errObj.context.json === 'function') {
    try {
      const body = await errObj.context.clone().json();
      if (body && typeof body.error === 'string' && body.error.trim()) {
        return body.error;
      }
    } catch {
      // ignora erro ao ler JSON de resposta
    }
  }
  return errObj.message || fallback;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<EmployeeUser | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchMyProfile = useCallback(async (): Promise<EmployeeUser | null> => {
    const { data, error } = await supabase.rpc('get_my_employee_profile');
    if (error || !data || data.length === 0) {
      return null;
    }
    const row = data[0];
    return {
      id: row.id,
      name: row.name,
      role: row.role,
      email: row.email,
      status: row.status,
    };
  }, []);

  useEffect(() => {
    let active = true;
    // Remove qualquer sessão legada insegura salva em localStorage
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }

    const hydrate = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          if (active) setUser(null);
          return;
        }
        const profile = await fetchMyProfile();
        if (!profile) {
          await supabase.auth.signOut().catch(() => {});
          if (active) setUser(null);
          return;
        }
        if (active) setUser(profile);
      } catch (err) {
        console.error('Falha ao validar sessão autenticada:', err);
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    hydrate();

    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        return;
      }
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        const profile = await fetchMyProfile();
        if (!profile) {
          await supabase.auth.signOut().catch(() => {});
          if (active) setUser(null);
        } else if (active) {
          setUser(profile);
        }
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [fetchMyProfile]);

  const loginWithPin = async (pin: string): Promise<{ success: boolean; message?: string }> => {
    const cleanPin = pin.trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      return { success: false, message: 'Digite um PIN numérico de 4 a 6 dígitos.' };
    }

    try {
      const { data, error } = await supabase.functions.invoke<{
        session?: { access_token: string; refresh_token: string };
        user?: EmployeeUser;
        error?: string;
      }>('pin-login', {
        body: { pin: cleanPin },
      });

      if (error || !data?.session || !data?.user) {
        const msg = await extractFunctionErrorMessage(
          error,
          data?.error || 'PIN incorreto ou operador inativo.'
        );
        return { success: false, message: msg };
      }

      const { error: sessionErr } = await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });

      if (sessionErr) {
        return { success: false, message: 'Não foi possível estabelecer a sessão autenticada.' };
      }

      setUser(data.user);
      return { success: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro ao validar PIN.';
      return { success: false, message };
    }
  };

  const loginWithEmail = async (email: string, password: string): Promise<{ success: boolean; message?: string }> => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      return { success: false, message: 'Preencha email e senha.' };
    }

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (authError) {
        return { success: false, message: 'E-mail ou senha inválidos.' };
      }

      const profile = await fetchMyProfile();
      if (!profile) {
        await supabase.auth.signOut().catch(() => {});
        return {
          success: false,
          message: 'Usuário autenticado não possui colaborador ativo vinculado.',
        };
      }

      setUser(profile);

      auditService.logSecurityEvent(
        'LOGIN_EMAIL_SUCCESS',
        'employees',
        profile.id,
        { email: profile.email, role: profile.role },
        profile.id
      ).catch(() => {});

      return { success: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro no login com e-mail.';
      return { success: false, message };
    }
  };

  const switchUser = async (pin: string): Promise<{ success: boolean; message?: string }> => {
    return loginWithPin(pin);
  };

  const logout = async () => {
    const currentUser = user;
    setUser(null);
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }

    if (currentUser) {
      await auditService
        .logSecurityEvent(
          'LOGOUT',
          'employees',
          currentUser.id,
          { operator: currentUser.name },
          currentUser.id
        )
        .catch(() => {});
    }

    await supabase.auth.signOut().catch(() => {});
  };

  const hasRole = (allowedRoles: string[]): boolean => {
    if (!user) return false;
    const roleLower = (user.role || '').toLowerCase();
    if (roleLower === 'administrador' || roleLower === 'admin') {
      return true;
    }
    return allowedRoles.map((r) => r.toLowerCase()).includes(roleLower);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        loginWithPin,
        loginWithEmail,
        switchUser,
        logout,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser utilizado dentro de um AuthProvider');
  }
  return context;
};
