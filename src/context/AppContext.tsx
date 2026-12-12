import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { STORAGE_KEYS, DEFAULT_CONFIG, sanitizeImportedBackup, diffDaysUTC } from '../lib/constants';
import { useAuth } from './AuthContext';
import { db } from '../lib/firebase';
import { doc, getDoc, getDocs, setDoc, updateDoc, collection, onSnapshot, writeBatch } from 'firebase/firestore';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline';

export type PendingCloudRestore = {
  email: string;
  cloudTurnCount: number;
  cloudExtrasCount: number;
  cloudYears: string[];
  localTurnCount: number;
  localExtrasCount: number;
  hasLocalChanges: boolean;
  cloudProfile: {
    patron?: number[];
    start?: string;
    config?: Record<string, any>;
  } | null;
  cloudData: Record<string, number>;
  cloudExtras: Record<string, number>;
};

type AppState = {
  data: Record<string, number>;
  extras: Record<string, number>;
  config: Record<string, any>;
  patron: number[];
  start: string;
};

type AppContextType = {
  state: AppState;
  syncStatus: SyncStatus;
  syncNotice: string | null;
  pendingCloudRestore: PendingCloudRestore | null;
  clearSyncNotice: () => void;
  confirmCloudRestore: (mode: 'restore' | 'merge') => Promise<void>;
  cancelCloudRestore: () => Promise<void>;
  updateData: (date: string, type: number) => void;
  updateExtra: (date: string, hours: number) => void;
  updateConfig: (year: string, newConfig: any) => void;
  updateMonthConfig: (year: string, month: string, monthParams: any, baseYearConfig?: any) => void;
  updatePatron: (index: number, value: number) => void;
  updateStart: (date: string) => void;
  applyPatron: (year: number, refMonday: Date) => void;
  resetYear: (year: number) => void;
  restoreYearSnapshot: (year: number, yearData: Record<string, number>) => Promise<void>;
  importData: (importedData: any) => boolean;
  clearAllLocalData: () => void;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

async function commitOperationsInChunks(operations: Array<(batch: ReturnType<typeof writeBatch>) => void>) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach(op => op(batch));
    await batch.commit();
  }
}

function sanitizeForFirestore(value: any): any {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (Array.isArray(value)) {
    return value.map(item => sanitizeForFirestore(item));
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, any> = {};
    Object.entries(value).forEach(([k, v]) => {
      if (v !== undefined) {
        clean[k] = sanitizeForFirestore(v);
      }
    });
    return clean;
  }
  return value;
}

function buildValidUserDoc(s: AppState) {
  const patron42 = Array.isArray(s.patron) && s.patron.length === 42
    ? s.patron.map(v => (v === 1 ? 1 : 0))
    : new Array(42).fill(0);
  const startStr = typeof s.start === 'string' && s.start.length <= 20 && s.start.length > 0
    ? s.start
    : '2026-01-01';
  const cleanConfig = sanitizeForFirestore(s.config || {});
  return {
    patron: patron42,
    start: startStr,
    config: cleanConfig,
  };
}

function getDefaultAppState(): AppState {
  const currentYear = new Date().getFullYear().toString();
  return {
    data: {},
    extras: {},
    config: { [currentYear]: { ...DEFAULT_CONFIG } },
    patron: new Array(42).fill(0),
    start: '2026-01-01',
  };
}

function loadLocalSnapshot(): AppState {
  let data: Record<string, number> = {};
  let extras: Record<string, number> = {};
  let patron: number[] = new Array(42).fill(0);
  let start = '2026-01-01';
  let config: Record<string, any> = {};

  try {
    data = JSON.parse(localStorage.getItem(STORAGE_KEYS.DATA) || '{}') || {};
    extras = JSON.parse(localStorage.getItem(STORAGE_KEYS.EXTRAS) || '{}') || {};
    const parsedPatron = JSON.parse(localStorage.getItem(STORAGE_KEYS.PATRON) || 'null');
    if (Array.isArray(parsedPatron) && parsedPatron.length === 42) {
      patron = parsedPatron;
    }
    start = localStorage.getItem(STORAGE_KEYS.START) || '2026-01-01';
    config = JSON.parse(localStorage.getItem(STORAGE_KEYS.CONFIG) || '{}') || {};
  } catch (e) {
    console.error('Error loading LocalStorage', e);
  }

  const currentYear = new Date().getFullYear().toString();
  if (config.salario !== undefined) {
    config = { [currentYear]: config };
  } else if (Object.keys(config).length === 0) {
    config = { [currentYear]: { ...DEFAULT_CONFIG } };
  }

  return { data, extras, config, patron, start };
}

