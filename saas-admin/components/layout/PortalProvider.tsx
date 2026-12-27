'use client';
import { Portal } from '../../lib/client';
export function PortalProvider({ value, children }: { value: string; children: React.ReactNode }) {
  return <Portal.Provider value={value}>{children}</Portal.Provider>;
}
