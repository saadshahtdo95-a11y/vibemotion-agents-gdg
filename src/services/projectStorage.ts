import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AspectRatioKey,
  BrandKit,
  CloudProjectRecord,
  LanguageMode,
  MotionScene,
} from '../types/motion';

const LOCAL_STORAGE_KEY = 'vibemotion_studio_saved_projects_v1';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function readLocalProjects(): CloudProjectRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalProjects(projects: CloudProjectRecord[]) {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(projects.slice(0, 30)));
  } catch {
    // Ignore quota errors in restricted storage environments
  }
}

function generateProjectId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36).slice(-5);
  return `vm_${timePart}_${randomPart}`;
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object' && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

export interface SaveProjectInput {
  id?: string | null;
  title: string;
  aspectRatio: AspectRatioKey;
  languageMode: LanguageMode;
  scenes: MotionScene[];
  brandKit: BrandKit;
  agentSummary?: string;
}

export interface SaveProjectResult {
  record: CloudProjectRecord;
  usedFallbackReason?: string;
}

/**
 * Saves a VibeMotion project to Firebase Firestore (when authenticated) with
 * seamless local Express + browser fallback so guests and offline sessions
 * always get instant saving and shareable ?project=<id> links.
 */
export async function saveProject(input: SaveProjectInput): Promise<SaveProjectResult> {
  const safeId =
    input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id) ? input.id : generateProjectId();
  const cleanTitle = (input.title || 'Untitled Motion Project').trim().slice(0, 140);
  const cleanScenes = stripUndefined(input.scenes.slice(0, 30));
  const totalFrames = Math.max(
    30,
    Math.min(
      18000,
      cleanScenes.reduce((sum, s) => sum + (s.durationInFrames || 150), 0)
    )
  );
  const cleanBrandKit: BrandKit = {
    name: (input.brandKit.name || 'Studio Kit').slice(0, 80),
    primaryColor: (input.brandKit.primaryColor || '#6366F1').slice(0, 20),
    accentColor: (input.brandKit.accentColor || '#10B981').slice(0, 20),
    surfaceColor: (input.brandKit.surfaceColor || '#090A0F').slice(0, 20),
    textColor: (input.brandKit.textColor || '#F8FAFC').slice(0, 20),
  };
  const cleanSummary = input.agentSummary ? input.agentSummary.slice(0, 400) : undefined;
  const now = Date.now();

  const currentUser = auth.currentUser;

  if (currentUser && currentUser.emailVerified) {
    const ownerName = (currentUser.displayName || 'Studio Creator').slice(0, 80);
    const projectPath = `projects/${safeId}`;
    const docRef = doc(db, 'projects', safeId);

    try {
      const existingSnap = await getDoc(docRef);
      const isOwnedUpdate =
        existingSnap.exists() && existingSnap.data()?.ownerId === currentUser.uid;

      const targetId = existingSnap.exists() && !isOwnedUpdate ? generateProjectId() : safeId;
      const targetRef = doc(db, 'projects', targetId);

      if (isOwnedUpdate) {
        const updatePayload: Record<string, unknown> = {
          title: cleanTitle,
          ownerName,
          aspectRatio: input.aspectRatio,
          languageMode: input.languageMode,
          sceneCount: cleanScenes.length,
          totalFrames,
          scenes: cleanScenes,
          brandKit: cleanBrandKit,
          updatedAt: serverTimestamp(),
        };
        if (cleanSummary) {
          updatePayload.agentSummary = cleanSummary;
        }
        await updateDoc(targetRef, updatePayload);
      } else {
        const createPayload: Record<string, unknown> = {
          id: targetId,
          title: cleanTitle,
          ownerId: currentUser.uid,
          ownerName,
          aspectRatio: input.aspectRatio,
          languageMode: input.languageMode,
          sceneCount: cleanScenes.length,
          totalFrames,
          scenes: cleanScenes,
          brandKit: cleanBrandKit,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanSummary) {
          createPayload.agentSummary = cleanSummary;
        }
        await setDoc(targetRef, createPayload);
      }

      const record: CloudProjectRecord = {
        id: targetId,
        title: cleanTitle,
        ownerId: currentUser.uid,
        ownerName,
        aspectRatio: input.aspectRatio,
        languageMode: input.languageMode,
        sceneCount: cleanScenes.length,
        totalFrames,
        scenes: cleanScenes,
        brandKit: cleanBrandKit,
        agentSummary: cleanSummary,
        storageSource: 'firestore',
        createdAtMs: isOwnedUpdate ? toMillis(existingSnap.data()?.createdAt) : now,
        updatedAtMs: now,
      };
      return { record };
    } catch (err) {
      // Log structured Firestore error info while gracefully falling back to local persistence
      try {
        handleFirestoreError(err, OperationType.WRITE, projectPath);
      } catch {
        // Structured error logged; continue to resilient local fallback
      }
      const fallbackRecord = await saveToLocalAndExpress({
        id: safeId,
        title: cleanTitle,
        ownerId: currentUser.uid,
        ownerName,
        aspectRatio: input.aspectRatio,
        languageMode: input.languageMode,
        sceneCount: cleanScenes.length,
        totalFrames,
        scenes: cleanScenes,
        brandKit: cleanBrandKit,
        agentSummary: cleanSummary,
        now,
      });
      return {
        record: fallbackRecord,
        usedFallbackReason: 'Saved to local studio backend (Firestore temporarily unreachable)',
      };
    }
  }

  // Unauthenticated / Guest mode: persist via Express API + localStorage cleanly
  const fallbackRecord = await saveToLocalAndExpress({
    id: safeId,
    title: cleanTitle,
    ownerId: 'guest-local',
    ownerName: 'Local Studio Session',
    aspectRatio: input.aspectRatio,
    languageMode: input.languageMode,
    sceneCount: cleanScenes.length,
    totalFrames,
    scenes: cleanScenes,
    brandKit: cleanBrandKit,
    agentSummary: cleanSummary,
    now,
  });

  return {
    record: fallbackRecord,
    usedFallbackReason: 'Saved locally (sign in with Google in Cloud Projects to sync to Firestore)',
  };
}

