import { useSearchParams } from 'react-router-dom';

/**
 * Whether this Melodiq page is a phone (`?role=client`). Read from the route on every render:
 * after a host change the same app goes from the phone page to the host page without a reload
 * (#1241). The kept-alive page keeps its own route while other pages are open.
 */
export const useIsPhoneClient = (): boolean => useSearchParams()[0].get('role') === 'client';
