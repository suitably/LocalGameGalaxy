/** True when a media file name marks the instrumental stem (any letter case). */
export const isInstrumentalName = (name: string): boolean =>
  name.toLowerCase().includes('instrumental');

/** A header or song field as a plain file name: trimmed, without surrounding quotes. */
export const cleanMediaName = (name: string): string => name.trim().replace(/^["']|["']$/g, '');

/** Path of `filename` inside the song folder, relative to the picked directory. */
export const folderTargetPath = (dirPath: string, filename: string): string =>
  `${dirPath}/${filename}`.replace(/^\.\//, '');

/** The file of a re-selected folder that is `filename` inside the song folder `dirPath`. */
export function findFolderFile<F extends { webkitRelativePath: string }>(
  files: ArrayLike<F>,
  dirPath: string,
  filename: string,
): F | undefined {
  const target = folderTargetPath(dirPath, filename);
  for (let i = 0; i < files.length; i++) {
    if (files[i].webkitRelativePath.endsWith(target)) return files[i];
  }
  return undefined;
}
