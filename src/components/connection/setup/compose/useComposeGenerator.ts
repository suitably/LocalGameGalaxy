import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCopyToClipboard } from '../../../../hooks/useCopyToClipboard';
import { useSaveTextFile } from '../../../../hooks/useSaveFile';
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

/**
 * Compose generator choices (kept on this device), the YAML they produce and its actions.
 * `token` is the setup wizard's token, so binary, terminal and Docker setups share one;
 * `keepToken` is called once a file that carries it was saved or copied.
 */
export function useComposeGenerator(token: string, keepToken?: () => void) {
  const [options, setOptions] = useState<ComposeGeneratorOptions>(() =>
    normalizeComposeOptions(
      storage.getJson<Partial<ComposeGeneratorOptions> | null>(
        STORAGE_KEYS.COMPOSE_GENERATOR,
        null,
      ),
    ),
  );
  const saveText = useSaveTextFile();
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

  const companion = hasCompanion(options);
  // without a server in it, the file carries no token
  const handedOut = companion ? keepToken : undefined;

  // Clipboard blocked: the YAML stays selectable in the text field.
  const copy = useCallback(async () => {
    if (await copyToClipboard(yaml)) handedOut?.();
  }, [copyToClipboard, yaml, handedOut]);

  const download = useCallback(async () => {
    if (await saveText('docker-compose.yml', yaml, 'text/yaml')) handedOut?.();
  }, [saveText, yaml, handedOut]);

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
    companion,
    update,
    toggle,
    setPath,
    copy,
    /** The YAML was copied by hand from the text field. */
    onManualCopy: handedOut,
    download,
    applyToThisDevice,
    replace,
  };
}

export type ComposeGeneratorState = ReturnType<typeof useComposeGenerator>;
