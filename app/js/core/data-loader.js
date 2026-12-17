let questions = null;

export async function loadQuestions() {
  if (questions) return questions;
  const response = await fetch('data/questions.json', { cache: 'force-cache' });
  if (!response.ok) throw new Error(`Unable to load question data (HTTP ${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Question data is not an array');
  questions = data;
  return questions;
}

export function getQuestions() { return questions || []; }

export function questionStats(list = getQuestions()) {
  const total = list.length;
  const bySource = { ORIGINAL_DUMP: 0, SUPPLEMENTARY: 0 };
  const byDomain = {};
  const byDifficulty = {};
  const byFormat = {};
  const byVerification = {};
  let originalCount = 0;
  let supplementaryCount = 0;
  let flaggedMissingAnswer = 0;
  let lowConfidence = 0;
  let possibleDuplicates = 0;
  let nearManualReview = 0;
  let exhibitRefs = 0;
  let mappedImages = 0;

  for (const q of list) {
    bySource[q.source] = (bySource[q.source] || 0) + 1;
    if (q.source === 'ORIGINAL_DUMP') originalCount += 1;
    if (q.source === 'SUPPLEMENTARY') supplementaryCount += 1;
    byDomain[q.primaryDomain] = (byDomain[q.primaryDomain] || 0) + 1;
    byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] || 0) + 1;
    byFormat[q.format] = (byFormat[q.format] || 0) + 1;
    byVerification[q.verificationStatus] = (byVerification[q.verificationStatus] || 0) + 1;
    if (q.flags?.missingAnswer) flaggedMissingAnswer += 1;
    if (typeof q.classificationConfidence === 'number' && q.classificationConfidence < 0.6) lowConfidence += 1;
    if (q.flags?.possibleDuplicate) possibleDuplicates += 1;
    if (q.flags?.ambiguous) nearManualReview += 1;
    if (q.hasExhibitReference) exhibitRefs += 1;
    if (Array.isArray(q.images) && q.images.length) mappedImages += 1;
  }

  return {
    total, originalCount, supplementaryCount, bySource, byDomain, byDifficulty, byFormat,
    byVerification, flaggedMissingAnswer, lowConfidence, possibleDuplicates,
    manualReviewFlagCount: nearManualReview, exhibitRefs, mappedImages
  };
}
