import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { validateAndMigrateSave } from '../storage/saveManager';
import type { PlayerSaveState, PonyType } from '../types/rpg';

// Blueprint-synchronized validation constants (matching firebase-blueprint.json verbatim)
const UID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const MAX_DISPLAY_NAME = 48;
const MAX_AVATAR_NAME = 48;
const MAX_ACTIVE_TITLE = 64;
const MAX_EMAIL = 254;
const MAX_PHOTO_URL = 512;
const VALID_PONY_TYPES: readonly PonyType[] = ['Earth Pony', 'Pegasus', 'Unicorn', 'Alicorn'];

function sanitizeBoundedString(raw: unknown, maxLen: number, fallback: string): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = str.length > 0 ? str : fallback;
  return cleaned.slice(0, maxLen);
}

function sanitizeOptionalString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampLevel(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 1;
  return Math.max(1, Math.min(999, n));
}

function normalizePonyType(raw: unknown): PonyType {
  if (typeof raw === 'string' && (VALID_PONY_TYPES as readonly string[]).includes(raw)) {
    return raw as PonyType;
  }
  return 'Unicorn';
}

export type FirebaseCloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface FirebaseCloudSaveEvent {
  uid: string;
  save: PlayerSaveState;
  clientUpdatedAt: number;
  receivedAt: number;
}

interface FirebaseContextValue {
  firebaseUser: User | null;
  firebaseReady: boolean;
  initialCloudHydrationDone: boolean;
  cloudSyncStatus: FirebaseCloudSyncStatus;
  cloudError: string | null;
  latestCloudSave: FirebaseCloudSaveEvent | null;
  signInWithGoogle: () => Promise<User>;
  signOutFirebase: () => Promise<void>;
  syncSaveToFirestore: (save: PlayerSaveState, options?: { force?: boolean }) => Promise<boolean>;
  loadSaveFromFirestore: (userOverride?: User | null) => Promise<PlayerSaveState | null>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [cloudHydratedUid, setCloudHydratedUid] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<FirebaseCloudSyncStatus>('idle');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [latestCloudSave, setLatestCloudSave] = useState<FirebaseCloudSaveEvent | null>(null);
  const lastWrittenClientTsRef = useRef<number>(0);
  const writeQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const lastProfileSignatureRef = useRef<string | null>(null);
  const lastPrivateSignatureRef = useRef<string | null>(null);

