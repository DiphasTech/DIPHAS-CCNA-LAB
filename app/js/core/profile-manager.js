import {
  getProfiles, saveProfiles, getActiveProfileId, setActiveProfileId,
  getProfileData, setProfileData, deleteProfileData, ensureProfileData
} from './storage.js';

let state = { profiles: [], activeId: null, data: null };

export async function initProfiles() {
  const profiles = await getProfiles();
  let activeId = await getActiveProfileId();
  if (!activeId || !profiles.some(p => p.id === activeId)) {
    activeId = profiles[0].id;
    await setActiveProfileId(activeId);
  }
  const data = await ensureProfileData(profiles.find(p => p.id === activeId));
  state = { profiles, activeId, data };
  return state;
}

export function getProfileState() { return state; }
export function getActiveProfile() { return state.profiles.find(p => p.id === state.activeId) || null; }
export function getActiveData() { return state.data; }

export async function saveActiveData() {
  await setProfileData(state.activeId, state.data);
}

export async function switchProfile(id) {
  if (!state.profiles.some(p => p.id === id)) throw new Error('Profile not found');
  await setActiveProfileId(id);
  const profile = state.profiles.find(p => p.id === id);
  state.activeId = id;
  state.data = await ensureProfileData(profile);
  return state;
}

export async function createProfile(name) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Profile name is required');
  if (state.profiles.some(p => p.name.toLowerCase() === clean.toLowerCase())) throw new Error('Profile already exists');
  const id = `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const profile = { id, name: clean, createdAt: new Date().toISOString() };
  state.profiles.push(profile);
  await saveProfiles(state.profiles);
  await ensureProfileData(profile);
  await switchProfile(id);
  return profile;
}

export async function renameActiveProfile(name) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Profile name is required');
  if (state.profiles.some(p => p.id !== state.activeId && p.name.toLowerCase() === clean.toLowerCase())) throw new Error('Profile name already exists');
  const profile = getActiveProfile();
  profile.name = clean;
  state.data.name = clean;
  await saveProfiles(state.profiles);
  await saveActiveData();
  return profile;
}

export async function deleteActiveProfile() {
  if (state.profiles.length <= 1) throw new Error('At least one profile must remain');
  const id = state.activeId;
  state.profiles = state.profiles.filter(p => p.id !== id);
  await saveProfiles(state.profiles);
  await deleteProfileData(id);
  await switchProfile(state.profiles[0].id);
  return id;
}

const BACKUP_FORMAT = 'diphas-ccna-lab-profile-backup';
const BACKUP_VERSION = 2;
const SUPPORTED_BACKUP_VERSIONS = [1, 2];

function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function asArray(v, name) { if (!Array.isArray(v)) throw new Error(`Backup invalid: ${name} must be an array`); return v; }
function asObject(v, name) { if (!isObject(v)) throw new Error(`Backup invalid: ${name} must be an object`); return v; }
function asString(v, name) { if (typeof v !== 'string' || !v.trim()) throw new Error(`Backup invalid: ${name} is missing`); return v.trim(); }

function normalizeImportedData(raw, fallbackName) {
  const source = asObject(raw, 'data');
  const name = typeof source.name === 'string' && source.name.trim() ? source.name.trim() : fallbackName;
  // Reuse storage normalization so imported data gets safe defaults/migrations.
  const data = { ...source, name, schemaVersion: 3 };
  // Required top-level collections/objects (strict enough to catch corruption, flexible for legacy v1).
  data.preferences = asObject(data.preferences ?? {}, 'data.preferences');
  data.seenQuestionIds = asArray(data.seenQuestionIds ?? [], 'data.seenQuestionIds');
  data.bookmarks = asArray(data.bookmarks ?? [], 'data.bookmarks');
  data.flags = asArray(data.flags ?? [], 'data.flags');
  data.revisionCollections = asArray(data.revisionCollections ?? [], 'data.revisionCollections');
  data.personalNotes = asObject(data.personalNotes ?? {}, 'data.personalNotes');
  data.attempts = asArray(data.attempts ?? [], 'data.attempts');
  data.examinations = asArray(data.examinations ?? [], 'data.examinations');
  data.sessions = asArray(data.sessions ?? [], 'data.sessions');
  data.achievements = asArray(data.achievements ?? [], 'data.achievements');
  data.mastery = asObject(data.mastery ?? {}, 'data.mastery');
  data.dailyActivity = asObject(data.dailyActivity ?? {}, 'data.dailyActivity');
  data.streaks = asObject(data.streaks ?? {}, 'data.streaks');
  if (data.activeExam != null && !isObject(data.activeExam)) throw new Error('Backup invalid: data.activeExam must be an object or null');
  data.gamification = data.gamification && typeof data.gamification === 'object' ? data.gamification : undefined;
  if (data.gamification != null && !isObject(data.gamification)) throw new Error('Backup invalid: data.gamification must be an object');
  for (const [i, a] of data.attempts.entries()) {
    if (!isObject(a)) throw new Error(`Backup invalid: data.attempts[${i}] must be an object`);
    if (typeof a.questionId !== 'string' || !a.questionId) throw new Error(`Backup invalid: data.attempts[${i}].questionId is missing`);
  }
  for (const [i, e] of data.examinations.entries()) {
    if (!isObject(e)) throw new Error(`Backup invalid: data.examinations[${i}] must be an object`);
    if (typeof e.id !== 'string' || !e.id) throw new Error(`Backup invalid: data.examinations[${i}].id is missing`);
  }
  return data;
}

export function backupSummary(data) {
  const d = data && typeof data === 'object' ? data : {};
  return {
    attempts: Array.isArray(d.attempts) ? d.attempts.length : 0,
    examinations: Array.isArray(d.examinations) ? d.examinations.length : 0,
    bookmarks: Array.isArray(d.bookmarks) ? d.bookmarks.length : 0,
    notes: d.personalNotes && typeof d.personalNotes === 'object' ? Object.keys(d.personalNotes).length : 0,
    achievements: Array.isArray(d.achievements) ? d.achievements.filter(a => a?.unlockedAt).length : 0,
    xpTotal: Math.max(0, Math.floor(Number(d?.gamification?.xpTotal ?? d?.xp ?? 0) || 0)),
    goals: d?.gamification?.dailyGoals || d?.preferences || null,
    streakCurrent: Number(d?.streaks?.current || 0) || 0,
    sessions: Array.isArray(d.sessions) ? d.sessions.length : 0,
    revisionHistory: Array.isArray(d.flags) ? d.flags.length : 0
  };
}

export async function exportActiveBackup() {
  const profile = getActiveProfile();
  const data = await getProfileData(profile.id);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'DIPHAS-CCNA-LAB',
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    owner: 'KUCHANA DIPHAS',
    profile: { id: profile.id, name: profile.name },
    summary: backupSummary(data),
    data
  };
}

export function validateBackup(backup) {
  if (!isObject(backup)) throw new Error('Backup invalid: file is not a JSON object');
  if (backup.format !== BACKUP_FORMAT) throw new Error('Unsupported backup format');
  if (!SUPPORTED_BACKUP_VERSIONS.includes(backup.version)) {
    throw new Error(`Unsupported backup version (${String(backup.version)}). Supported versions: ${SUPPORTED_BACKUP_VERSIONS.join(', ')}`);
  }
  const profile = asObject(backup.profile, 'profile');
  const name = asString(profile.name, 'profile.name');
  const data = normalizeImportedData(backup.data, name);
  const summary = backupSummary(data);
  return {
    ok: true,
    version: backup.version,
    exportedAt: typeof backup.exportedAt === 'string' ? backup.exportedAt : null,
    profileName: name,
    summary,
    normalizedData: data
  };
}

export async function importBackup(backup, { mode = 'new-profile' } = {}) {
  if (mode !== 'new-profile') {
    throw new Error('Only safe restore-to-new-profile is supported. Existing profiles are never overwritten.');
  }
  const validation = validateBackup(backup);
  const base = validation.profileName || 'Restored Profile';
  let name = base;
  let suffix = 1;
  while (state.profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) {
    suffix += 1;
    name = `${base} (${suffix})`;
  }
  const id = `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const profile = { id, name, createdAt: new Date().toISOString() };
  const data = validation.normalizedData;
  data.name = name;
  data.schemaVersion = 3;

  const previousProfiles = [...state.profiles];
  const previousActiveId = state.activeId;
  const previousData = state.data;
  // Persist new profile data first. Only then add profile to list. Roll back on any failure.
  try {
    await setProfileData(id, data);
    state.profiles = [...state.profiles, profile];
    await saveProfiles(state.profiles);
    await switchProfile(id);
  } catch (error) {
    // rollback in-memory and persisted profile list/data as safely as possible
    try { await deleteProfileData(id); } catch {}
    try { await saveProfiles(previousProfiles); } catch {}
    state.profiles = previousProfiles;
    state.activeId = previousActiveId;
    state.data = previousData;
    throw new Error(`Backup restore failed and was rolled back. Existing profiles were not overwritten. ${error.message || error}`);
  }
  return { profile, summary: validation.summary, restoredAsNewProfile: true };
}
