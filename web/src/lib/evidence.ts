/** What may be added, by kind (DECISIONS.md, "Uploads"). Used by the forms in the browser and again on the server. */
/** Pictures other people see. Each is checked automatically before it shows. */
export type Public = 'avatar' | 'banner' | 'showcase';
export type Kind = 'evidence' | 'rank_proof' | Public;
export const isPublic = (kind: Kind): kind is Public => kind === 'avatar' || kind === 'banner' || kind === 'showcase';
export const MOST_FILES = 5;
const MB = 1024 * 1024;
export const LARGEST_FILE = 10 * MB;
export const LARGEST: Record<Kind, number> = { evidence: LARGEST_FILE, rank_proof: LARGEST_FILE, avatar: 5 * MB, banner: LARGEST_FILE, showcase: LARGEST_FILE };
const IMAGES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const FILE_TYPES: Record<string, string> = { ...IMAGES, 'application/pdf': 'pdf' };
export const TYPES: Record<Kind, Record<string, string>> = { evidence: FILE_TYPES, rank_proof: IMAGES, avatar: IMAGES, banner: IMAGES, showcase: IMAGES };

/** The smallest a picture may be, in pixels. */
export const SMALLEST: Record<Public, [width: number, height: number]> = { avatar: [256, 256], banner: [1200, 1], showcase: [1, 1] };
export const LONGEST_CAPTION = 80;

/** 14.2 MB. Rounded up, so a file just over the limit never reads as "10 MB". */
export const megabytes = (bytes: number) => `${Math.ceil(bytes / 1024 / 102.4) / 10} MB`;
export function fileProblem(name: string, type: string, bytes: number, kind: Kind = 'evidence'): string | null {
  if (!TYPES[kind][type]) return kind === 'evidence' ? `${name} isn’t a JPG, PNG, WebP or PDF. For a video, paste a link to it in your description.` : `${name} isn’t a JPG, PNG or WebP. Save it as one of those and try again.`;
  if (bytes > LARGEST[kind]) return `${name} is ${megabytes(bytes)}. ${kind === 'evidence' ? 'Files' : 'Images'} can be up to ${LARGEST[kind] / MB} MB.`;
  return bytes > 0 ? null : `${name} is empty. Choose another file.`;
}
