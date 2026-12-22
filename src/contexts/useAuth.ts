import { createContext, useContext } from 'react';

export interface AuthContextType {
  isAuthenticated: boolean;
  /** A stored session is being resumed on app load. */
  isLoading: boolean;
  /** A click sign-in is waiting for the node's window. The signed-out page stays on screen. */
  isSigningIn: boolean;
  /** From a click: signs in on the user's node (a popup there). */
  login: (serverUrl: string) => Promise<void>;
  logout: () => void;
}

/** Provided by AuthProvider (AuthContext.tsx). */
export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