function persistLocal(updated: AppState) {
  try {
    localStorage.setItem(STORAGE_KEYS.DATA, JSON.stringify(updated.data));
    localStorage.setItem(STORAGE_KEYS.EXTRAS, JSON.stringify(updated.extras));
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(updated.config));
    localStorage.setItem(STORAGE_KEYS.PATRON, JSON.stringify(updated.patron));
    localStorage.setItem(STORAGE_KEYS.START, updated.start);
  } catch {
    // Ignorar en modos privados sin cuota
  }
}

export function clearLocalUserStorage() {
  try {
    localStorage.removeItem(STORAGE_KEYS.DATA);
    localStorage.removeItem(STORAGE_KEYS.EXTRAS);
    localStorage.removeItem(STORAGE_KEYS.CONFIG);
    localStorage.removeItem(STORAGE_KEYS.PATRON);
    localStorage.removeItem(STORAGE_KEYS.START);
    localStorage.removeItem(STORAGE_KEYS.DIRTY_OFFLINE);
    localStorage.removeItem(STORAGE_KEYS.LAST_SYNCED_UID);
  } catch {
    // Ignorar
  }
}

function markDirtyOffline() {
  try {
    localStorage.setItem(STORAGE_KEYS.DIRTY_OFFLINE, '1');
  } catch {}
}

function isDirtyOffline(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.DIRTY_OFFLINE) === '1';
  } catch {
    return false;
  }
}

function clearDirtyOffline() {
  try {
    localStorage.removeItem(STORAGE_KEYS.DIRTY_OFFLINE);
  } catch {}
}

function getLastSyncedUid(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.LAST_SYNCED_UID);
  } catch {
    return null;
  }
}

function setLastSyncedUid(uid: string | null) {
  try {
    if (uid) localStorage.setItem(STORAGE_KEYS.LAST_SYNCED_UID, uid);
    else localStorage.removeItem(STORAGE_KEYS.LAST_SYNCED_UID);
  } catch {}
}

