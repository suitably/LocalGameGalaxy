import React, { lazy, Suspense } from 'react';
import { GeneralSettings } from './GeneralSettings';
import { AudioSettings } from './AudioSettings';
import { IntegrationsSettings } from './IntegrationsSettings';
import { AboutSettings } from './AboutSettings';
import { useSettingsHighlight } from '../hooks/useSettingsHighlight';
import type { AppSettingsSection, SettingsHighlight } from '../../../lib/settingsRoutes';
import { LoadingState } from '../../../components/common/LoadingState';

const ServerSettingsCategory = lazy(() =>
  import('./ServerSettingsCategory').then((m) => ({ default: m.ServerSettingsCategory })),
);
const NotificationSettingsCategory = lazy(() =>
  import('./NotificationSettingsCategory').then((m) => ({
    default: m.NotificationSettingsCategory,
  })),
);

interface AppSettingsDetailProps {
  section: AppSettingsSection;
  highlight?: SettingsHighlight;
}

/** Detail pane of one fixed app settings group. */
export const AppSettingsDetail: React.FC<AppSettingsDetailProps> = ({ section, highlight }) => {
  // Connectivity does this itself: its sections depend on the server's answer.
  useSettingsHighlight(section === 'connectivity' ? undefined : highlight, [section]);
  const fallback = <LoadingState />;

  switch (section) {
    case 'general':
      return <GeneralSettings />;
    case 'audio':
      return <AudioSettings />;
    case 'connectivity':
      return (
        <Suspense fallback={fallback}>
          <ServerSettingsCategory highlight={highlight} />
        </Suspense>
      );
    case 'notifications':
      return (
        <Suspense fallback={fallback}>
          <NotificationSettingsCategory />
        </Suspense>
      );
    case 'integrations':
      return <IntegrationsSettings highlightPat={highlight === 'pat'} />;
    case 'about':
      return <AboutSettings />;
  }
};
