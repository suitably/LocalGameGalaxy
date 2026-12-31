import { useEffect, useRef, useMemo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useLayout } from '../../../context/layoutContextCore';
import { type MenuItem } from '../../../context/headerLayoutContextCore';
import { useRouteActive } from '../../../context/routeActiveContext';
import { howToPlayItem } from '../../../components/common/howToPlayItem';

import QueueMusicIcon from '@mui/icons-material/QueueMusicRounded';
import QrCodeIcon from '@mui/icons-material/QrCodeRounded';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import GroupsIcon from '@mui/icons-material/GroupsRounded';
import { universalPartyManager } from '../../../modules/party';

import { type LoadingProgress } from './useSongsCore';
import TuneIcon from '@mui/icons-material/TuneRounded';
import { useClientEngine } from '../phoneClientContext';
import { canEditHostSettings } from '../logic/hostSettingsRpc';
import { TVModeButton } from '../components/TVModeButton';
import { useWebRTC } from '../audio/webRTCContextCore';
import { useHostRoom } from './useHostRoom';
import { withScreenPass } from '../logic/screenPass';
import { buildMelodiqScreenRoute } from '../logic/tvScreen';
import { currentScreenPlatform, screenOrigin } from '../../../lib/secondScreen';

interface UseMelodiqHeaderProps {
  currentView: string;
  setCurrentView: (view: string) => void;
  /** Header title while the session is on screen. */
  sessionTitle?: string;
  loadingProgress?: LoadingProgress | null;
  refreshSongs?: () => Promise<void>;
  isClient: boolean;
  isTVConnected: boolean;
  disconnectTV: () => void;
  clientRole: string;
  onBackToHome?: () => void;
  onOpenLocalFolder?: () => void;
}

export const useMelodiqHeader = ({
  currentView,
  setCurrentView,
  sessionTitle,
  isClient,
  isTVConnected,
  disconnectTV,
  clientRole,
  onBackToHome,
  onOpenLocalFolder,
}: UseMelodiqHeaderProps) => {
  const { setHostSettingsOpen } = useClientEngine();
  const { t } = useTranslation();
  const { setHeader, setCustomHeaderActions } = useLayout();
  // Kept alive behind another page (#888): that page owns the header until Melodiq shows again
  const active = useRouteActive();
  const [helpOpen, setHelpOpen] = useState(false);

  const callbacksRef = useRef({
    setCurrentView,
    onBackToHome,
    disconnectTV,
    onOpenLocalFolder,
  });
  useEffect(() => {
    callbacksRef.current = {
      setCurrentView,
      onBackToHome,
      disconnectTV,
      onOpenLocalFolder,
    };
  });

  // Started from the party lobby: the host ends the game for everyone and reopens the lobby.
  const navigate = useNavigate();
  const hostRoom = useHostRoom();
  const partyRoom = isClient ? null : hostRoom;
  const backToParty = useCallback(() => {
    if (!partyRoom) return;
    universalPartyManager.returnToLobby(partyRoom);
    navigate(`/party?room=${partyRoom}`);
  }, [partyRoom, navigate]);

  const handleHomeAction = useCallback(() => {
    if (callbacksRef.current.onBackToHome) {
      callbacksRef.current.onBackToHome();
    } else {
      callbacksRef.current.setCurrentView('Home');
    }
  }, []);

  // A TV joins this party over the network; the host's own trackers under its network name
  const { partyId, activeTrackerUrls } = useWebRTC();
  const screenRoute = useMemo(() => {
    if (isClient || !partyId) return null;
    return withScreenPass(
      buildMelodiqScreenRoute(partyId, activeTrackerUrls, screenOrigin(currentScreenPlatform())),
    );
  }, [isClient, partyId, activeTrackerUrls]);

  const tvModeActions = useMemo(() => {
    if (isClient) return null;
    return (
      <TVModeButton
        isTVConnected={isTVConnected}
        onDisconnect={() => callbacksRef.current.disconnectTV()}
        screenRoute={screenRoute}
      />
    );
  }, [isClient, isTVConnected, screenRoute]);

  // Cleared on unmount and when another page takes the screen (runs before that page sets its own)
  useEffect(() => {
    if (!active) return;
    return () => {
      setHelpOpen(false);
      setHeader(null, [], null);
      setCustomHeaderActions(null);
    };
  }, [active, setHeader, setCustomHeaderActions]);

  useEffect(() => {
    if (!active) return;
    const homeAction = currentView === 'Home' ? null : handleHomeAction;

    if (currentView === 'Home') {
      const headerActions: MenuItem[] = [];

      if (isClient && canEditHostSettings(clientRole)) {
        headerActions.push({
          label: t('melodiq.remote_host.title'),
          icon: <TuneIcon />,
          action: () => setHostSettingsOpen(true),
          showAlways: true,
        });
      }

      if (partyRoom) {
        headerActions.push({
          label: t('party.backToLobby'),
          icon: <GroupsIcon />,
          action: backToParty,
          showAlways: true,
        });
      }

      if (!isClient) {
        headerActions.push({
          label: t('melodiq.manage_playlists'),
          icon: <QueueMusicIcon />,
          action: () => callbacksRef.current.setCurrentView('Playlists'),
          showAlways: false,
        });
        headerActions.push({
          label: t('common.a11y.connect_phones'),
          icon: <QrCodeIcon />,
          action: () => callbacksRef.current.setCurrentView('Connection'),
          showAlways: true,
        });

        if (callbacksRef.current.onOpenLocalFolder) {
          headerActions.push({
            label: t('melodiq.local_folder'),
            icon: <FolderOpenIcon />,
            action: () => callbacksRef.current.onOpenLocalFolder?.(),
            showAlways: false,
          });
        }
      }

      headerActions.push(howToPlayItem(t, () => setHelpOpen(true), { showAlways: isClient }));
      setHeader(t('melodiq.title'), headerActions, homeAction, null, false, isClient);
      setCustomHeaderActions(tvModeActions);
    } else if (currentView === 'Session') {
      // The arrow minimises. Not through history: the session has no entry of its own.
      setHeader(
        sessionTitle ?? t('melodiq.title'),
        [howToPlayItem(t, () => setHelpOpen(true), { showAlways: true })],
        () => callbacksRef.current.setCurrentView('Home'),
        null,
        false,
        isClient,
      );
      setCustomHeaderActions(null);
    } else {
      // Sub views have no own top bar: the page title names the screen, the back arrow leaves it.
      const subViewTitle =
        currentView === 'Connection' ? t('common.a11y.connect_phones') : t('melodiq.title');
      setHeader(subViewTitle, [], homeAction, null, false, isClient);
      setCustomHeaderActions(null);
    }
  }, [
    active,
    currentView,
    sessionTitle,
    isClient,
    clientRole,
    setHostSettingsOpen,
    t,
    setHeader,
    setCustomHeaderActions,
    tvModeActions,
    handleHomeAction,
    partyRoom,
    backToParty,
  ]);

  return { helpOpen: active && helpOpen, closeHelp: () => setHelpOpen(false) };
};
