type ColouredReview = { repoName?: string; branch?: string; hue?: number };

/**
 * Gets a review's colour as a hue from 0 to 359: its own, or one from its repo and branch, so two
 * repos with the same branch name still differ.
 */
export function reviewHue({ repoName, branch, hue }: ColouredReview): number {
  if (hue !== undefined) return hue;
  let hash = 0;
  for (const char of `${repoName ?? ''}:${branch ?? ''}`) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0;
  }
  return Math.abs(hash) % 360;
}
