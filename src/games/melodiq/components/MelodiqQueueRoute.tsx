import { SongsProvider } from '../hooks/useSongs';
import { MelodiqQueue } from './MelodiqQueue';

/**
 * The queue page with its song library. Lives in the lazy page chunk: imported by the catalogue
 * entry, the library would be part of the app start (#1444).
 */
export const MelodiqQueueRoute = () => (
  <SongsProvider>
    <MelodiqQueue />
  </SongsProvider>
);