async function saveToLocalAndExpress(args: {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  aspectRatio: AspectRatioKey;
  languageMode: LanguageMode;
  sceneCount: number;
  totalFrames: number;
  scenes: MotionScene[];
  brandKit: BrandKit;
  agentSummary?: string;
  now: number;
}): Promise<CloudProjectRecord> {
  const existing = readLocalProjects();
  const prev = existing.find((p) => p.id === args.id);
  const record: CloudProjectRecord = {
    id: args.id,
    title: args.title,
    ownerId: args.ownerId,
    ownerName: args.ownerName,
    aspectRatio: args.aspectRatio,
    languageMode: args.languageMode,
    sceneCount: args.sceneCount,
    totalFrames: args.totalFrames,
    scenes: args.scenes,
    brandKit: args.brandKit,
    agentSummary: args.agentSummary,
    storageSource: 'local',
    createdAtMs: prev?.createdAtMs ?? args.now,
    updatedAtMs: args.now,
  };

  const nextList = [record, ...existing.filter((p) => p.id !== args.id)];
  writeLocalProjects(nextList);

  try {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
  } catch {
    // Browser localStorage copy already persisted
  }

  return record;
}

/**
 * Lists saved projects from both public Firestore collection and local fallback store.
 */
export async function listAllProjects(): Promise<CloudProjectRecord[]> {
  const byId = new Map<string, CloudProjectRecord>();

  // 1. Local browser records
  for (const item of readLocalProjects()) {
    byId.set(item.id, item);
  }

  // 2. Express server fallback records
  try {
    const res = await fetch('/api/projects');
    if (res.ok) {
      const serverData = (await res.json()) as { projects?: CloudProjectRecord[] };
      for (const item of serverData.projects || []) {
        if (!byId.has(item.id)) {
          byId.set(item.id, { ...item, storageSource: 'local' });
        }
      }
    }
  } catch {
    // Ignore local server lookup failures
  }

  // 3. Public Firestore projects (allow list: if true — accessible even without login)
  try {
    const q = query(collection(db, 'projects'), orderBy('updatedAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      byId.set(docSnap.id, {
        id: docSnap.id,
        title: String(d.title || 'Untitled Project'),
        ownerId: String(d.ownerId || ''),
        ownerName: String(d.ownerName || 'Studio Creator'),
        aspectRatio: (d.aspectRatio || '16:9') as AspectRatioKey,
        languageMode: (d.languageMode || 'en') as LanguageMode,
        sceneCount: Number(d.sceneCount || (Array.isArray(d.scenes) ? d.scenes.length : 1)),
        totalFrames: Number(d.totalFrames || 150),
        scenes: Array.isArray(d.scenes) ? (d.scenes as MotionScene[]) : [],
        brandKit: d.brandKit as BrandKit,
        agentSummary: typeof d.agentSummary === 'string' ? d.agentSummary : undefined,
        storageSource: 'firestore',
        createdAtMs: toMillis(d.createdAt),
        updatedAtMs: toMillis(d.updatedAt),
      });
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, 'projects');
    } catch {
      // Fall back smoothly to local records
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

/**
 * Loads a single shared project by ID (?project=<id>) from Firestore first (public read),
 * falling back to Express server store and browser localStorage.
 */
export async function loadProjectById(projectId: string): Promise<CloudProjectRecord | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(projectId)) return null;

  // 1. Try Firestore public get first
  try {
    const snap = await getDoc(doc(db, 'projects', projectId));
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: snap.id,
        title: String(d.title || 'Shared Project'),
        ownerId: String(d.ownerId || ''),
        ownerName: String(d.ownerName || 'Studio Creator'),
        aspectRatio: (d.aspectRatio || '16:9') as AspectRatioKey,
        languageMode: (d.languageMode || 'en') as LanguageMode,
        sceneCount: Number(d.sceneCount || (Array.isArray(d.scenes) ? d.scenes.length : 1)),
        totalFrames: Number(d.totalFrames || 150),
        scenes: Array.isArray(d.scenes) ? (d.scenes as MotionScene[]) : [],
        brandKit: d.brandKit as BrandKit,
        agentSummary: typeof d.agentSummary === 'string' ? d.agentSummary : undefined,
        storageSource: 'firestore',
        createdAtMs: toMillis(d.createdAt),
        updatedAtMs: toMillis(d.updatedAt),
      };
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, `projects/${projectId}`);
    } catch {
      // Continue to local fallback
    }
  }

  // 2. Try Express server fallback
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`);
    if (res.ok) {
      const data = (await res.json()) as { project?: CloudProjectRecord };
      if (data.project) {
        return { ...data.project, storageSource: 'local' };
      }
    }
  } catch {
    // Continue to browser localStorage
  }

  // 3. Try browser localStorage
  const localMatch = readLocalProjects().find((p) => p.id === projectId);
  return localMatch || null;
}

/**
 * Deletes a saved project from Firestore (if owned by signed-in user) and/or local fallback.
 */
export async function deleteSavedProject(record: CloudProjectRecord): Promise<void> {
  if (record.storageSource === 'firestore') {
    if (!auth.currentUser || auth.currentUser.uid !== record.ownerId) {
      throw new Error('Only the signed-in owner can delete a Firestore cloud project.');
    }
    try {
      await deleteDoc(doc(db, 'projects', record.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${record.id}`);
    }
  }

  const nextLocal = readLocalProjects().filter((p) => p.id !== record.id);
  writeLocalProjects(nextLocal);
  try {
    await fetch(`/api/projects/${encodeURIComponent(record.id)}`, { method: 'DELETE' });
  } catch {
    // Ignore local cleanup error
  }
}
