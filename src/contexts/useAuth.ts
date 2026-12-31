import { createContext, useContext } from 'react';

export interface AuthContextType {
  isAuthenticated: boolean;
  /** A stored session is being resumed on app load. */
  isLoading: boolean;
  /** A click sign-in is waiting for the node's window. The signed-out page stays on screen. */
  isSigningIn: boolean;
  /** A stored session could not be resumed because the node gave no answer: it is kept, and can be tried again. */
  resumeFailed: boolean;
  /** Why: the answer started to arrive and then stopped, so the connection on this side is too weak (errorText.ts `isSlowLine`). */
  resumeSlow: boolean;
  /** Tries the stored session again. */
  retryResume: () => void;
  /** Goes to the sign-in page instead. The stored session stays until someone signs in. */
  leaveResume: () => void;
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
