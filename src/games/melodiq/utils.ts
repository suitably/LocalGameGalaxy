import { formatClock } from '../../lib/utils/formatClock';

/**
 * Formats a duration in seconds to MM:SS format.
 *
 * @param seconds - Duration in seconds
 * @returns Formatted string in MM:SS format
 */
export const formatDuration = (seconds: number): string => {
  return formatClock(seconds);
};
