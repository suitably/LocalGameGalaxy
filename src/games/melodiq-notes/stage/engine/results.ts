import { accuracy, sectionScore, stars } from '../logic/judging';
import { weakBars } from '../logic/practiceLadder';
import type { PlayerResult, StagePlayer } from './types';

export function playerResults(players: StagePlayer[]): PlayerResult[] {
  return players.map((p) => ({
    no: p.no,
    partName: p.part.name,
    inst: p.instrument.kind,
    accuracy: accuracy(p.stats),
    stars: stars(accuracy(p.stats)),
    score: p.stats.score,
    maxCombo: p.stats.maxCombo,
    partial: !!p.partial,
  }));
}

/** Section where the player was least sure, or null when none falls short. */
export function weakestSection(player: StagePlayer | null): number | null {
  return weakBars(player?.stats.sections.map(sectionScore) ?? [])[0] ?? null;
}
