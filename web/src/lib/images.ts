/** Address of a public image from its stored path. Test images start with "/" and ship with the app; uploads arrive in Stage 8. */
export const imageUrl = (path: string | null) =>
  path && !path.startsWith('/') ? `${process.env.NEXT_PUBLIC_IMAGES_URL ?? ''}/${path}` : path;
