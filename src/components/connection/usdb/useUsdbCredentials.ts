import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionRequest } from '../../../lib/companion/companionHttp';
import { RELAYED_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { getPrefersReducedMotion } from '../../../hooks/usePrefersReducedMotion';
import type { UsdbCredentialsResponse } from '../serverConfigTypes';
import { isHelperActive } from '../../../lib/companion/companionSettings';
import { onServerConnectionChanged } from '../../../lib/companion/companionSettingsEvents';

export interface UsdbFeedback {
  type: 'success' | 'error';
  text: string;
}

/** Loads, edits and saves the UltraStar DB credentials stored on the companion server. */
export function useUsdbCredentials(showMissingBanner: boolean) {
  const { t } = useTranslation();
  const [isServerActive, setIsServerActive] = useState(() => isHelperActive());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [hasPassword, setHasPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<UsdbFeedback | null>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const loadCredentials = useCallback(async () => {
    if (!isHelperActive()) return;
    setLoading(true);
    try {
      const data = await companionRequest<UsdbCredentialsResponse>('/api/config/usdb-credentials');
      setUsername(data?.username || '');
      setHasPassword(Boolean(data?.hasPassword));
      setPassword('');
    } catch {
      // Ignore load failures silently on initial render
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const handleUpdate = () => {
      const active = isHelperActive();
      setIsServerActive(active);
      if (active) {
        loadCredentials();
      }
    };

    handleUpdate();
    return onServerConnectionChanged(handleUpdate);
  }, [loadCredentials]);

  const saveAndTest = async () => {
    if (!username.trim()) return;
    setTesting(true);
    setFeedback(null);

    try {
      // If password is blank but server has existing password, send '********' to preserve it
      const pwdToSend = password.trim() ? password : hasPassword ? '********' : '';
      await companionRequest('/api/config/usdb-credentials', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password: pwdToSend }),
        timeoutMs: RELAYED_LIMIT_MS, // the server signs in to USDB
      });

      setHasPassword(true);
      setPassword('');
      setFeedback({
        type: 'success',
        text: t('server.usdb.success'),
      });
    } catch (err: unknown) {
      const msg = companionErrorText(t, err);
      setFeedback({
        type: 'error',
        text: t('server.usdb.error', { error: msg }),
      });
    } finally {
      setTesting(false);
    }
  };

  const isConfigured = Boolean(username && hasPassword);

  useEffect(() => {
    if (showMissingBanner && !isConfigured) {
      const timer = setTimeout(() => {
        const targetRef = username ? passwordInputRef : usernameInputRef;
        if (targetRef.current) {
          targetRef.current.focus();
          targetRef.current.scrollIntoView({
            behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
            block: 'center',
          });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [showMissingBanner, isConfigured, username]);

  return {
    isServerActive,
    username,
    setUsername,
    password,
    setPassword,
    hasPassword,
    loading,
    testing,
    feedback,
    isConfigured,
    usernameInputRef,
    passwordInputRef,
    saveAndTest,
  };
}
