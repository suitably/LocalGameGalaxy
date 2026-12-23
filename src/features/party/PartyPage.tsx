/**
 * The page `/party` [ID: PAGE-PARTY]
 *
 * The lobby decides once, when it opens, which room it shows. Joining another room from the lobby
 * stays on this page, so every navigation gets a lobby of its own (#1284).
 */
import React from 'react';
import { useLocation } from 'react-router-dom';
import { PartyLobby } from './PartyLobby';

export const PartyPage: React.FC = () => <PartyLobby key={useLocation().key} />;
