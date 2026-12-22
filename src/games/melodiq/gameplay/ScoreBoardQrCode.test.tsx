import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { ScoreBoardQrCode } from './ScoreBoardQrCode';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { TvScreenSessionContext } from '../hooks/tvScreenSessionContext';

let mockPartyId = '';
let mockActiveTrackerUrls: string[] = [];
let mockShowScoreboardQrCode = true;

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      if (options && options.partyId) return `Party-ID: ${options.partyId}`;
      if (options && options.defaultValue) return options.defaultValue;
      return key;
    },
  }),
}));

vi.mock('../hooks/settingsContextCore', () => ({
  useMelodiqSettings: () => ({
    settings: {
      showScoreboardQrCode: mockShowScoreboardQrCode,
    },
  }),
}));

vi.mock('../audio/webRTCContextCore', () => ({
  useWebRTC: () => ({
    partyId: mockPartyId,
    activeTrackerUrls: mockActiveTrackerUrls,
  }),
}));

vi.mock('../../../components/connection/useLobbyDirectJoin', () => ({
  useLobbyDirectJoin: () => null,
}));

describe('ScoreBoardQrCode', () => {
  beforeEach(() => {
    mockPartyId = '';
    mockActiveTrackerUrls = [];
    mockShowScoreboardQrCode = true;
    storage.remove(STORAGE_KEYS.MELODIQ_PARTY_ID);
  });

  it('returns null when partyId is empty string', () => {
    mockPartyId = '';
    const html = renderToString(<ScoreBoardQrCode />);
    expect(html).toBe('');
  });

  it('returns null when showScoreboardQrCode is false', () => {
    mockPartyId = 'HOST123';
    mockShowScoreboardQrCode = false;
    const html = renderToString(<ScoreBoardQrCode />);
    expect(html).toBe('');
  });

  it('renders host partyId badge when partyId is valid', () => {
    mockPartyId = 'HOST123';
    const html = renderToString(<ScoreBoardQrCode />);
    expect(html).toContain('HOST123');
  });

  it('uses the stored party on the host when the WebRTC party is not known yet', () => {
    storage.set(STORAGE_KEYS.MELODIQ_PARTY_ID, 'STORED99');
    const html = renderToString(<ScoreBoardQrCode />);
    expect(html).toContain('STORED99');
  });

  it('on the TV page shows the host party it was sent and ignores storage', () => {
    storage.set(STORAGE_KEYS.MELODIQ_PARTY_ID, 'STORED99');
    const screen = { partyId: 'SENT42', activeTrackerUrls: [], baseUrl: 'http://host' };
    const html = renderToString(
      <TvScreenSessionContext.Provider value={screen}>
        <ScoreBoardQrCode />
      </TvScreenSessionContext.Provider>,
    );
    expect(html).toContain('SENT42');
    expect(html).not.toContain('STORED99');
  });

  it('on the TV page shows nothing before the host sent its party', () => {
    storage.set(STORAGE_KEYS.MELODIQ_PARTY_ID, 'STORED99');
    const screen = { partyId: '', activeTrackerUrls: [], baseUrl: 'http://host' };
    const html = renderToString(
      <TvScreenSessionContext.Provider value={screen}>
        <ScoreBoardQrCode />
      </TvScreenSessionContext.Provider>,
    );
    expect(html).toBe('');
  });
});
