import { describe, expect, it } from 'vitest';
import type { QueueItem } from '../hooks/useQueue';
import {
  canArrangeQueue,
  canEditSingers,
  canRemoveQueueItem,
  canToggleSelfSinger,
} from './singerPermissions';

const item = { id: 'q1', requesterId: 'dev-a' } as QueueItem;
const phone = (role: string, deviceId = 'dev-a') => ({ isClient: true, role, deviceId });

describe('singerPermissions', () => {
  it('lets the host do everything', () => {
    const host = { isClient: false };
    expect(canEditSingers(host, item)).toBe(true);
    expect(canEditSingers(host, 'current')).toBe(true);
    expect(canRemoveQueueItem(host, item)).toBe(true);
    expect(canArrangeQueue(host)).toBe(true);
    expect(canToggleSelfSinger(host)).toBe(false);
  });

  it('lets managers edit every entry and the current song', () => {
    expect(canEditSingers(phone('admin', 'x'), item)).toBe(true);
    expect(canEditSingers(phone('queue_manager', 'x'), 'current')).toBe(true);
  });

  it('lets a contributor edit and remove only their own entries, never the current song', () => {
    expect(canEditSingers(phone('queue_contributor'), item)).toBe(true);
    expect(canRemoveQueueItem(phone('queue_contributor'), item)).toBe(true);
    expect(canEditSingers(phone('queue_contributor', 'dev-b'), item)).toBe(false);
    expect(canRemoveQueueItem(phone('queue_contributor', 'dev-b'), item)).toBe(false);
    expect(canEditSingers(phone('queue_contributor'), 'current')).toBe(false);
  });

  it('denies other roles and phones without a device id', () => {
    expect(canEditSingers(phone('singer'), item)).toBe(false);
    expect(canEditSingers(phone('spectator'), item)).toBe(false);
    expect(canEditSingers(phone('admin', ''), item)).toBe(false);
    expect(canToggleSelfSinger(phone('spectator'))).toBe(true);
    expect(canToggleSelfSinger(phone('spectator', ''))).toBe(false);
    expect(canArrangeQueue(phone('admin'))).toBe(false);
  });
});
