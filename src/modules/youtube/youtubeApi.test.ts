import { describe, expect, it, vi } from 'vitest';
import { getYouTubeVideoId, disableYouTubeCaptions, type YTPlayerInstance } from './youtubeApi';

describe('disableYouTubeCaptions', () => {
  it('unloads both caption modules', () => {
    const unloadModule = vi.fn();
    const setOption = vi.fn();
    disableYouTubeCaptions({ unloadModule, setOption } as unknown as YTPlayerInstance);
    expect(unloadModule.mock.calls.map((c) => c[0])).toEqual(['captions', 'cc']);
    expect(setOption).toHaveBeenCalledWith('captions', 'track', {});
  });

  it('survives a player without the module or the methods', () => {
    const unloadModule = vi.fn(() => {
      throw new Error('no module');
    });
    expect(() =>
      disableYouTubeCaptions({ unloadModule } as unknown as YTPlayerInstance),
    ).not.toThrow();
    expect(unloadModule).toHaveBeenCalledTimes(2);
    expect(() => disableYouTubeCaptions({} as YTPlayerInstance)).not.toThrow();
    expect(() => disableYouTubeCaptions(null)).not.toThrow();
  });
});

it('reads the video of every link YouTube shares', () => {
  for (const link of [
    'https://youtu.be/abcdefghijk?si=x_1',
    'https://www.youtube.com/watch?app=desktop&v=abcdefghijk&t=3',
    'https://music.youtube.com/watch?v=abcdefghijk',
    'https://youtube.com/shorts/abcdefghijk?feature=share',
    'https://www.youtube.com/live/abcdefghijk',
  ])
    expect(getYouTubeVideoId(link)).toBe('abcdefghijk');
  expect(getYouTubeVideoId('https://www.youtube.com/results?search_query=abba')).toBeNull();
});
