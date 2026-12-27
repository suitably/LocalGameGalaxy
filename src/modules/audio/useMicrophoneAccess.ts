import { useCallback, useEffect, useState } from 'react';

/**
 * `checking`: the browser has not answered yet; `ask`: opening the microphone would make the
 * browser ask, so say why and wait for a tap; `open`: decided (given or refused) or tapped.
 */
export type MicrophoneAccess = 'checking' | 'ask' | 'open';

/**
 * Whether a screen may open the microphone without surprising anybody (#2201). Browsers that
 * cannot say how the permission stands count as undecided.
 */
export function useMicrophoneAccess(): { access: MicrophoneAccess; allow: () => void } {
  const [access, setAccess] = useState<MicrophoneAccess>('checking');
  const allow = useCallback(() => setAccess('open'), []);

  useEffect(() => {
    let status: PermissionStatus | null = null;
    let mounted = true;
    // Also decided elsewhere: another button on the page, or the browser's site settings
    const onChange = () => {
      if (status && status.state !== 'prompt') setAccess('open');
    };
    const check = async () => {
      try {
        const answer = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (!mounted) return;
        status = answer;
        status.addEventListener('change', onChange);
        setAccess(status.state === 'prompt' ? 'ask' : 'open');
      } catch {
        if (mounted) setAccess('ask');
      }
    };
    void check();
    return () => {
      mounted = false;
      status?.removeEventListener('change', onChange);
    };
  }, []);

  return { access, allow };
}
