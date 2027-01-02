/**
 * worker.ts - Standalone Cloudflare Worker Web Push & ntfy Relay for LocalGameGalaxy
 *
 * Provides a 24/7 free, zero-config hybrid push relay for games like GuessArt & Geschichtenschreiber.
 * Supports:
 * - RFC 8291 Web Push encryption & RFC 8292 VAPID authentication (Google/Mozilla/Apple standard)
 * - 100% De-Googled push via ntfy
 * - In-Memory and Cloudflare KV persistent subscription storage
 *
 * All code stays in this file and `webpush.ts`: the sync workflow of existing clones fetches only
 * these two.
 */

import {
  appLink,
  isPushEndpoint,
  loadOrCreateVapidKeys,
  sendWebPush,
  type KeyPair,
  type PushStore,
  type PushTarget,
  type VapidKeys,
} from './webpush';

export interface Env {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  NTFY_SERVER?: string;
  /** Origins of the app whose links go out in full, comma-separated; default the public app. */
  ALLOWED_APP_ORIGINS?: string;
  PUSH_KV?: PushStore;
}

export interface StoredRegistration {
  method?: 'auto' | 'webpush' | 'ntfy' | 'both';
  subscription?: PushTarget;
  ntfyTopic?: string;
}

let cachedVapidKeys: KeyPair | null = null;

// In-memory subscription store fallback (lost on worker restart without KV)
const memorySubscriptions = new Map<string, Map<string, StoredRegistration>>();
/**
 * VAPID keys of this deployment: Worker secrets, else a pair generated once and kept in KV.
 * Without either there is no stable key across isolates, so Web Push is off (ntfy still works).
 */
async function getOrInitVapidKeys(env: Env): Promise<KeyPair | null> {
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, PUSH_KV: kv } = env;
  if (pub && priv) return { publicKey: pub.trim(), privateKey: priv.trim() };
  if (kv) cachedVapidKeys ??= await loadOrCreateVapidKeys(kv);
  return kv ? cachedVapidKeys : null;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}

/** Longest title and body, as in the app's own sender (`cloudflare/webPushSend.ts`). */
const MAX_TEXT = 300;
const text = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value ? value.slice(0, MAX_TEXT) : fallback;

/** What one delivery reports; a rejected one counts as failed. */
const outcome = (result: PromiseSettledResult<object>, channel: string): object =>
  result.status === 'fulfilled'
    ? result.value
    : { channel, success: false, error: String(result.reason) };

