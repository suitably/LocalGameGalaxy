/**
 * Covers of songs the Android app stores [ID: LOGIC-MELODIQ-DEVICE-COVERS]
 *
 * The app reads its songs again after every download, so a cover keeps its address and its
 * thumbnail is made once per version of the file.
 */
import { storedFileAddress } from '../../../lib/deviceSongs';
import { createCoverThumbnail } from './coverThumbnail';
import type { LocalCover } from './localLibraryProvider';

const thumbnails = new Map<string, { modified: number; thumbnail: string | undefined }>();

export async function readDeviceCover(handle: FileSystemFileHandle): Promise<LocalCover> {
  const address = storedFileAddress(handle);
  if (!address) return {};
  const { url, modified } = address;
  let made = thumbnails.get(url);
  if (made?.modified !== modified) {
    made = { modified, thumbnail: await createCoverThumbnail(await handle.getFile()) };
    thumbnails.set(url, made);
  }
  return { url, thumbnail: made.thumbnail };
}
