import type { TFunction } from 'i18next';
import type { RoomNews } from './werewolfRoom';
import type { WerewolfRoomView } from './werewolfRoomView';

/** One piece of news as a sentence, on the phones and for the narrator. */
export function roomNewsText(news: RoomNews, view: WerewolfRoomView, t: TFunction): string {
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? '';
  const [target, ...lovers] = news.deaths.map(name);
  const key = `games.werewolf.room.news_${news.type === 'VOTE' ? 'vote' : 'shot'}`;
  const hunter = news.type === 'SHOT' ? name(news.hunter) : '';
  return [
    target ? t(key, { name: target, hunter }) : t(`${key}_nobody`, { hunter }),
    ...(lovers.length > 0
      ? [t('games.werewolf.room.news_lovers', { names: lovers, count: lovers.length })]
      : []),
  ].join(' ');
}
