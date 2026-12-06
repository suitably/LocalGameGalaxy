import { useEffect, useRef, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useLayout } from '../../../context/layoutContextCore';
import { type MenuItem } from '../../../context/headerLayoutContextCore';
import { useRouteActive } from '../../../context/routeActiveContext';

import QueueMusicIcon from '@mui/icons-material/QueueMusicRounded';
import QrCodeIcon from '@mui/icons-material/QrCodeRounded';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import GroupsIcon from '@mui/icons-material/GroupsRounded';
import { universalPartyManager } from '../../../features/party/logic/universalPartyManager';
import { parseGameUrlParams } from '../../../modules/sharing';

import { type LoadingProgress } from './useSongsCore';
import TuneIcon from '@mui/icons-material/TuneRounded';
import { useClientEngine } from '../phoneClientContext';
import { canEditHostSettings } from '../logic/hostSettingsRpc';
import { TVModeButton } from '../components/TVModeButton';
import { useWebRTC } from '../audio/webRTCContextCore';
import { buildMelodiqScreenRoute } from '../logic/tvScreen';
import { currentScreenPlatform, screenOrigin } from '../../../lib/secondScreen';

interface UseMelodiqHeaderProps {
  currentView: string;
  setCurrentView: (view: string) => void;
  loadingProgress?: LoadingProgress | null;
  refreshSongs?: () => Promise<void>;
  isClient: boolean;
  isTVConnected: boolean;
  isPresentationAvailable: boolean;
  openTVWindow: () => void;
  startPresentation: () => void;
  disconnectTV: () => void;
  clientRole: string;
  onBackToHome?: () => void;
  onOpenLocalFolder?: () => void;
}

export const useMelodiqHeader = ({
  currentView,
  setCurrentView,
  isClient,
  isTVConnected,
  isPresentationAvailable,
  openTVWindow,
  startPresentation,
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

  const callbacksRef = useRef({
    setCurrentView,
    onBackToHome,
    openTVWindow,
    startPresentation,
    disconnectTV,
    onOpenLocalFolder,
  });
  useEffect(() => {
    callbacksRef.current = {
      setCurrentView,
      onBackToHome,
      openTVWindow,
      startPresentation,
      disconnectTV,
      onOpenLocalFolder,
    };
  });

  // Started from the party lobby: the host ends the game for everyone and reopens the lobby.
  const navigate = useNavigate();
  const partyRoom = isClient ? null : parseGameUrlParams().get('room');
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
    return buildMelodiqScreenRoute(
      partyId,
      activeTrackerUrls,
      screenOrigin(currentScreenPlatform()),
    );
  }, [isClient, partyId, activeTrackerUrls]);

  const tvModeActions = useMemo(() => {
    if (isClient) return null;
    return (
      <TVModeButton
        isTVConnected={isTVConnected}
        isPresentationAvailable={isPresentationAvailable}
        onOpenTV={() => callbacksRef.current.openTVWindow()}
        onStartPresentation={() => callbacksRef.current.startPresentation()}
        onDisconnect={() => callbacksRef.current.disconnectTV()}
        screenRoute={screenRoute}
      />
    );
  }, [isClient, isTVConnected, isPresentationAvailable, screenRoute]);

  // Cleared on unmount and when another page takes the screen (runs before that page sets its own)
  useEffect(() => {
    if (!active) return;
    return () => {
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
          label: t('melodiq.remote_host.title', 'Host settings'),
          icon: <TuneIcon />,
          action: () => setHostSettingsOpen(true),
          showAlways: true,
        });
      }

      if (partyRoom) {
        headerActions.push({
          label: t('party.backToLobby', 'Zurück zur Party-Lobby'),
          icon: <GroupsIcon />,
          action: backToParty,
          showAlways: true,
        });
      }

      if (!isClient) {
        headerActions.push({
          label: t('melodiq.manage_playlists', 'Manage Playlists'),
          icon: <QueueMusicIcon />,
          action: () => callbacksRef.current.setCurrentView('Playlists'),
          showAlways: false,
        });
        headerActions.push({
          label: t('common.a11y.connect_phones', 'Handys verbinden'),
          icon: <QrCodeIcon />,
          action: () => callbacksRef.current.setCurrentView('Connection'),
          showAlways: true,
        });

        if (callbacksRef.current.onOpenLocalFolder) {
          headerActions.push({
            label: t('melodiq.local_folder', 'Lokaler Song-Ordner'),
            icon: <FolderOpenIcon />,
            action: () => callbacksRef.current.onOpenLocalFolder?.(),
            showAlways: false,
          });
        }
      }

      setHeader(t('melodiq.title'), headerActions, homeAction, null, false, isClient);
      setCustomHeaderActions(tvModeActions);
    } else {
      // Sub views have no own top bar: the page title names the screen, the back arrow leaves it.
      const subViewTitle =
        currentView === 'Connection'
          ? t('common.a11y.connect_phones', 'Handys verbinden')
          : t('melodiq.title');
      setHeader(subViewTitle, [], homeAction, null, false, isClient);
      setCustomHeaderActions(null);
    }
  }, [
    active,
    currentView,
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
};