export const AppProvider = ({ children }: { children: ReactNode }) => {
  const { user, logout } = useAuth();
  const [state, setState] = useState<AppState>(() => loadLocalSnapshot());
  const stateRef = useRef<AppState>(state);
  const prevUserRef = useRef<typeof user>(user);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [pendingCloudRestore, setPendingCloudRestore] = useState<PendingCloudRestore | null>(null);
  const [approvedUid, setApprovedUid] = useState<string | null>(() => getLastSyncedUid());
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipClearOnCancelRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const showNotice = (msg: string) => {
    setSyncNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setSyncNotice(prev => (prev === msg ? null : prev));
    }, 4500);
  };

  useEffect(() => {
    const handleOffline = () => {
      if (user && approvedUid === user.uid) setSyncStatus('offline');
    };
    const handleOnline = () => {
      if (user && approvedUid === user.uid) setSyncStatus('syncing');
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [user, approvedUid]);

  // Al cerrar sesión explícitamente, limpiar datos locales para privacidad en dispositivos compartidos
  useEffect(() => {
    if (prevUserRef.current && !user) {
      setPendingCloudRestore(null);
      setApprovedUid(null);
      if (skipClearOnCancelRef.current) {
        skipClearOnCancelRef.current = false;
        setSyncStatus('local');
        showNotice('Inicio de sesión cancelado · Se conservan tus datos locales');
      } else {
        clearLocalUserStorage();
        const fresh = getDefaultAppState();
        setState(fresh);
        stateRef.current = fresh;
        setSyncStatus('local');
        showNotice('Sesión cerrada · Datos locales borrados del dispositivo');
      }
    }
    prevUserRef.current = user;
  }, [user]);

  // Paso 1 de sincronización: al detectar una cuenta nueva (o distinta a la aprobada), inspeccionar la nube
  // y pedir confirmación explícita ANTES de restaurar o sobrescribir datos locales.
  useEffect(() => {
    if (!user) {
      setPendingCloudRestore(null);
      setSyncStatus('local');
      return;
    }

    if (approvedUid === user.uid) {
      return;
    }

    let cancelled = false;
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');

    const inspectCloudBeforeRestore = async () => {
      try {
        const userRef = doc(db, 'users', user.uid);
        const turnsRef = collection(db, 'users', user.uid, 'turns');
        const [profileSnap, turnsSnap] = await Promise.all([
          getDoc(userRef),
          getDocs(turnsRef),
        ]);

        if (cancelled) return;

        const cloudData: Record<string, number> = {};
        const cloudExtras: Record<string, number> = {};
        turnsSnap.forEach(docSnap => {
          const turn = docSnap.data();
          if (turn.type) cloudData[docSnap.id] = turn.type;
          if (turn.extraHours) cloudExtras[docSnap.id] = turn.extraHours;
        });

        const cloudProfile = profileSnap.exists() ? (profileSnap.data() as any) : null;
        const cloudYears = Object.keys(cloudProfile?.config || {}).sort();
        const localSnap = stateRef.current;

        setPendingCloudRestore({
          email: user.email || 'Cuenta de Google',
          cloudTurnCount: Object.keys(cloudData).length,
          cloudExtrasCount: Object.keys(cloudExtras).length,
          cloudYears,
          localTurnCount: Object.keys(localSnap.data).length,
          localExtrasCount: Object.keys(localSnap.extras).length,
          hasLocalChanges: isDirtyOffline() || Object.keys(localSnap.data).length > 0 || Object.keys(localSnap.extras).length > 0,
          cloudProfile,
          cloudData,
          cloudExtras,
        });
        setSyncStatus('local');
      } catch (err) {
        console.warn('Error inspeccionando datos en la nube:', err);
        if (!cancelled) {
          setSyncStatus('offline');
          showNotice('No se pudo consultar la nube (sin conexión o permiso denegado)');
        }
      }
    };

    inspectCloudBeforeRestore();

    return () => {
      cancelled = true;
    };
  }, [user, approvedUid]);

  // Paso 2: listeners en tiempo real solo después de que el usuario confirme la sincronización de esta cuenta
  useEffect(() => {
    if (!user || approvedUid !== user.uid) {
      return;
    }

    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');

    const userRef = doc(db, 'users', user.uid);
    const unsubProfile = onSnapshot(
      userRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const cloudSettings = docSnap.data();
          setState(prev => {
            const next: AppState = {
              ...prev,
              patron: Array.isArray(cloudSettings.patron) && cloudSettings.patron.length === 42 ? cloudSettings.patron : prev.patron,
              start: typeof cloudSettings.start === 'string' ? cloudSettings.start : prev.start,
              config: cloudSettings.config || prev.config,
            };
            persistLocal(next);
            return next;
          });
        }
        setSyncStatus(docSnap.metadata.fromCache && !navigator.onLine ? 'offline' : 'synced');
      },
      (err) => {
        console.warn('Firestore profile listener error:', err);
        setSyncStatus('offline');
      }
    );

    const turnsRef = collection(db, 'users', user.uid, 'turns');
    const unsubTurns = onSnapshot(
      turnsRef,
      (querySnap) => {
        const cloudData: Record<string, number> = {};
        const cloudExtras: Record<string, number> = {};

        querySnap.forEach(docSnap => {
          const turn = docSnap.data();
          if (turn.type) cloudData[docSnap.id] = turn.type;
          if (turn.extraHours) cloudExtras[docSnap.id] = turn.extraHours;
        });

        setState(prev => {
          const next: AppState = { ...prev, data: cloudData, extras: cloudExtras };
          persistLocal(next);
          return next;
        });

        setSyncStatus(querySnap.metadata.fromCache && !navigator.onLine ? 'offline' : 'synced');
      },
      (err) => {
        console.warn('Firestore turns listener error:', err);
        setSyncStatus('offline');
      }
    );

    return () => {
      unsubProfile();
      unsubTurns();
    };
  }, [user, approvedUid]);

  const confirmCloudRestore = async (mode: 'restore' | 'merge') => {
    if (!user || !pendingCloudRestore) return;
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');

    const localSnap = stateRef.current;
    const userRef = doc(db, 'users', user.uid);
    const cloudProfile = pendingCloudRestore.cloudProfile;

    try {
      if (mode === 'merge') {
        const mergedData = { ...pendingCloudRestore.cloudData, ...localSnap.data };
        const mergedExtras = { ...pendingCloudRestore.cloudExtras, ...localSnap.extras };
        const mergedConfig = {
          ...(cloudProfile?.config || {}),
          ...(localSnap.config || {}),
        };
        const next: AppState = {
          data: mergedData,
          extras: mergedExtras,
          patron: localSnap.patron,
          start: localSnap.start,
          config: mergedConfig,
        };
        setState(next);
        persistLocal(next);
        await setDoc(userRef, buildValidUserDoc(next));

        const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
        const allDates = new Set([
          ...Object.keys(localSnap.data),
          ...Object.keys(localSnap.extras),
        ]);
        allDates.forEach(date => {
          const payload: Record<string, number> = {};
          const t = Math.trunc(Number(mergedData[date] || 0));
          const e = Number(mergedExtras[date] || 0);
          if (t >= 1 && t <= 6) payload.type = t;
          if (Number.isFinite(e) && e !== 0 && e >= -24 && e <= 24) payload.extraHours = e;
          if (Object.keys(payload).length > 0) {
            ops.push(b => b.set(doc(db, 'users', user.uid, 'turns', date), payload, { merge: true }));
          }
        });
        if (ops.length > 0) {
          await commitOperationsInChunks(ops);
        }
        clearDirtyOffline();
        showNotice(`✓ Sincronización activada · Datos fusionados (${ops.length} días subidos)`);
      } else {
        // Restaurar estrictamente desde la nube (si la nube aún está vacía, inicializar perfil vacío en nube)
        const next: AppState = cloudProfile
          ? {
              data: pendingCloudRestore.cloudData,
              extras: pendingCloudRestore.cloudExtras,
              patron: Array.isArray(cloudProfile.patron) && cloudProfile.patron.length === 42
                ? cloudProfile.patron
                : new Array(42).fill(0),
              start: typeof cloudProfile.start === 'string' ? cloudProfile.start : '2026-01-01',
              config: cloudProfile.config || getDefaultAppState().config,
            }
          : {
              ...getDefaultAppState(),
              data: pendingCloudRestore.cloudData,
              extras: pendingCloudRestore.cloudExtras,
            };

        if (!cloudProfile) {
          await setDoc(userRef, buildValidUserDoc(next));
        }

        setState(next);
        persistLocal(next);
        clearDirtyOffline();
        showNotice(`✓ Datos de la nube restaurados (${Object.keys(next.data).length} días)`);
      }

      setLastSyncedUid(user.uid);
      setApprovedUid(user.uid);
      setPendingCloudRestore(null);
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (err) {
      console.error('Error al confirmar restauración de la nube:', err);
      setSyncStatus('offline');
      showNotice('Error al sincronizar con la nube. Inténtalo de nuevo.');
    }
  };

  const cancelCloudRestore = async () => {
    skipClearOnCancelRef.current = true;
    setPendingCloudRestore(null);
    await logout().catch(() => {});
  };

  const isSyncActive = Boolean(user && approvedUid === user.uid);

  // Escritura granular por campos para que ningún dispositivo pise los datos del otro
  const patchUserFields = async (fields: Record<string, any>, fullFallbackState: AppState) => {
    if (!isSyncActive || !user) {
      markDirtyOffline();
      return;
    }
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
    const userRef = doc(db, 'users', user.uid);
    try {
      await updateDoc(userRef, sanitizeForFirestore(fields));
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (e: any) {
      if (e?.code === 'not-found') {
        try {
          await setDoc(userRef, buildValidUserDoc(fullFallbackState));
          setSyncStatus(navigator.onLine ? 'synced' : 'offline');
          return;
        } catch (err) {
          console.warn('Fallback setDoc user failed:', err);
        }
      }
      console.warn('Patch user fields error:', e);
      setSyncStatus('offline');
    }
  };

  const updateData = async (date: string, type: number) => {
    const cleanType = Math.max(0, Math.min(6, Math.trunc(Number(type)) || 0));
    const prevExtrasForDay = stateRef.current.extras[date];

    setState(prev => {
      const nextData = { ...prev.data };
      if (cleanType === 0) delete nextData[date];
      else nextData[date] = cleanType;
      const next = { ...prev, data: nextData };
      persistLocal(next);
      return next;
    });

    if (!isSyncActive || !user) {
      markDirtyOffline();
      return;
    }

    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
    const turnRef = doc(db, 'users', user.uid, 'turns', date);
    try {
      if (cleanType === 0) {
        if (prevExtrasForDay) {
          await updateDoc(turnRef, { type: 0 });
        } else {
          const turnSnap = await getDoc(turnRef);
          if (turnSnap.exists() && turnSnap.data().extraHours) {
            await updateDoc(turnRef, { type: 0 });
          } else {
            const batch = writeBatch(db);
            batch.delete(turnRef);
            await batch.commit();
          }
        }
      } else {
        await setDoc(turnRef, { type: cleanType }, { merge: true });
      }
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (e) {
      console.warn('Sync turn error:', e);
      setSyncStatus('offline');
    }
  };

  const updateExtra = async (date: string, hours: number) => {
    const cleanHours = !Number.isFinite(hours) || hours === 0
      ? 0
      : Math.max(-24, Math.min(24, hours));
    const prevTypeForDay = stateRef.current.data[date];

    setState(prev => {
      const nextExtras = { ...prev.extras };
      if (cleanHours === 0) delete nextExtras[date];
      else nextExtras[date] = cleanHours;
      const next = { ...prev, extras: nextExtras };
      persistLocal(next);
      return next;
    });

    if (!isSyncActive || !user) {
      markDirtyOffline();
      return;
    }

    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
    const turnRef = doc(db, 'users', user.uid, 'turns', date);
    try {
      if (cleanHours === 0) {
        if (prevTypeForDay) {
          await updateDoc(turnRef, { extraHours: 0 });
        } else {
          const turnSnap = await getDoc(turnRef);
          if (turnSnap.exists() && turnSnap.data().type) {
            await updateDoc(turnRef, { extraHours: 0 });
          } else {
            const batch = writeBatch(db);
            batch.delete(turnRef);
            await batch.commit();
          }
        }
      } else {
        await setDoc(turnRef, { extraHours: cleanHours }, { merge: true });
      }
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (e) {
      console.warn('Sync extra error:', e);
      setSyncStatus('offline');
    }
  };

  const updateConfig = (year: string, newConfig: any) => {
    const cleanYearConf = sanitizeForFirestore(newConfig);
    const updated: AppState = {
      ...stateRef.current,
      config: { ...stateRef.current.config, [year]: cleanYearConf },
    };
    setState(updated);
    persistLocal(updated);
    patchUserFields({ [`config.${year}`]: cleanYearConf }, updated);
  };

  const updateMonthConfig = (year: string, month: string, monthParams: any, baseYearConfig?: any) => {
    const cleanMonthParams = sanitizeForFirestore(monthParams);
    const prevYearConf = baseYearConfig || stateRef.current.config[year] || { ...DEFAULT_CONFIG };
    const nextYearConf = {
      ...prevYearConf,
      mesesParams: {
        ...(prevYearConf.mesesParams || {}),
        [month]: cleanMonthParams,
      },
    };
    const updated: AppState = {
      ...stateRef.current,
      config: { ...stateRef.current.config, [year]: nextYearConf },
    };
    setState(updated);
    persistLocal(updated);

    if (stateRef.current.config[year]) {
      patchUserFields({ [`config.${year}.mesesParams.${month}`]: cleanMonthParams }, updated);
    } else {
      patchUserFields({ [`config.${year}`]: nextYearConf }, updated);
    }
  };

  const updatePatron = (index: number, value: number) => {
    const newPatron = [...stateRef.current.patron];
    newPatron[index] = value === 1 ? 1 : 0;
    const updated: AppState = { ...stateRef.current, patron: newPatron };
    setState(updated);
    persistLocal(updated);
    patchUserFields({ patron: newPatron }, updated);
  };

  const updateStart = (date: string) => {
    const updated: AppState = { ...stateRef.current, start: date };
    setState(updated);
    persistLocal(updated);
    patchUserFields({ start: date }, updated);
  };

  const applyPatron = async (year: number, refMonday: Date) => {
    const yearPrefix = `${year}-`;
    const prevData = stateRef.current.data;
    const prevExtras = stateRef.current.extras;
    const newData = { ...prevData };
    const oldYearDates: string[] = [];

    Object.keys(newData).forEach(key => {
      if (key.startsWith(yearPrefix)) {
        delete newData[key];
        oldYearDates.push(key);
      }
    });

    const d = new Date(year, 0, 1, 12, 0, 0);
    const end = new Date(year, 11, 31, 12, 0, 0);
    const updates: Record<string, number> = {};

    while (d <= end) {
      const diff = diffDaysUTC(d, refMonday);
      let pIdx = diff % 42;
      if (pIdx < 0) pIdx += 42;

      if (stateRef.current.patron[pIdx] !== 1) {
        const w = d.getDay();
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const type = (w === 0 || w === 6) ? 2 : 1;
        newData[dateStr] = type;
        updates[dateStr] = type;
      }
      d.setDate(d.getDate() + 1);
    }

    const updatedState: AppState = { ...stateRef.current, data: newData };
    setState(updatedState);
    persistLocal(updatedState);

    if (!isSyncActive || !user) {
      markDirtyOffline();
      return;
    }

    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
    const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
    oldYearDates.forEach(date => {
      if (!updates[date]) {
        const ref = doc(db, 'users', user.uid, 'turns', date);
        if (prevExtras[date]) {
          ops.push(b => b.set(ref, { type: 0 }, { merge: true }));
        } else {
          ops.push(b => b.delete(ref));
        }
      }
    });
    Object.entries(updates).forEach(([date, type]) => {
      const ref = doc(db, 'users', user.uid, 'turns', date);
      ops.push(b => b.set(ref, { type }, { merge: true }));
    });
    try {
      await commitOperationsInChunks(ops);
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (e) {
      console.error('Error applying patron to Firestore:', e);
      setSyncStatus('offline');
    }
  };

  const resetYear = async (year: number) => {
    const yearPrefix = `${year}-`;
    const newData = { ...stateRef.current.data };
    const prevExtras = stateRef.current.extras;
    const toClear: string[] = [];

    Object.keys(newData).forEach(key => {
      if (key.startsWith(yearPrefix)) {
        delete newData[key];
        toClear.push(key);
      }
    });

    const updatedState: AppState = { ...stateRef.current, data: newData };
    setState(updatedState);
    persistLocal(updatedState);

    if (!isSyncActive || !user) {
      markDirtyOffline();
      return;
    }

    if (toClear.length > 0) {
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      const ops = toClear.map(date => (b: ReturnType<typeof writeBatch>) => {
        const ref = doc(db, 'users', user.uid, 'turns', date);
        if (prevExtras[date]) {
          b.set(ref, { type: 0 }, { merge: true });
        } else {
          b.delete(ref);
        }
      });
      try {
        await commitOperationsInChunks(ops);
        setSyncStatus(navigator.onLine ? 'synced' : 'offline');
      } catch (e) {
        console.error('Error resetting year in Firestore:', e);
        setSyncStatus('offline');
      }
    }
  };

  const restoreYearSnapshot = async (year: number, yearData: Record<string, number>) => {
    const yearPrefix = `${year}-`;
    const prevExtras = stateRef.current.extras;
    const currentData = { ...stateRef.current.data };
    const removedDates: string[] = [];

    Object.keys(currentData).forEach(key => {
      if (key.startsWith(yearPrefix)) {
        delete currentData[key];
        if (!yearData[key]) removedDates.push(key);
      }
    });

    Object.entries(yearData).forEach(([date, type]) => {
      if (date.startsWith(yearPrefix) && type >= 1 && type <= 6) {
        currentData[date] = type;
      }
    });

    const updatedState: AppState = { ...stateRef.current, data: currentData };
    setState(updatedState);
    persistLocal(updatedState);

    if (!isSyncActive || !user) {
      markDirtyOffline();
      return;
    }

    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
    const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
    removedDates.forEach(date => {
      const ref = doc(db, 'users', user.uid, 'turns', date);
      if (prevExtras[date]) {
        ops.push(b => b.set(ref, { type: 0 }, { merge: true }));
      } else {
        ops.push(b => b.delete(ref));
      }
    });
    Object.entries(yearData).forEach(([date, type]) => {
      if (date.startsWith(yearPrefix) && type >= 1 && type <= 6) {
        const ref = doc(db, 'users', user.uid, 'turns', date);
        ops.push(b => b.set(ref, { type }, { merge: true }));
      }
    });

    try {
      if (ops.length > 0) await commitOperationsInChunks(ops);
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (e) {
      console.error('Error restoring year snapshot in Firestore:', e);
      setSyncStatus('offline');
    }
  };

  const importData = (importedData: any): boolean => {
    const sanitized = sanitizeImportedBackup(importedData);
    if (!sanitized) return false;

    const prev = stateRef.current;
    const updated: AppState = {
      data: sanitized.data !== undefined ? sanitized.data : prev.data,
      extras: sanitized.extras !== undefined ? sanitized.extras : prev.extras,
      patron: sanitized.patron !== undefined ? sanitized.patron : prev.patron,
      start: sanitized.start !== undefined ? sanitized.start : prev.start,
      config: sanitized.config !== undefined ? sanitizeForFirestore(sanitized.config) : prev.config,
    };

    setState(updated);
    persistLocal(updated);

    if (!isSyncActive || !user) {
      markDirtyOffline();
      return true;
    }

    patchUserFields(buildValidUserDoc(updated), updated);
    const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
    const nextDates = new Set([
      ...Object.keys(updated.data || {}),
      ...Object.keys(updated.extras || {}),
    ]);
    const prevDates = new Set([
      ...Object.keys(prev.data || {}),
      ...Object.keys(prev.extras || {}),
    ]);

    prevDates.forEach(date => {
      if (!nextDates.has(date)) {
        ops.push(b => b.delete(doc(db, 'users', user.uid, 'turns', date)));
      }
    });

    nextDates.forEach(date => {
      const payload: Record<string, number> = {};
      const t = Math.trunc(Number(updated.data[date] || 0));
      const e = Number(updated.extras[date] || 0);
      if (t >= 1 && t <= 6) payload.type = t;
      if (Number.isFinite(e) && e !== 0 && e >= -24 && e <= 24) payload.extraHours = e;
      if (Object.keys(payload).length > 0) {
        ops.push(b => b.set(doc(db, 'users', user.uid, 'turns', date), payload));
      } else {
        ops.push(b => b.delete(doc(db, 'users', user.uid, 'turns', date)));
      }
    });
    if (ops.length > 0) {
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      commitOperationsInChunks(ops)
        .then(() => setSyncStatus(navigator.onLine ? 'synced' : 'offline'))
        .catch((err) => {
          console.error('Import Firestore error:', err);
          setSyncStatus('offline');
        });
    }

    return true;
  };

  const clearAllLocalData = () => {
    clearLocalUserStorage();
    const fresh = getDefaultAppState();
    setState(fresh);
    stateRef.current = fresh;
    showNotice('Datos locales borrados del dispositivo');
  };

  return (
    <AppContext.Provider
      value={{
        state,
        syncStatus,
        syncNotice,
        pendingCloudRestore,
        clearSyncNotice: () => setSyncNotice(null),
        confirmCloudRestore,
        cancelCloudRestore,
        updateData,
        updateExtra,
        updateConfig,
        updateMonthConfig,
        updatePatron,
        updateStart,
        applyPatron,
        resetYear,
        restoreYearSnapshot,
        importData,
        clearAllLocalData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useAppContext must be used within AppProvider');
  return context;
};
