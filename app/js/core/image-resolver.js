let corrections = null;

export async function loadImageCorrections() {
  if (corrections) return corrections;
  try {
    const response = await fetch('data/image-corrections.json', { cache: 'force-cache' });
    corrections = response.ok ? await response.json() : {};
  } catch {
    corrections = {};
  }
  return corrections;
}

export function resolveImageFile(file) {
  if (!file) return null;
  return (corrections && corrections[file]) || file;
}

export function imagePath(file) {
  const resolved = resolveImageFile(file);
  return resolved ? `assets/images/questions/${encodeURIComponent(resolved)}` : null;
}
