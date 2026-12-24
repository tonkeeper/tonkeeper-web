import { subject } from '@tonkeeper/core/dist/entries/atom';

/** What happens to the camera of the in-app QR scanner: it started, or it failed. */
export const cameraStatus$ = subject<{ error: Error | undefined }>();
