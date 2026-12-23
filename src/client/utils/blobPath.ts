/** The API path that serves a file as it was at a ref, or as it is now for the ref `working`. */
export const blobPath = (file: string, ref: string) =>
  `/api/blob/${encodeURIComponent(file)}?ref=${encodeURIComponent(ref)}`;
