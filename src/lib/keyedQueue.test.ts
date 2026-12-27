import { expect, it } from 'vitest';
import { KeyedQueue } from './keyedQueue';

it('runs tasks of one key in order, also after an error, and other keys meanwhile', async () => {
  const queue = new KeyedQueue();
  const steps: string[] = [];
  const task = (name: string, ms: number, error?: Error) => async () => {
    steps.push(`${name} starts`);
    await new Promise((done) => setTimeout(done, ms));
    steps.push(`${name} ends`);
    if (error) throw error;
    return name;
  };
  const results = await Promise.allSettled([
    queue.run('a', task('a1', 30, new Error('failed'))),
    queue.run('a', task('a2', 0)),
    queue.run('b', task('b1', 5)),
  ]);
  expect(steps).toEqual(['a1 starts', 'b1 starts', 'b1 ends', 'a1 ends', 'a2 starts', 'a2 ends']);
  expect(results).toMatchObject([
    { reason: { message: 'failed' } },
    { value: 'a2' },
    { value: 'b1' },
  ]);
});
