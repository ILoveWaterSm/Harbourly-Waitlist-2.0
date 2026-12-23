/** Address of a public image from its stored path. Test images start with "/" and ship with the app. Without the setting, images come from the stand-in. */
export const imageUrl = (path: string | null) =>
  path && !path.startsWith('/') ? `${process.env.NEXT_PUBLIC_IMAGES_URL || '/test-images'}/${path}` : path;
