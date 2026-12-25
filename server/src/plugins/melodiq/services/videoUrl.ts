export const NO_VIDEO_URL = 'The video address is not an http(s) URL; the job was not started.';

/** Whether a request or a saved job may name this address; yt-dlp also reads options and files (#1434). */
export const isVideoUrl = (value: unknown): value is string =>
  typeof value === 'string' && /^https?:\/\//i.test(value) && URL.canParse(value);
