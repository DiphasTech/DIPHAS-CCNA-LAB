const DB_NAME = 'diphas-ccna-lab';
const DB_VERSION = 2;
const META_STORE = 'meta';
const DATA_STORE = 'profileData';
const EXAM_STORE = 'examRecords';

let dbPromise = null;

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
      if (!db.objectStoreNames.contains(DATA_STORE)) db.createObjectStore(DATA_STORE);
      if (!db.objectStoreNames.contains(EXAM_STORE)) db.createObjectStore(EXAM_STORE);
      // v1 -> v2 is additive only; existing profileData/meta records are preserved.
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function withStore(storeName, mode, fn) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let request = null;
    try {
      request = fn(store);
    } catch (error) {
      try { tx.abort(); } catch {}
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(request && 'result' in request ? request.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function getMeta(key, fallback = null) {
  const value = await withStore(META_STORE, 'readonly', store => store.get(key));
  return value === undefined ? fallback : value;
}

export async function setMeta(key, value) {
  return withStore(META_STORE, 'readwrite', store => store.put(value, key));
}

export async function getProfileData(profileId) {
  const value = await withStore(DATA_STORE, 'readonly', store => store.get(profileId));
  return value === undefined ? null : value;
}

export async function setProfileData(profileId, value) {
  return withStore(DATA_STORE, 'readwrite', store => store.put(value, profileId));
}

export async function deleteProfileData(profileId) {
  return withStore(DATA_STORE, 'readwrite', store => store.delete(profileId));
}

export function defaultPreferences() {
  let theme = 'dark';
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('diphas-ccna-lab:theme') === 'light') theme = 'light';
  } catch {}
  return {
    theme,
    masteryCorrectAttempts: 3,
    answerOrder: 'original',
    verifiedOnlyExams: true,
    dailyGoalQuestions: 10,
    dailyGoalMinutes: 15,
    weeklyGoalQuestions: 50,
    weeklyGoalMinutes: 90,
    weeklyGoalSessions: 3
  };
}

export function defaultProfileData(name) {
  return {
    schemaVersion: 3,
    name,
    createdAt: new Date().toISOString(),
    xp: 0,
    preferences: defaultPreferences(),
    seenQuestionIds: [],
    bookmarks: [],
    flags: [],
    revisionCollections: [],
    personalNotes: {},
    attempts: [],
    examinations: [],
    activeExam: null,
    sessions: [],
    achievements: [],
    gamification: {
      xpTotal: 0,
      xpEvents: [],
      awardedKeys: {},
      dailyGoals: { questionsPerDay: 10, minutesPerDay: 15 },
      weeklyGoals: { questionsPerWeek: 50, minutesPerWeek: 90, sessionsPerWeek: 3 },
      lastEvaluatedAt: null
    },
    streaks: { current: 0, longest: 0, lastStudyDate: null, activeDates: [], timezone: 'Africa/Kampala', today: null },
    mastery: {},
    dailyActivity: {}
  };
}

export async function getProfiles() {
  const profiles = await getMeta('profiles', null);
  if (Array.isArray(profiles) && profiles.length) return profiles;
  const initial = [{ id: 'profile-kuchana-diphas', name: 'KUCHANA DIPHAS', createdAt: new Date().toISOString() }];
  await setMeta('profiles', initial);
  return initial;
}

export async function saveProfiles(profiles) {
  return setMeta('profiles', profiles);
}

export async function getActiveProfileId() {
  return getMeta('activeProfileId', null);
}

export async function setActiveProfileId(id) {
  return setMeta('activeProfileId', id);
}

export async function ensureProfileData(profile) {
  const existing = await getProfileData(profile.id);
  if (existing) {
    const defaults = defaultProfileData(profile.name);
    existing.schemaVersion = 3;
    existing.name = existing.name || profile.name;
    existing.preferences = { ...defaultPreferences(), ...(existing.preferences || {}) };
    existing.streaks = { ...defaults.streaks, ...(existing.streaks || {}) };
    existing.seenQuestionIds = Array.isArray(existing.seenQuestionIds) ? existing.seenQuestionIds : [];
    existing.bookmarks = Array.isArray(existing.bookmarks) ? existing.bookmarks : [];
    existing.flags = Array.isArray(existing.flags) ? existing.flags : [];
    existing.revisionCollections = Array.isArray(existing.revisionCollections) ? existing.revisionCollections : [];
    existing.personalNotes = existing.personalNotes && typeof existing.personalNotes === 'object' ? existing.personalNotes : {};
    existing.attempts = Array.isArray(existing.attempts) ? existing.attempts : [];
    existing.examinations = Array.isArray(existing.examinations) ? existing.examinations : [];
    existing.activeExam = existing.activeExam && typeof existing.activeExam === 'object' ? existing.activeExam : null;
    existing.sessions = Array.isArray(existing.sessions) ? existing.sessions : [];
    existing.achievements = Array.isArray(existing.achievements) ? existing.achievements : [];
    existing.gamification = existing.gamification && typeof existing.gamification === 'object' ? existing.gamification : defaults.gamification;
    existing.gamification.xpTotal = Math.max(0, Math.floor(Number(existing.gamification.xpTotal ?? existing.xp ?? 0) || 0));
    existing.gamification.xpEvents = Array.isArray(existing.gamification.xpEvents) ? existing.gamification.xpEvents : [];
    existing.gamification.awardedKeys = existing.gamification.awardedKeys && typeof existing.gamification.awardedKeys === 'object' ? existing.gamification.awardedKeys : {};
    existing.gamification.dailyGoals = { ...defaults.gamification.dailyGoals, ...(existing.gamification.dailyGoals || {}) };
    existing.gamification.weeklyGoals = { ...defaults.gamification.weeklyGoals, ...(existing.gamification.weeklyGoals || {}) };
    existing.gamification.achievements = Array.isArray(existing.gamification.achievements) ? existing.gamification.achievements : existing.achievements;
    existing.xp = existing.gamification.xpTotal;
    existing.achievements = Array.isArray(existing.gamification.achievements) ? existing.gamification.achievements : [];
    existing.mastery = existing.mastery && typeof existing.mastery === 'object' ? existing.mastery : {};
    existing.dailyActivity = existing.dailyActivity && typeof existing.dailyActivity === 'object' ? existing.dailyActivity : {};
    await setProfileData(profile.id, existing);
    return existing;
  }
  const data = defaultProfileData(profile.name);
  await setProfileData(profile.id, data);
  return data;
}
