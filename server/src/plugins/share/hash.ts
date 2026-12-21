import fs from 'node:fs';
import crypto from 'node:crypto';

/** SHA-256 of a file's content, hex; reads the file as a stream. */
export async function hashFile(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}
