type ColouredReview = { repoName?: string; branch?: string; hue?: number };

export function reviewHue({ repoName, branch, hue }: ColouredReview): number {
  if (hue !== undefined) return hue;
  let hash = 0;
  for (const char of `${repoName ?? ''}:${branch ?? ''}`) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0;
  }
  return Math.abs(hash) % 360;
}