  // Serialize Firestore write operations so concurrent login/sync flows never race create vs update
  const enqueueFirestoreWrite = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = writeQueueRef.current.catch(() => undefined).then(task);
    writeQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setFirebaseReady(true);
      if (!user) {
        setCloudHydratedUid(null);
        setCloudSyncStatus('idle');
        setCloudError(null);
        setLatestCloudSave(null);
        lastWrittenClientTsRef.current = 0;
        lastProfileSignatureRef.current = null;
        lastPrivateSignatureRef.current = null;
      }
    });
    return () => unsub();
  }, []);

  // Ensure parent /users/{uid} and /users/{uid}/private/account exist & stay schema-compliant.
  // Uses atomic transactions inside a serialized queue so concurrent callers never race setDoc vs updateDoc.
  const ensureUserProfileDocuments = useCallback(
    async (user: User, save?: PlayerSaveState | null): Promise<void> => {
      if (!user.uid || !UID_PATTERN.test(user.uid) || !user.emailVerified) {
        return;
      }

      return enqueueFirestoreWrite(async () => {
        const userPath = `users/${user.uid}`;
        const userRef = doc(db, 'users', user.uid);
        const displayName = sanitizeBoundedString(
          user.displayName || save?.avatar?.name || 'Equestria Archivist',
          MAX_DISPLAY_NAME,
          'Equestria Archivist'
        );
        const avatarName = sanitizeBoundedString(
          save?.avatar?.name || user.displayName || 'Starlight Spark',
          MAX_AVATAR_NAME,
          'Starlight Spark'
        );
        const ponyType = normalizePonyType(save?.avatar?.ponyType);
        const level = clampLevel(save?.level);
        const activeTitle = sanitizeOptionalString(save?.profileCustomization?.titleId ?? '', MAX_ACTIVE_TITLE);
        const profileSignature = JSON.stringify([user.uid, displayName, avatarName, ponyType, level, activeTitle]);

        // If already bootstrapped for this uid with identical fields (or a generic null-save bootstrap after real save sync), skip redundant write
        const alreadyInitializedForUid =
          lastProfileSignatureRef.current !== null && lastProfileSignatureRef.current.startsWith(`["${user.uid}",`);
        const shouldWriteProfile =
          lastProfileSignatureRef.current !== profileSignature && !(save == null && alreadyInitializedForUid);

        if (shouldWriteProfile) {
          try {
            await runTransaction(db, async (tx) => {
              const snap = await tx.get(userRef);
              if (!snap.exists()) {
                tx.set(userRef, {
                  uid: user.uid,
                  displayName,
                  avatarName,
                  ponyType,
                  level,
                  activeTitle,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              } else {
                tx.update(userRef, {
                  displayName,
                  avatarName,
                  ponyType,
                  level,
                  activeTitle,
                  updatedAt: serverTimestamp(),
                });
              }
            });
            lastProfileSignatureRef.current = profileSignature;
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, userPath);
          }
        }

        // Owner-isolated PII document (/users/{uid}/private/account)
        if (user.email) {
          const privatePath = `users/${user.uid}/private/account`;
          const privateRef = doc(db, 'users', user.uid, 'private', 'account');
          const safeEmail = sanitizeBoundedString(user.email, MAX_EMAIL, 'player@equestria.app');
          const safePhotoUrl = sanitizeOptionalString(user.photoURL ?? '', MAX_PHOTO_URL);
          const privateSignature = JSON.stringify([user.uid, safeEmail, safePhotoUrl]);

          if (lastPrivateSignatureRef.current !== privateSignature) {
            try {
              await runTransaction(db, async (tx) => {
                const privSnap = await tx.get(privateRef);
                if (!privSnap.exists()) {
                  tx.set(privateRef, {
                    uid: user.uid,
                    email: safeEmail,
                    photoUrl: safePhotoUrl,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                } else {
                  tx.update(privateRef, {
                    email: safeEmail,
                    photoUrl: safePhotoUrl,
                    updatedAt: serverTimestamp(),
                  });
                }
              });
              lastPrivateSignatureRef.current = privateSignature;
            } catch (error) {
              handleFirestoreError(error, OperationType.WRITE, privatePath);
            }
          }
        }
      });
    },
    [enqueueFirestoreWrite]
  );

  // Attach real-time onSnapshot listener ONLY when auth is ready & user is authenticated & verified
  useEffect(() => {
    if (!firebaseReady || !firebaseUser || !firebaseUser.emailVerified || !UID_PATTERN.test(firebaseUser.uid)) {
      return;
    }

    let cancelled = false;
    let unsubSnapshot: (() => void) | null = null;
    const savePath = `users/${firebaseUser.uid}/saves/primary`;

    void (async () => {
      try {
        await ensureUserProfileDocuments(firebaseUser, null);
        if (cancelled) return;
        const saveRef = doc(db, 'users', firebaseUser.uid, 'saves', 'primary');
        unsubSnapshot = onSnapshot(
          saveRef,
          (snapshot) => {
            if (cancelled) return;
            setCloudHydratedUid(firebaseUser.uid);
            if (!snapshot.exists()) return;
            const raw = snapshot.data() as {
              clientUpdatedAt?: number;
              saveData?: unknown;
            };
            const ts = typeof raw.clientUpdatedAt === 'number' ? raw.clientUpdatedAt : 0;
            if (ts > 0 && ts <= lastWrittenClientTsRef.current) {
              return;
            }
            if (raw.saveData && typeof raw.saveData === 'object') {
              try {
                const validated = validateAndMigrateSave(raw.saveData);
                setLatestCloudSave({
                  uid: firebaseUser.uid,
                  save: validated,
                  clientUpdatedAt: ts || validated.updatedAt,
                  receivedAt: Date.now(),
                });
                setCloudSyncStatus('synced');
              } catch (parseErr) {
                console.warn('Ignored malformed Firestore cloud save snapshot:', parseErr);
              }
            }
          },
          (error) => {
            if (!cancelled) {
              setCloudHydratedUid(firebaseUser.uid);
            }
            setCloudSyncStatus('error');
            setCloudError(error.message);
            try {
              handleFirestoreError(error, OperationType.GET, savePath);
            } catch {
              // Error already logged as structured FirestoreErrorInfo
            }
          }
        );
      } catch (err) {
        if (!cancelled) {
          setCloudHydratedUid(firebaseUser.uid);
          setCloudSyncStatus('error');
          setCloudError(err instanceof Error ? err.message : String(err));
        }
      }
    })();

    return () => {
      cancelled = true;
      if (unsubSnapshot) unsubSnapshot();
    };
  }, [firebaseReady, firebaseUser, ensureUserProfileDocuments]);

  const signInWithGoogle = useCallback(async (): Promise<User> => {
    setCloudError(null);
    const credential = await signInWithPopup(auth, googleProvider);
    const user = credential.user;
    await user.getIdToken();
    setFirebaseUser(user);
    await ensureUserProfileDocuments(user, null);
    return user;
  }, [ensureUserProfileDocuments]);

  const signOutFirebase = useCallback(async (): Promise<void> => {
    await signOut(auth);
    setFirebaseUser(null);
    setCloudHydratedUid(null);
    setCloudSyncStatus('idle');
    setCloudError(null);
    setLatestCloudSave(null);
    lastWrittenClientTsRef.current = 0;
    lastProfileSignatureRef.current = null;
    lastPrivateSignatureRef.current = null;
  }, []);

  const loadSaveFromFirestore = useCallback(
    async (userOverride?: User | null): Promise<PlayerSaveState | null> => {
      const user = userOverride ?? auth.currentUser ?? firebaseUser;
      if (!user || !user.emailVerified || !UID_PATTERN.test(user.uid)) {
        return null;
      }
      const savePath = `users/${user.uid}/saves/primary`;
      try {
        await ensureUserProfileDocuments(user, null);
        const saveRef = doc(db, 'users', user.uid, 'saves', 'primary');
        const snap = await getDoc(saveRef);
        setCloudHydratedUid(user.uid);
        if (!snap.exists()) return null;
        const data = snap.data() as { saveData?: unknown; clientUpdatedAt?: number };
        if (!data.saveData || typeof data.saveData !== 'object') return null;
        const migrated = validateAndMigrateSave(data.saveData);
        setCloudSyncStatus('synced');
        return migrated;
      } catch (error) {
        setCloudHydratedUid(user.uid);
        setCloudSyncStatus('error');
        handleFirestoreError(error, OperationType.GET, savePath);
      }
    },
    [firebaseUser, ensureUserProfileDocuments]
  );

  const syncSaveToFirestore = useCallback(
    async (save: PlayerSaveState, options?: { force?: boolean }): Promise<boolean> => {
      const user = auth.currentUser ?? firebaseUser;
      if (!user || !user.emailVerified || !UID_PATTERN.test(user.uid)) {
        return false;
      }
      const clientUpdatedAt = Math.max(1, Math.floor(Number(save.updatedAt) || Date.now()));
      if (!options?.force && clientUpdatedAt <= lastWrittenClientTsRef.current && lastProfileSignatureRef.current !== null) {
        return true;
      }

      setCloudSyncStatus('syncing');
      setCloudError(null);
      const savePath = `users/${user.uid}/saves/primary`;
      try {
        await ensureUserProfileDocuments(user, save);
        await enqueueFirestoreWrite(async () => {
          const saveRef = doc(db, 'users', user.uid, 'saves', 'primary');
          const cleanSave = stripUndefinedDeep(save);
          const schemaVersion = Math.max(1, Math.min(99, Math.floor(Number(cleanSave.version) || 1)));
          await runTransaction(db, async (tx) => {
            const existingSnap = await tx.get(saveRef);
            if (!existingSnap.exists()) {
              tx.set(saveRef, {
                uid: user.uid,
                slotId: 'primary',
                schemaVersion,
                clientUpdatedAt,
                saveData: cleanSave,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              tx.update(saveRef, {
                schemaVersion,
                clientUpdatedAt,
                saveData: cleanSave,
                updatedAt: serverTimestamp(),
              });
            }
          });
          lastWrittenClientTsRef.current = clientUpdatedAt;
        });
        setCloudSyncStatus('synced');
        return true;
      } catch (error) {
        setCloudSyncStatus('error');
        setCloudError(error instanceof Error ? error.message : String(error));
        try {
          handleFirestoreError(error, OperationType.WRITE, savePath);
        } catch {
          return false;
        }
      }
    },
    [firebaseUser, ensureUserProfileDocuments, enqueueFirestoreWrite]
  );

  const initialCloudHydrationDone = Boolean(firebaseUser && cloudHydratedUid === firebaseUser.uid);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      firebaseUser,
      firebaseReady,
      initialCloudHydrationDone,
      cloudSyncStatus,
      cloudError,
      latestCloudSave,
      signInWithGoogle,
      signOutFirebase,
      syncSaveToFirestore,
      loadSaveFromFirestore,
    }),
    [
      firebaseUser,
      firebaseReady,
      initialCloudHydrationDone,
      cloudSyncStatus,
      cloudError,
      latestCloudSave,
      signInWithGoogle,
      signOutFirebase,
      syncSaveToFirestore,
      loadSaveFromFirestore,
    ]
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside a FirebaseProvider');
  }
  return ctx;
}
