/** Which video a download may fetch [ID: SERVER-MELODIQ-VIDEO-URL] */

export const NO_VIDEO_URL =
  'The address is not one of a YouTube video; the download was not started.';

const YOUTUBE_HOST = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/;
const VIDEO_ID = /^[\w-]{11}$/;

/**
 * The address of the YouTube video that `value` names, built anew from its id; null for anything
 * else. yt-dlp opens every web address it gets and follows redirects, so a request or a saved job
 * could make it read devices in the owner's network (#2192), and it reads options and files too
 * (#1434). A page without a video id is refused as well: some of YouTube's pages forward elsewhere.
 */
export function youTubeVideoUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || !URL.canParse(value))
    return null;
  const { hostname, pathname, searchParams } = new URL(value);
  if (!YOUTUBE_HOST.test(hostname)) return null;
  const [, first, second] = pathname.split('/');
  const inPath = hostname.endsWith('youtu.be')
    ? first
    : /^(shorts|live|embed|v|e)$/.test(first) && second;
  const id = inPath || searchParams.get('v') || '';
  return VIDEO_ID.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

/** Whether a request or a saved job names an address that no download may fetch. */
export const hasRefusedVideoUrl = (job: { youtubeUrl?: unknown }): boolean =>
  Boolean(job.youtubeUrl) && !youTubeVideoUrl(job.youtubeUrl);
