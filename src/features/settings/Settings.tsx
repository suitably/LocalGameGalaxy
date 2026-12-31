import React, { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { usePageTitle } from '../../context/titleContextCore';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { gameRegistry } from '../../lib/gameRegistry';
import { AppSettingsDetail } from './components/AppSettingsDetail';
import { GameSettingsDetail } from './components/GameSettingsDetail';
import { SettingsPageLayout } from './SettingsPageLayout';
import { SettingsRail } from './SettingsRail';
import { isEntryActive, useSettingsNav } from './settingsNavModel';
import { parseSettingsLocation, settingsPath, type SettingsTarget } from '../../lib/settingsRoutes';
import { useIsDesktop } from '../../hooks/useBreakpoint';

/** Master-detail settings page (rail + detail on `md`+, list page / detail page below). */
export const Settings: React.FC = () => {
  const { t } = useTranslation();
  const isWide = useIsDesktop();
  const location = useLocation();
  const navigate = useNavigate();
  const { setHomeAction } = useHeaderLayout();
  const nav = useSettingsNav();

  const parsed = parseSettingsLocation(location.pathname, location.search);
  const game =
    parsed.kind === 'game'
      ? gameRegistry.getGames().find((g) => g.id === parsed.gameId)
      : undefined;
  const hasGame = Boolean(game?.settings?.sections.length);
  // Unknown addresses redirect below; unknown sections just show the whole game page.
  const unknown = parsed.kind === 'unknown' || (parsed.kind === 'game' && !hasGame);
  const target: SettingsTarget = parsed.kind === 'unknown' || unknown ? { kind: 'list' } : parsed;
  const shown: SettingsTarget =
    target.kind === 'list' && isWide ? { kind: 'app', section: 'general' } : target;
  const showDetail = target.kind !== 'list';

  const go = useMemo(
    () => (to: SettingsTarget) => navigate(settingsPath(to), { state: location.state }),
    [navigate, location.state],
  );

  // Phone detail page: header back returns to the list (otherwise the header goes back to `from`).
  useEffect(() => {
    if (showDetail && !isWide) {
      setHomeAction(() => go({ kind: 'list' }));
      return () => setHomeAction(null);
    }
  }, [showDetail, isWide, go, setHomeAction]);

  const entry = [...nav.top, ...nav.games, ...nav.bottom].find((e) => isEntryActive(e, shown));
  usePageTitle(showDetail && !isWide && entry ? entry.label : t('settings.title'));

  const gameFocus = shown.kind === 'game' ? (shown.highlight ?? shown.section) : undefined;
  const detail =
    shown.kind === 'app' ? (
      <AppSettingsDetail section={shown.section} highlight={shown.highlight} />
    ) : shown.kind === 'game' && game ? (
      <GameSettingsDetail key={game.id} game={game} focusId={gameFocus} />
    ) : null;

  if (unknown) {
    return <Navigate to={settingsPath({ kind: 'list' })} replace state={location.state} />;
  }

  return (
    <SettingsPageLayout
      isWide={isWide}
      showDetail={showDetail}
      rail={<SettingsRail nav={nav} current={shown} onSelect={go} />}
      detail={detail}
    />
  );
};
