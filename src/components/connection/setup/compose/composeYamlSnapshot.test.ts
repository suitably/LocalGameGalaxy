import { describe, expect, it } from 'vitest';
import { DEFAULT_COMPOSE_OPTIONS, generateComposeYaml } from './composeYamlGenerator';

const FLAGS = [false, true];

describe('generateComposeYaml full output', () => {
  for (const melodiq of FLAGS)
    for (const tabletop of FLAGS)
      for (const notes of FLAGS)
        it(`melodiq=${melodiq} tabletop=${tabletop} notes=${notes}`, () => {
          const yaml = generateComposeYaml({
            ...DEFAULT_COMPOSE_OPTIONS,
            melodiq,
            tabletop,
            notes,
            aiImage: melodiq,
            tunnel: true,
            token: 'tok',
          });
          expect(yaml).toMatchSnapshot();
        });
});
