import { useState } from 'react';
import { currentScreenPlatform } from '../../../lib/secondScreen';
import {
  detectHostVariant,
  findVariant,
  variantsOf,
  type HostOptionId,
  type HostVariantId,
} from './hostOptions';

const detectHere = (): HostVariantId =>
  detectHostVariant({
    ...currentScreenPlatform(),
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints ?? 0,
  });

/** What is chosen on the setup screen: one option and, per option, the platform or tool. */
export function useHostChoice() {
  const [detected] = useState(() => findVariant(detectHere()));
  const [option, setOption] = useState<HostOptionId>(detected.option);
  const [picked, setPicked] = useState<Partial<Record<HostOptionId, HostVariantId>>>({
    [detected.option]: detected.id,
  });
  const variants = variantsOf(option);
  const variant = variants.find(({ id }) => id === picked[option]) ?? variants[0];

  return {
    option,
    setOption,
    /** The option that fits the device in hand. */
    recommended: detected.option,
    variants,
    variant,
    pickVariant: (id: HostVariantId) => setPicked((prev) => ({ ...prev, [option]: id })),
    /** This device can run a server itself, so looking for one on it makes sense. */
    canHostHere: !(detected.kind === 'guide' && detected.roomsOnly),
  };
}
