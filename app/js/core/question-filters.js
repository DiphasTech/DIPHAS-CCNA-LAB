import { LEARNING_PHASES, PHASE_KEYWORDS } from '../data/constants.js';

export function phasesForQuestion(q) {
  const text = [q.originalWording, ...(q.options || []).map(o => o.text)].join(' ');
  const matched = LEARNING_PHASES.filter(p => PHASE_KEYWORDS[p.id]?.test(text)).map(p => p.id);
  return matched.length ? matched : ['phase-01'];
}

export function normalizeFilters(input = {}) {
  return {
    source: input.source || 'ALL',
    domain: input.domain || 'ALL',
    difficulty: input.difficulty || 'ALL',
    format: input.format || 'ALL',
    verification: input.verification || 'ALL',
    phase: input.phase || 'ALL',
    search: (input.search || '').trim().toLowerCase(),
    bookmarked: !!input.bookmarked,
    incorrect: !!input.incorrect,
    unattempted: !!input.unattempted,
    flagged: !!input.flagged,
    missingAnswer: !!input.missingAnswer,
    lowConfidence: !!input.lowConfidence,
    possibleDuplicate: !!input.possibleDuplicate,
    revision: !!input.revision,
    viewed: !!input.viewed
  };
}

export function filterQuestions(questions, data, input = {}) {
  const f = normalizeFilters(input);
  const attempts = data.attempts || [];
  const incorrectIds = new Set(attempts.filter(a => a.grade === 'INCORRECT').map(a => a.questionId));
  const attemptedIds = new Set(attempts.map(a => a.questionId));
  const bookmarked = new Set(data.bookmarks || []);
  const flagged = new Set(data.flags || []);
  const viewed = new Set(data.seenQuestionIds || []);
  const revisionIds = new Set([
    ...incorrectIds,
    ...flagged,
    ...(data.revisionCollections || []).flatMap(c => c.questionIds || [])
  ]);

  return questions.filter(q => {
    if (f.source !== 'ALL' && q.source !== f.source) return false;
    if (f.domain !== 'ALL' && q.primaryDomain !== f.domain) return false;
    if (f.difficulty !== 'ALL' && q.difficulty !== f.difficulty) return false;
    if (f.format !== 'ALL' && q.format !== f.format) return false;
    if (f.verification !== 'ALL' && q.verificationStatus !== f.verification) return false;
    if (f.phase !== 'ALL' && !phasesForQuestion(q).includes(f.phase)) return false;
    if (f.bookmarked && !bookmarked.has(q.id)) return false;
    if (f.incorrect && !incorrectIds.has(q.id)) return false;
    if (f.unattempted && attemptedIds.has(q.id)) return false;
    if (f.flagged && !flagged.has(q.id)) return false;
    if (f.missingAnswer && !q.flags?.missingAnswer) return false;
    if (f.lowConfidence && !(q.classificationConfidence < 0.6)) return false;
    if (f.possibleDuplicate && !q.flags?.possibleDuplicate) return false;
    if (f.revision && !revisionIds.has(q.id)) return false;
    if (f.viewed && !viewed.has(q.id)) return false;
    if (f.search) {
      const haystack = [
        q.id, q.originalNumber, q.originalWording, q.presentationWording, q.primaryDomain,
        q.difficulty, q.format, q.verificationStatus,
        ...(q.options || []).map(o => `${o.letter} ${o.text}`),
        ...(q.secondaryTags || [])
      ].join(' ').toLowerCase();
      if (!haystack.includes(f.search)) return false;
    }
    return true;
  });
}