function sanitizeNtfyTopic(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '');

    // Handle CORS Preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // Health & diagnostic endpoint
    if (path === '' || path === '/health') {
      return jsonResponse({
        status: 'ok',
        service: 'LocalGameGalaxy Push Relay',
        kvBound: Boolean(env.PUSH_KV),
        storageType: env.PUSH_KV
          ? 'Cloudflare KV (persistent)'
          : 'In-Memory (ephemeral, cold starts lose state)',
        ntfyServer: env.NTFY_SERVER || 'https://ntfy.sh',
        hybridSupported: true,
      });
    }

    // 1. GET VAPID Public Key (auto-generated or configured)
    if (path === '/vapid-public-key' || path === '/api/push/vapid-public-key') {
      const keys = await getOrInitVapidKeys(env);
      if (!keys)
        return jsonResponse({ error: 'No VAPID secrets and no PUSH_KV: Web Push is off' }, 503);
      return jsonResponse({ publicKey: keys.publicKey });
    }

    // 2. POST Subscribe
    if ((path === '/subscribe' || path === '/api/push/subscribe') && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const {
        gameId,
        playerId,
        subscription,
        method = 'auto',
        ntfyTopic,
      } = body as {
        gameId?: string;
        playerId?: string;
        subscription?: PushTarget;
        method?: 'auto' | 'webpush' | 'ntfy' | 'both';
        ntfyTopic?: string;
      };

      if (!gameId || !playerId) {
        return jsonResponse({ error: 'Missing gameId or playerId' }, 400);
      }

      if (!subscription?.endpoint && method !== 'ntfy' && !ntfyTopic) {
        return jsonResponse({ error: 'Missing push subscription or ntfyTopic' }, 400);
      }

      if (subscription?.endpoint && !isPushEndpoint(subscription.endpoint)) {
        return jsonResponse({ error: 'Endpoint is no known push service' }, 400);
      }

      const cleanTopic = ntfyTopic
        ? sanitizeNtfyTopic(ntfyTopic)
        : `lgg-${sanitizeNtfyTopic(gameId)}-${sanitizeNtfyTopic(playerId)}`;

      const registration: StoredRegistration = {
        method,
        subscription: subscription?.endpoint ? subscription : undefined,
        ntfyTopic: cleanTopic,
      };

      if (env.PUSH_KV) {
        await env.PUSH_KV.put(`sub:${gameId}:${playerId}`, JSON.stringify(registration), {
          expirationTtl: 7 * 24 * 60 * 60, // 7 days
        });
      } else {
        if (!memorySubscriptions.has(gameId)) {
          memorySubscriptions.set(gameId, new Map());
        }
        memorySubscriptions.get(gameId)!.set(playerId, registration);
      }

      return jsonResponse({ success: true, ntfyTopic: cleanTopic });
    }

    // 3. POST Unsubscribe
    if (
      (path === '/unsubscribe' || path === '/api/push/unsubscribe') &&
      request.method === 'POST'
    ) {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const { gameId, playerId } = body as { gameId?: string; playerId?: string };

      if (env.PUSH_KV && gameId && playerId) {
        await env.PUSH_KV.delete(`sub:${gameId}:${playerId}`);
      } else if (gameId && memorySubscriptions.has(gameId)) {
        memorySubscriptions.get(gameId)!.delete(playerId || '');
      }

      return jsonResponse({ success: true });
    }

    // 4. POST Notify — Dispatch Hybrid Push (Web Push + ntfy)
    if ((path === '/notify' || path === '/api/push/notify') && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const {
        gameId,
        senderPlayerId,
        title,
        body: textBody,
        url: targetUrl,
        action,
        targetPlayerId,
        ntfyTopic: customTopic,
      } = body as {
        gameId?: string;
        senderPlayerId?: string;
        title?: unknown;
        body?: unknown;
        url?: unknown;
        action?: string;
        targetPlayerId?: string;
        ntfyTopic?: string;
      };

      if (!gameId) {
        return jsonResponse({ error: 'Missing gameId' }, 400);
      }

      const notifTitle = text(title, 'LocalGameGalaxy: Du bist dran!');
      const notifBody = text(textBody, 'Dein Mitspieler hat seinen Zug beendet. Jetzt mitspielen!');
      const notifUrl = appLink(targetUrl, env.ALLOWED_APP_ORIGINS);
      const ntfyServer = env.NTFY_SERVER || 'https://ntfy.sh';

      // Obtain VAPID keys for Web Push
      const keys = await getOrInitVapidKeys(env);
      const vapid: VapidKeys | null = keys && {
        ...keys,
        subject: env.VAPID_SUBJECT || 'https://github.com/suitably/LocalGameGalaxy',
      };

      // Collect target registrations from KV or Memory
      const targets: { playerId: string; reg: StoredRegistration }[] = [];
      const isWanted = (pId: string) =>
        !(senderPlayerId && pId === senderPlayerId) && !(targetPlayerId && pId !== targetPlayerId);

      if (env.PUSH_KV) {
        const list = await env.PUSH_KV.list({ prefix: `sub:${gameId}:` });
        for (const key of list.keys) {
          const pId = key.name.split(':')[2];
          if (!isWanted(pId)) continue;

          const raw = await env.PUSH_KV.get(key.name);
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              // Support legacy format where raw was just PushTarget
              const reg = parsed.endpoint ? { method: 'webpush', subscription: parsed } : parsed;
              targets.push({ playerId: pId, reg });
            } catch {
              // Ignore corrupted record
            }
          }
        }
      } else if (memorySubscriptions.has(gameId)) {
        for (const [pId, reg] of memorySubscriptions.get(gameId)!.entries()) {
          if (isWanted(pId)) targets.push({ playerId: pId, reg });
        }
      }

      // 4A. Dispatch Web Push to eligible subscribers
      const webPushPayload = JSON.stringify({
        title: notifTitle,
        body: notifBody,
        url: notifUrl.path,
        tag: `lgg-${gameId}`,
        icon: '/pwa/icon_full.png',
        action: action || 'turn',
      });

      let webPushSent = 0;
      let webPushFailed = 0;
      const expiredPlayerIds: string[] = [];

      // Without VAPID keys only ntfy is delivered.
      const webPushTargets = vapid
        ? // Checked again: records from before the check in /subscribe are kept for 7 days.
          targets.filter(
            (t) => isPushEndpoint(t.reg.subscription?.endpoint) && t.reg.method !== 'ntfy',
          )
        : [];

      const webPushResults = await Promise.allSettled(
        webPushTargets.map(async (target) => {
          try {
            const { status, detail } = await sendWebPush(
              target.reg.subscription!,
              webPushPayload,
              vapid!,
            );
            const success = status >= 200 && status < 300;
            if (success) {
              webPushSent++;
            } else {
              webPushFailed++;
              // Only to the log: anybody may call this, and the text can name the subscription.
              console.error(`[push] push service refused (${status}):`, detail);
              if (status === 404 || status === 410) {
                expiredPlayerIds.push(target.playerId);
              }
            }
            return {
              playerId: target.playerId,
              channel: 'webpush',
              success,
              statusCode: status,
            };
          } catch (err) {
            webPushFailed++;
            return {
              playerId: target.playerId,
              channel: 'webpush',
              success: false,
              error: String(err),
            };
          }
        }),
      );

      // Clean up expired Web Push subscriptions
      for (const pId of expiredPlayerIds) {
        if (env.PUSH_KV) await env.PUSH_KV.delete(`sub:${gameId}:${pId}`);
        else memorySubscriptions.get(gameId)?.delete(pId);
      }

      // 4B. Dispatch ntfy Push (100% De-Googled fallback / hybrid)
      // Collect all ntfy topics to ping
      const ntfyTopics = new Set<string>();

      if (customTopic) ntfyTopics.add(sanitizeNtfyTopic(customTopic));

      if (targetPlayerId) {
        ntfyTopics.add(`lgg-${sanitizeNtfyTopic(gameId)}-${sanitizeNtfyTopic(targetPlayerId)}`);
      } else {
        ntfyTopics.add(`lgg-${sanitizeNtfyTopic(gameId)}`);
      }

      // Add player-specific registered topics
      for (const t of targets) {
        if (t.reg.ntfyTopic) ntfyTopics.add(sanitizeNtfyTopic(t.reg.ntfyTopic));
      }

      let ntfySent = 0;
      let ntfyFailed = 0;

      // Published as JSON to the server's root, not with a `Title` header: header values cannot carry
      // a game name with an emoji or a non-Latin letter, and umlauts arrive garbled (#1455).
      const ntfyMessage = {
        title: notifTitle,
        message: notifBody,
        click: notifUrl.link,
        priority: 4,
      };
      const ntfyResults = await Promise.allSettled(
        Array.from(ntfyTopics).map(async (topic) => {
          try {
            const ntfyRes = await fetch(`${ntfyServer.replace(/\/$/, '')}/`, {
              method: 'POST',
              body: JSON.stringify({ topic, ...ntfyMessage, tags: ['game_die', 'tada'] }),
            });
            if (ntfyRes.ok) ntfySent++;
            else ntfyFailed++;
            return { topic, channel: 'ntfy', success: ntfyRes.ok, status: ntfyRes.status };
          } catch (err) {
            ntfyFailed++;
            return { topic, channel: 'ntfy', success: false, error: String(err) };
          }
        }),
      );

      const allDetails = [
        ...webPushResults.map((r) => outcome(r, 'webpush')),
        ...ntfyResults.map((r) => outcome(r, 'ntfy')),
      ];

      return jsonResponse({
        success:
          webPushSent > 0 || ntfySent > 0 || (webPushTargets.length === 0 && ntfyTopics.size > 0),
        webPushSent,
        webPushFailed,
        ntfySent,
        ntfyFailed,
        // The app compares it with its own: a topic on another server is another topic (#2607).
        ntfyServer: ntfyServer.replace(/\/$/, ''),
        totalTargets: targets.length,
        ntfyTopicsCount: ntfyTopics.size,
        details: allDetails,
      });
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders });
  },
};
