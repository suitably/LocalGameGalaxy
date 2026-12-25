import React, { useState, useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { TitleContext, type TitleContextType } from './titleContextCore';

const APP_NAME = 'Nexumia';

export const TitleProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [title, setTitleState] = useState<string | null>(null);

  const setTitle = useCallback((newTitle: string | null) => {
    setTitleState((prev) => (prev === newTitle ? prev : newTitle));
  }, []);

  // Tab, history and bookmarks name the page (#1393)
  useEffect(() => {
    document.title = title && title !== APP_NAME ? `${title} – ${APP_NAME}` : APP_NAME;
  }, [title]);

  const value = useMemo<TitleContextType>(
    () => ({
      title,
      setTitle,
      pageTitle: title,
      setPageTitle: setTitle,
    }),
    [title, setTitle],
  );

  return <TitleContext.Provider value={value}>{children}</TitleContext.Provider>;
};
