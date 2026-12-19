import React from 'react';
import { gameRegistry } from '../../lib/gameRegistry';
import type { GameDefinition } from '../../lib/catalog/types';

interface Props {
  children: React.ReactNode;
  /** Defaults to the catalogue; injectable for tests. */
  games?: readonly Pick<GameDefinition, 'appProvider'>[];
}

/**
 * Mounts every game's `appProvider` once around the app, first catalogue entry outermost.
 * Without providers the children are returned unchanged.
 */
export const GameAppProviders: React.FC<Props> = ({
  children,
  games = gameRegistry.getGames(),
}) => {
  const providers = games.flatMap((g) => (g.appProvider ? [g.appProvider] : []));
  return providers.reduceRight<React.ReactNode>(
    (inner, Provider) => <Provider>{inner}</Provider>,
    children,
  );
};
