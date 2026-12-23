/** What may be sent as evidence. Used by the form in the browser and again on the server. */
export const MOST_FILES = 5;
export const LARGEST_FILE = 10 * 1024 * 1024;
export const FILE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

/** 14.2 MB. Rounded up, so a file just over the limit never reads as "10 MB". */
export const megabytes = (bytes: number) => `${Math.ceil(bytes / 1024 / 102.4) / 10} MB`;
export function fileProblem(name: string, type: string, bytes: number): string | null {
  if (!FILE_TYPES[type]) return `${name} isn’t a JPG, PNG, WebP or PDF. For a video, paste a link to it in your description.`;
  if (bytes > LARGEST_FILE) return `${name} is ${megabytes(bytes)}. Files can be up to 10 MB.`;
  return bytes > 0 ? null : `${name} is empty. Choose another file.`;
}
