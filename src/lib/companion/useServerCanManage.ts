import { useServerRights } from './useServerRights';

/** Whether the current companion-server key may change server settings; see `useServerRights`. */
export const useServerCanManage = (): boolean => useServerRights().allowManagement;
