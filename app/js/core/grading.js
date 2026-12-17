import { GRADE } from './analytics.js';

export function hasUsableAnswerKey(question) {
  if (!question) return false;
  if (question.verificationStatus === 'INCOMPLETE' || question.flags?.missingAnswer) return false;
  const answer = question.verifiedAnswer || question.originalAnswer || '';
  return String(answer).trim().length > 0;
}

export function normalizeSelection(value) {
  if (Array.isArray(value)) {
    return [...new Set(value.map(v => String(v).trim().toUpperCase()).filter(Boolean))].sort();
  }
  const text = String(value || '');
  const letters = text.toUpperCase().match(/[A-Z]/g) || [];
  return [...new Set(letters)].sort();
}

export function normalizeOrder(value) {
  return Array.isArray(value) ? value.map(v => String(v)) : [];
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

function sameOrder(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Compare a learner response with the SOURCE answer key only.
 * This never implies evidence-based correctness.
 */
export function compareWithSourceKey(question, response) {
  if (!question || !response) return null;
  if (!hasUsableAnswerKey(question)) return null;

  if (response.type === 'choices') {
    if (!['single-answer-mcq', 'multiple-answer-mcq', 'cli-interpretation'].includes(question.format)) return null;
    const key = normalizeSelection(question.verifiedAnswer || question.originalAnswer);
    return sameSet(normalizeSelection(response.selected), key);
  }

  if (response.type === 'assignment' || response.type === 'order') {
    return null;
  }
  return null;
}

/** Derived bundles are learning aids and are never definitive. */
export function compareWithDerivedBundle(bundle, response) {
  if (!bundle || !response) return null;
  if (response.type === 'assignment') {
    const expected = {};
    for (const target of bundle.targets || []) expected[target.id] = [...(target.items || [])].sort();
    const actual = {};
    for (const [targetId, items] of Object.entries(response.assignment || {})) actual[targetId] = [...items].sort();
    const targetIds = (bundle.targets || []).map(t => t.id).sort();
    return targetIds.every(id => sameSet(actual[id] || [], expected[id] || []));
  }
  if (response.type === 'order') {
    return sameOrder(normalizeOrder(response.order), normalizeOrder(bundle.correctOrder));
  }
  return null;
}

/**
 * Only VERIFIED questions with a usable answer key yield definitive grades.
 * Everything else is recorded as UNGRADABLE.
 */
export function determineGrade(question, response, bundle = null) {
  if (!question) return GRADE.UNGRADABLE;
  if (question.verificationStatus !== 'VERIFIED' || !hasUsableAnswerKey(question)) return GRADE.UNGRADABLE;
  const match = compareWithSourceKey(question, response);
  if (match === null) return GRADE.UNGRADABLE;
  return match ? GRADE.CORRECT : GRADE.INCORRECT;
}

export function answerKeyText(question) {
  if (!question) return '';
  if (question.verificationStatus === 'INCOMPLETE' || question.flags?.missingAnswer) return 'Answer not captured in source';
  return String(question.verifiedAnswer || question.originalAnswer || '').trim() || 'No answer key recorded';
}
