'use client';

import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { parseVehicle } from '@/lib/vehicleFinder';
import type { VehicleProfile } from '@/types';

type Selection = {
  vehicle: VehicleProfile | null;
  accountVehicle: VehicleProfile | null;
  browsing: boolean;
  selectVehicle: (car: VehicleProfile | null) => void;
  updateAccountVehicle: (car: VehicleProfile | null) => void;
};

const Context = createContext<Selection | null>(null);
const changeEvent = 'vw-vehicle-change';
function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(changeEvent, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(changeEvent, callback);
  };
}

export function SelectedVehicleProvider({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const key = 'vw-browse-' + (user?.id ?? 'guest');
  const [account, setAccount] = useState<{ id: string; car: VehicleProfile | null }>();
  const [temporary, setTemporary] = useState<{ key: string; car: VehicleProfile | null }>();
  const stored = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key); } catch { return null; }
  }, () => null);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetch('/api/user/vehicle', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!controller.signal.aborted) setAccount({ id: user.id, car: data?.vehicle ?? null });
      }).catch(() => { /* Browsing still works without account data. */ });
    return () => controller.abort();
  }, [user]);

  function selectVehicle(car: VehicleProfile | null) {
    try {
      if (car) localStorage.setItem(key, JSON.stringify(car));
      else localStorage.removeItem(key);
      setTemporary(undefined);
      window.dispatchEvent(new Event(changeEvent));
    } catch {
      setTemporary({ key, car });
    }
  }

  function updateAccountVehicle(car: VehicleProfile | null) {
    if (user) setAccount({ id: user.id, car });
    selectVehicle(null);
  }

  const accountVehicle = user && account?.id === user.id ? account.car : null;
  const local = useMemo(() => parseVehicle(stored), [stored]);
  const selected = temporary?.key === key ? temporary.car : local;
  return (
    <Context.Provider value={{
      vehicle: loading ? null : selected ?? accountVehicle,
      accountVehicle, browsing: !!selected, selectVehicle, updateAccountVehicle,
    }}>
      {children}
    </Context.Provider>
  );
}

export function useSelectedVehicle() {
  const selection = useContext(Context);
  if (!selection) throw new Error('Missing SelectedVehicleProvider');
  return selection;
}
