import React, { useEffect } from 'react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { reducer, type RootState } from '../../../store';
import { setDemoVisitor, VISITOR_USER } from '../../../services/demo/pilot';

// A store of its own that never changes: whatever a screen dispatches here is
// lost, and the app's own store stays signed out.
const state: RootState = { ...configureStore({ reducer }).getState(), user: VISITOR_USER };
const visitorStore = configureStore({ reducer: (): RootState => state });

/**
 * Shows the sample round to someone who is not signed in, as the invented
 * member Sam Holm. App.tsx mounts it signed out and in demo mode, and nowhere
 * else; leaving the demo unmounts it, and nothing of it stays.
 */
const DemoVisitor: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // While rendering, like the data layer: before any page below reads.
  setDemoVisitor(true);
  useEffect(() => {
    setDemoVisitor(true);
    return () => setDemoVisitor(false);
  }, []);
  return <Provider store={visitorStore}>{children}</Provider>;
};

export default DemoVisitor;
