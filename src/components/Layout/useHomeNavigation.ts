import { useNavigate, useLocation } from 'react-router-dom';

/** Click handler for the header's home / back button. */
export function useHomeNavigation(
  homeAction: (() => void) | null | undefined,
  isSettingsPage: boolean,
) {
  const navigate = useNavigate();
  const location = useLocation();

  return () => {
    if (homeAction) {
      homeAction();
    } else if (isSettingsPage) {
      const state = location.state as { from?: unknown } | null;
      const from = state?.from;

      if (from && typeof from === 'string' && !from.startsWith('/settings')) {
        navigate(from);
      } else {
        navigate('/');
      }
    } else {
      // On the hub it only scrolls to the top (`usePageScroll`): no history entry for that.
      navigate('/', { replace: location.pathname === '/' });
    }
  };
}
