import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCopyToClipboard } from '../../../../hooks/useCopyToClipboard';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import {
  getHelperToken,
  setHelperActive,
  setHelperToken,
  setHelperUrl,
} from '../../../../lib/companion/companionSettings';
import { useConnectionReplaceGuard } from '../useConnectionReplaceGuard';
import { setSignalingUrl, SIGNALING_PORT } from '../../../../lib/webrtc/signalingSettings';
import {
  generateComposeYaml,
  hasCompanion,
  normalizeComposeOptions,
  type ComposeGeneratorOptions,
  type ComposeHostPaths,
} from './composeYamlGenerator';
import { notifyServerConnectionChanged } from '../../../../lib/companion/companionSettingsEvents';

export type ComposeToggle = 'melodiq' | 'tabletop' | 'notes' | 'aiImage' | 'signaling' | 'tunnel';

function downloadFile(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/yaml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Compose generator choices (kept on this device), the YAML they produce and its actions.
 * `token` is the setup wizard's token, so binary, terminal and Docker setups share one.
 */
export function useComposeGenerator(token: string) {
  const [options, setOptions] = useState<ComposeGeneratorOptions>(() =>
    normalizeComposeOptions(
      storage.getJson<Partial<ComposeGeneratorOptions> | null>(
        STORAGE_KEYS.COMPOSE_GENERATOR,
        null,
      ),
    ),
  );
  const { copied, copy: copyToClipboard } = useCopyToClipboard();
  // the choices last applied to this device; changing any of them clears the confirmation
  const [appliedFor, setAppliedFor] = useState<ComposeGeneratorOptions | null>(null);

  useEffect(() => {
    // the token belongs to the wizard, not to these choices
    storage.setJson(STORAGE_KEYS.COMPOSE_GENERATOR, { ...options, token: '' });
  }, [options]);

  const update = useCallback((patch: Partial<ComposeGeneratorOptions>) => {
    setOptions((prev) => normalizeComposeOptions({ ...prev, ...patch }));
  }, []);

  const toggle = useCallback(
    (key: ComposeToggle) => setOptions((prev) => ({ ...prev, [key]: !prev[key] })),
    [],
  );

  const setPath = useCallback(
    (key: keyof ComposeHostPaths, value: string) =>
      setOptions((prev) => ({ ...prev, paths: { ...prev.paths, [key]: value } })),
    [],
  );

  const yaml = useMemo(() => generateComposeYaml({ ...options, token }), [options, token]);

  // Clipboard blocked: the YAML stays selectable in the text field.
  const copy = useCallback(async () => {
    await copyToClipboard(yaml);
  }, [copyToClipboard, yaml]);

  /** Points this device at the containers the YAML starts on this machine. */
  const replace = useConnectionReplaceGuard();
  const { guard } = replace;
  const applyToThisDevice = useCallback(() => {
    const url = `http://localhost:${options.port}`;
    const apply = () => {
      if (hasCompanion(options)) {
        setHelperUrl(url);
        if (token) setHelperToken(token);
        setHelperActive(true);
      }
      if (options.signaling && options.signalingPort !== SIGNALING_PORT) {
        setSignalingUrl(`ws://localhost:${options.signalingPort}`);
      }
      setAppliedFor(options);
      notifyServerConnectionChanged();
    };
    if (hasCompanion(options)) void guard({ url, token: token || getHelperToken() }, apply);
    else apply();
  }, [options, token, guard]);

  return {
    options,
    yaml,
    copied,
    applied: appliedFor === options,
    companion: hasCompanion(options),
    update,
    toggle,
    setPath,
    copy,
    download: () => downloadFile('docker-compose.yml', yaml),
    applyToThisDevice,
    replace,
  };
}

export type ComposeGeneratorState = ReturnType<typeof useComposeGenerator>;
