import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export { firebaseConfig };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

// Keep a reactive log of Firestore operations for the Database Window inspector
export interface DbOperationLog {
  id: string;
  timestamp: string;
  operation: OperationType | 'probe';
  path: string;
  status: 'success' | 'error';
  latencyMs: number;
  detail?: string;
}

type LogListener = (logs: DbOperationLog[]) => void;
let operationLogs: DbOperationLog[] = [];
const listeners = new Set<LogListener>();

export function recordDbOperation(entry: Omit<DbOperationLog, 'id' | 'timestamp'>) {
  const newLog: DbOperationLog = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toLocaleTimeString('vi-VN', { hour12: false }),
  };
  operationLogs = [newLog, ...operationLogs].slice(0, 50);
  listeners.forEach((fn) => fn(operationLogs));
}

export function subscribeDbLogs(fn: LogListener) {
  listeners.add(fn);
  fn(operationLogs);
  return () => {
    listeners.delete(fn);
  };
}

export function clearDbLogs() {
  operationLogs = [];
  listeners.forEach((fn) => fn(operationLogs));
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errMsg = error instanceof Error ? error.message : String(error);
  recordDbOperation({
    operation: operationType,
    path: path || 'unknown',
    status: 'error',
    latencyMs: 0,
    detail: errMsg,
  });

  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  error?: string;
}> {
  const start = performance.now();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    const latencyMs = Math.round(performance.now() - start);
    recordDbOperation({
      operation: 'probe',
      path: '/test/connection',
      status: 'success',
      latencyMs,
      detail: 'getDocFromServer verified online connection',
    });
    return { connected: true, latencyMs };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - start);
    const msg = error instanceof Error ? error.message : String(error);
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      recordDbOperation({
        operation: 'probe',
        path: '/test/connection',
        status: 'error',
        latencyMs,
        detail: 'Client is offline',
      });
      return { connected: false, latencyMs, error: 'Client is offline' };
    }
    // Even if document doesn't exist, reaching the server means connection is live
    recordDbOperation({
      operation: 'probe',
      path: '/test/connection',
      status: 'success',
      latencyMs,
      detail: 'Firestore server reachable',
    });
    return { connected: true, latencyMs, error: msg };
  }
}

// Run initial boot connection check as mandated by Firebase integration guidelines
testFirestoreConnection();
