let bundles = null;

export async function loadInteractionBundles() {
  if (bundles) return bundles;
  try {
    const response = await fetch('data/interaction-bundles.json', { cache: 'force-cache' });
    bundles = response.ok ? await response.json() : { bundles: {} };
  } catch {
    bundles = { bundles: {} };
  }
  return bundles;
}

export function getInteractionBundle(questionId) {
  return bundles?.bundles?.[questionId] || null;
}
