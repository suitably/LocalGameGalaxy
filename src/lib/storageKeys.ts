/** Storage key registry [ID: LIB-STORAGE]: every localStorage key and key prefix used by the app. */

export const STORAGE_KEYS = {
  // This device's stable id (player seats, src/lib/deviceIdentity.ts)
  DEVICE_ID: 'lgg_device_id',

  // Companion helper configuration
  HELPER_URL: 'melodiq_helper_url',
  HELPER_TOKEN: 'melodiq_helper_token',
  HELPER_ACTIVE: 'melodiq_enable_helper',
  /** '1' once the user confirmed the copyright note of library sharing (ADR-0015). */
  LIBRARY_SHARE_NOTE_SEEN: 'galaxy_library_share_note_seen',
  /** Docker compose generator choices in Settings → Server. */
  COMPOSE_GENERATOR: 'galaxy_compose_generator',
  /** Token of the server setup wizard before a server is connected with it. */
  SETUP_TOKEN_DRAFT: 'galaxy_setup_token_draft',
  SIGNALING_URL: 'galaxy_signaling_url',
  /** Tracker built into the companion server, as last detected: `{ helperUrl, url }`. */
  SIGNALING_DETECTED: 'galaxy_signaling_detected',
  WEBRTC_STUN_CUSTOM_URLS: 'galaxy_stun_custom_urls',
  WEBRTC_STUN_PREFERENCES: 'galaxy_stun_preferences',
  /** Optional TURN relay `{ url, username, credential }`, off when absent (#652). */
  WEBRTC_TURN_SERVER: 'galaxy_turn_server',
  /** Use the Nexumia TURN relay (worker `/api/turn`) when no own TURN is set; boolean, default on. */
  WEBRTC_DEFAULT_RELAY: 'galaxy_default_relay',
  /** Phone: its secret per party code, newest last (`lib/webrtc/logic/deviceSecrets.ts`, #2190). */
  WEBRTC_PARTY_SECRETS: 'galaxy_party_secrets',
  /** Host: secret hash and certificate of the phone each device id belongs to, newest last (same file). */
  WEBRTC_KNOWN_DEVICES: 'galaxy_known_devices',

  // Client connection states
  CLIENT_PROFILE: 'melodiq_client_profile',
  /** Set once the phone has seen the Melodiq welcome page (first join). */
  MELODIQ_CLIENT_WELCOMED: 'melodiq_client_welcomed',
  PROFILES: 'melodiq_profiles',
  ACTIVE_SESSION: 'melodiq_active_session',
  CURRENT_SONG_PARTICIPANTS: 'melodiq_current_song_participants',
  MELODIQ_DISABLED_TRACKER_URLS: 'melodiq_disabled_tracker_urls',
  MELODIQ_TRACKER_PREFERENCES: 'melodiq_tracker_preferences',
  MELODIQ_CARD_SIZE: 'melodiq_card_size',
  MELODIQ_MIC_SLOTS: 'melodiq_mic_slots',
  MELODIQ_MIC_NAMES: 'melodiq_mic_names',
  MELODIQ_MIC_ORIGINAL_NAMES: 'melodiq_mic_original_names',
  /** '1' for this browser session: play songs without a singer, do not ask again (#1285). */
  MELODIQ_LYRICS_ONLY: 'melodiq_lyrics_only',
  MELODIQ_CLIENT_ROLES: 'melodiq_client_roles',
  MELODIQ_SAVED_TIME: 'melodiq_saved_time',
  /** Melodiq's own phone code until #1268; only read, to forward old links (`logic/hostCode.ts`). */
  MELODIQ_PARTY_ID: 'melodiq_party_id',
  /** Address for invite links set in Settings > Connectivity (`lib/inviteOrigin.ts`). */
  MELODIQ_HOST_BASE_URL: 'melodiq_host_base_url',
  /** Pass of the TVs this host invited (session storage; `logic/screenPass.ts`). */
  MELODIQ_SCREEN_PASS: 'melodiq_screen_pass',
  DARTS_GAME_STATE: 'darts_game_state',

  // Queue & play state
  NOW_PLAYING: 'melodiq_now_playing',
  QUEUE: 'melodiq_queue',
  SONG_HISTORY: 'melodiq_song_history',

  // Melodiq Legacy Profile Migration
  MELODIQ_P1_NAME: 'melodiq_p1_name',
  MELODIQ_P2_NAME: 'melodiq_p2_name',
  MELODIQ_P1_HUE: 'melodiq_p1_hue',
  MELODIQ_P2_HUE: 'melodiq_p2_hue',
  MELODIQ_P1_DEVICE: 'melodiq_p1_device',
  MELODIQ_P2_DEVICE: 'melodiq_p2_device',

  // Melodiq Playlists & Session
  /** Favourite song ids (JSON array) when the song library is stored on this device (#636). */
  MELODIQ_FAVORITES: 'melodiq_favorites',
  /** Song lists of versions before #2591, which now keeps them in the Cache API; removed on sight. */
  MELODIQ_META_CACHE: 'melodiq_library_cache',
  MELODIQ_PHONE_META_CACHE: 'melodiq_phone_meta_cache',
  /** Before #1241 one key held a phone's copy of its host's list too; removed on sight. */
  MELODIQ_META_CACHE_LEGACY: 'melodiq_meta_cache',

  // Melodiq Settings
  MELODIQ_SHOW_OVERLAY: 'melodiq_show_overlay',
  MELODIQ_SHOW_SLIDER: 'melodiq_show_slider',
  MELODIQ_SHOW_NOTE_LABELS: 'melodiq_show_note_labels',
  MELODIQ_SHOW_VIDEO_ERRORS: 'melodiq_show_video_errors',
  MELODIQ_CUSTOM_LAYOUTS: 'melodiq_custom_layouts',
  MELODIQ_CUSTOM_TARGET_COLUMNS: 'melodiq_custom_target_columns',
  MELODIQ_SONG_VOLUME: 'melodiq_song_volume',
  MELODIQ_MASTER_VOLUME: 'melodiq_master_volume',
  MELODIQ_VOCALS_VOLUME: 'melodiq_vocals_volume',
  MELODIQ_GOLDEN_NOTE_MULTIPLIER: 'melodiq_golden_note_multiplier',
  MELODIQ_DEFAULT_VIEW_MODE: 'melodiq_default_view_mode',
  MELODIQ_AUTOPLAY_NO_PLAYERS: 'melodiq_autoplay_no_players',
  MELODIQ_AUTOPLAY_WITH_PLAYERS: 'melodiq_autoplay_with_players',
  MELODIQ_HIDE_BACKGROUND_VIDEO: 'melodiq_hide_background_video',
  /** '1' once the player allowed YouTube background videos on this device (#645). */
  MELODIQ_YOUTUBE_CONSENT: 'melodiq_youtube_consent',
  MELODIQ_FALLBACK_BACKGROUND_URL: 'melodiq_fallback_background_url',
  MELODIQ_LYRICS_SCALE: 'melodiq_lyrics_scale',
  MELODIQ_ENABLE_LYRICS_ZOOM: 'melodiq_enable_lyrics_zoom',
  MELODIQ_LYRICS_LINES: 'melodiq_lyrics_lines',
  MELODIQ_LYRICS_ROWS: 'melodiq_lyrics_rows',
  MELODIQ_LYRICS_MIN_FIT: 'melodiq_lyrics_min_fit',
  MELODIQ_LYRICS_POSITION: 'melodiq_lyrics_position',
  MELODIQ_AUDIO_PLAYBACK_MODE: 'melodiq_audio_playback_mode',
  MELODIQ_SHOW_SCOREBOARD_QR_CODE: 'melodiq_show_scoreboard_qr_code',
  MELODIQ_MIC_LATENCY: 'melodiq_mic_latency',

  // Melodiq Notes preferences
  MELODIQ_NOTES_SOUND_CONFIG: 'melodiq_notes_sound_config',
  MELODIQ_NOTES_SEEK_LEAD_IN: 'melodiq_notes_seek_lead_in',
  /** This device's input latency as a pult (ms, calibrated against the stage). */
  MELODIQ_NOTES_INPUT_LATENCY: 'melodiq_notes_input_latency',
  /** Whether notes played on a MIDI instrument sound through the browser ('0' = off, default on). */
  MELODIQ_NOTES_MIDI_SOUND: 'melodiq_notes_midi_sound',
  /** The song last on stage (`LastSong` JSON), opened again on the next visit (#635). */
  MELODIQ_NOTES_LAST_SONG: 'melodiq_notes_last_song',
  /** The instrument the player last picked; a new song seats them on a matching part (#635). */
  MELODIQ_NOTES_INSTRUMENT: 'melodiq_notes_instrument',
  /** Best result per player and song, plus practice bests per speed (`SongResult[]` JSON, #699, #899). */
  MELODIQ_NOTES_RESULTS: 'melodiq_notes_results',
  /** Colours of the judgements on the stage ('standard' | 'colorblind', #699). */
  MELODIQ_NOTES_JUDGEMENT_PALETTE: 'melodiq_notes_judgement_palette',
  /** What the vocal lane on the stage shows ('off' | 'lyrics' | 'pitch'); default 'lyrics'. */
  MELODIQ_NOTES_VOCAL_LANE: 'melodiq_notes_vocal_lane',
  /** Whether the drum percussion lane is judged ('1'); default display-only (#571). */
  MELODIQ_NOTES_JUDGE_PERCUSSION: 'melodiq_notes_judge_percussion',

  /**
   * Players entered on this device, shared by the setup screens of all games
   * (`RosterPlayer[]` JSON, `src/modules/player-management/localRoster.ts`).
   */
  LOCAL_ROSTER: 'galaxy_local_roster',

  // Werewolf game state
  WEREWOLF_STATE: 'werewolf-game-state',
  /** Werewolf's own player list until #2645; only read, as a migration source of `LOCAL_ROSTER`. */
  WEREWOLF_SETUP_PLAYERS: 'werewolf-setup-players',
  WEREWOLF_CUSTOM_ROLES: 'werewolf-custom-roles',
  WEREWOLF_SETTINGS: 'werewolf-setup-settings',
  WEREWOLF_TTS_ENABLED: 'werewolf_narrator_tts_enabled',

  // Imposter game settings
  IMPOSTER_SETTINGS: 'imposter-setup-settings',
  IMPOSTER_SETUP_PLAYERS: 'imposter-setup-players',
  IMPOSTER_SEEN_INFO: 'imposter-has-seen-info',
  /** The running round on one device; removed when it ends (#1374). */
  IMPOSTER_ROUND: 'imposter-round',

  // Whisperword (Flüsterwort) setup
  WHISPERWORD_SETTINGS: 'whisperword-setup-settings',
  WHISPERWORD_SETUP_PLAYERS: 'whisperword-setup-players',
  /** The running round; removed when it ends (#1374). */
  WHISPERWORD_ROUND: 'whisperword-round',

  // GitHub direct integration
  GITHUB_TOKEN: 'nexumia_github_token',
  GITHUB_OWNER: 'nexumia_github_owner',
  GITHUB_REPO: 'nexumia_github_repo',
  /** What the key may be used for (`lib/githubUses.ts`): 'true' or 'false'. */
  GITHUB_USE_FEEDBACK: 'nexumia_github_use_feedback',
  GITHUB_USE_GUESSART: 'nexumia_github_use_guessart',
  GITHUB_USE_SONGS: 'nexumia_github_use_songs',

  // Push notification relay for async games (GuessArt, etc.)
  PUSH_RELAY_URL: 'galaxy_push_relay_url',
  /** This device's Web Push subscription with the site's own sender (`lib/push/siteWebPush.ts`). */
  PUSH_SITE_SUBSCRIPTION: 'galaxy_push_site_subscription',
  NOTIFICATION_METHOD: 'galaxy_notification_method',
  NOTIFICATION_CHOICE_DISMISSED: 'galaxy_notification_choice_dismissed',
  NTFY_SERVER_URL: 'galaxy_ntfy_server_url',
  NTFY_TOPIC: 'galaxy_ntfy_topic',

  // Sudoku
  SUDOKU_STATE: 'galaxy_sudoku_state',
  SUDOKU_STATS: 'galaxy_sudoku_stats',

  // Wordle
  WORDLE_STATS: 'galaxy_wordle_stats',
  /** Wordle setting "Only dictionary words" (JSON boolean, default true). */
  WORDLE_DICTIONARY_ONLY: 'galaxy_wordle_dictionary_only',

  // Cards
  CARDS_LOBBY_PLAYERS: 'cards_lobby_players',
  /** The open score sheet of the card trackers, kept until "New game" (#1374). */
  CARDS_CURRENT_GAME: 'cards_current_game',
  /** Player names for scripted card games on one device (Spieltisch). */
  TABLETOP_CARD_PLAYERS: 'tabletop_card_players',
  /** 'play' or 'table': what the host of a room card game chose last (session storage). */
  TABLETOP_HOST_SEAT: 'tabletop_host_seat',
  /** '1' = run the Lua scripts of imported Workshop games on this host (experimental, #705). */
  TABLETOP_LUA_RUNTIME: 'tabletop_lua_runtime',

  // Knister & Qwixx
  KNISTER_CURRENT_GAME: 'knister_current_game',
  KNISTER_SHOW_DICE: 'knister_show_dice',
  KNISTER_HIGHSCORE: 'knister_highscore',
  QWIXX_MY_SHEET: 'qwixx_my_sheet',
  QWIXX_SHOW_DICE: 'qwixx_show_dice',
  /** Qwixx on one device for several players: every sheet + whose sheet is open (#467). */
  QWIXX_LOCAL_TABLE: 'qwixx_local_table',

  // Kniffel
  KNIFFEL_CURRENT_GAME: 'kniffel_current_game',
  KNIFFEL_SHOW_DICE: 'kniffel_show_dice',
  /** Rules the host picked last for Kniffel in a party room (`kniffel` | `international`). */
  KNIFFEL_ROOM_RULES: 'kniffel_room_rules',
  /** The host's last choice in a party room's dice game: real dice on the table (`true` | `false`). */
  PARTY_OWN_DICE: 'party_own_dice',

  // GuessArt
  GUESSART_SEEN_INFO: 'guessart_seen_info',
  GUESSART_LOBBY_PLAYERS: 'guessart_lobby_players_v2',
  /** Pre-v2 roster key, only read as a migration source by `useLobbyPlayers`. */
  GUESSART_LOBBY_PLAYERS_LEGACY: 'guessart_lobby_players',

  // Storyteller
  STORYTELLER_LOBBY_PLAYERS: 'storyteller_lobby_players',
  STORYTELLER_LOBBY_MODIFIERS: 'storyteller_lobby_modifiers',

  /** Names TuneTrace in the shared player list (`LOCAL_ROSTER`); nothing is stored under it. */
  TUNETRACE_PLAYERS: 'tunetrace_players',
  /** Most songs of a TuneTrace game together, per deck id (`Record<string, number>` JSON, #2564). */
  TUNETRACE_TOGETHER_BEST: 'tunetrace_together_best',
  /** The running TuneTrace game with timelines; removed when it ends (#2676). */
  TUNETRACE_TIMELINE_GAME: 'tunetrace_timeline_game',
  /** The last choices in the setup of that game (#2676). */
  TUNETRACE_TIMELINE_OPTIONS: 'tunetrace_timeline_options',

  // Universal Party
  PARTY_MY_PLAYER_ID: 'party_my_player_id',
  /** Player name shared by the party lobby and party games (historical key name). */
  PARTY_PLAYER_NAME: 'guessart_player_name',
  /** Set once this device answered or skipped the lobby's question for a name. */
  PARTY_NAME_ASKED: 'galaxy_party_name_asked',
  HOST_ROOM_CODE: 'galaxy_host_room_code',
  /** Saved Stammtisch rooms (`src/features/party/logic/stammtisch.ts`). */
  STAMMTISCH_ROOMS: 'galaxy_stammtisch_rooms',
  /** Room id of the Stammtisch this device opens on app start. */
  STAMMTISCH_AUTO_OPEN: 'galaxy_stammtisch_auto_open',
  /** Session flag: the auto-open already happened in this app session. */
  STAMMTISCH_AUTO_OPENED: 'galaxy_stammtisch_auto_opened',

  // Draw pot (Lostopf): pots this device hosts (with admin keys), its own draw history
  // and its secret id per pot
  DRAWPOT_HOSTED: 'drawpot_hosted',
  DRAWPOT_HISTORY: 'drawpot_history',
  DRAWPOT_PARTICIPANTS: 'drawpot_participants',
  /** The form of a pot that is not created yet (`logic/createDraft.ts`, #2199). */
  DRAWPOT_DRAFT: 'drawpot_draft',

  // Connection & WebApp
  SHARE_WEBAPP_URL: 'nexumia_share_webapp_url',

  // App & Environment
  /** Ids of the games opened last, newest first (`string[]` JSON, `src/lib/recentGames.ts`). */
  RECENT_GAMES: 'galaxy_recent_games',
  /** `'true'` once the hub's install banner was closed; it then stays closed on this device. */
  PWA_BANNER_DISMISSED: 'pwa-banner-dismissed',
  /** Version this device ran last, for the What's New notice (JSON, `src/lib/whatsNew/lastVersion.ts`). */
  APP_LAST_VERSION: 'lgg_last_version',
  LANGUAGE: 'lgg_language',
  LANGUAGE_LEGACY: 'language',
  /** Colour mode setting: `system` | `dark` | `light` (src/lib/colorMode.ts, DESIGN.md §9). */
  COLOR_MODE: 'lgg_color_mode',
  /** Text size of this device (`lib/textSize.ts`). */
  TEXT_SIZE: 'lgg_text_size',
  EXCALIDRAW_LIBRARY: 'guessart_excalidraw_library',
  /** Switches `debug`/`info` log output on: `1` (all scopes) or a comma-separated scope list (src/lib/logger.ts). */
  DEBUG_LOG: 'lgg_debug_log',
  /** Timestamp of the last automatic reload after a failed lazy chunk load (src/lib/chunkReload.ts). */
  CHUNK_RELOAD_AT: 'lgg_chunk_reload_at',
  /** 'true' once the Android local network permission was explained (src/lib/localNetwork.ts). */
  LOCAL_NETWORK_PROMPTED: 'lgg_local_network_prompted',
} as const;

export const STORAGE_PREFIXES = {
  PARTY_STATE: 'galaxy_party_state_',
  PARTY_HOST_ID: 'party_host_id_',
  /** Join data of the host's room listener per party room (session storage; ADR-0014 path A). */
  PARTY_DIRECT_JOIN: 'party_direct_join_',
  /** The chosen standby per party room (session storage; `partyStandby.ts`). */
  PARTY_STANDBY: 'party_standby_',
  /** When this device last pinged in a party room (session storage; `universalPartyManager.ts`). */
  PARTY_ALIVE_AT: 'party_alive_at_',
  /** Public device keys by player id per party room (session storage; `partyDeviceKeys.ts`). */
  PARTY_DEVICE_KEYS: 'party_device_keys_',
  /** The same for the members of a saved Stammtisch, kept for good (`partyDeviceKeys.ts`). */
  STAMMTISCH_MEMBER_KEYS: 'galaxy_stammtisch_member_keys_',
  /** This device's own key pair per player id where IndexedDB fails (session storage; `deviceSealKey.ts`). */
  DEVICE_KEY_PAIR: 'party_device_key_pair_',
  /**
   * MQTT end-to-end key per party room (session storage) or per "play over days" game id
   * (local storage), base64url AES-GCM 256 (`src/modules/sync/roomKeys.ts`, ADR 0009).
   */
  ROOM_KEY: 'galaxy_room_key_',
  /** Highest message number per sender, per MQTT topic (`modules/sync/messageNumbers.ts`, #2194). */
  MESSAGE_NUMBERS: 'galaxy_message_numbers_',
  /** Last state of a room game per party room (Stammtisch resume, `modules/room-game/roomSnapshot.ts`). */
  ROOM_GAME_SNAPSHOT: 'galaxy_room_game_snapshot_',
  /** A Melodiq phone's copy of its host's queue, for a host change (#1241). */
  MELODIQ_QUEUE_CARRY: 'melodiq_queue_carry_',
  /** State of a sealed room game on its host, per channel (session storage; `sealedGameKeep.ts`). */
  SEALED_GAME: 'galaxy_sealed_game_',
  /** "Played tonight" list per party room (`modules/party/logic/playedTonightStore.ts`). */
  PLAYED_TONIGHT: 'galaxy_played_tonight_',
  GAME_RELAY: 'galaxy_game_relay_',
  /** Running scripted card game per `<game id>:<local or the id of the room this device hosts>`. */
  TABLETOP_SCRIPTED: 'tabletop_scripted_',
  /** Last table settings (house rules) of a scripted card game per game id, preset for the next match. */
  TABLETOP_SCRIPT_OPTIONS: 'tabletop_script_options_',
  /** This device's own Qwixx sheet in a party room, per room id (#467). */
  QWIXX_ROOM_SHEET: 'qwixx_room_sheet_',
  /** Turn push of a game over days that is still to be sent, per game id (`modules/sync/pendingTurnPushes.ts`). */
  PENDING_TURN_PUSH: 'galaxy_pending_turn_push_',
  GUESSART_GAME_ALIAS: 'guessart_game_alias_',
  GUESSART_LOCAL_PLAYERS: 'guessart_local_players_',
  GUESSART_TEMP_LOCAL_PLAYERS: 'guessart_temp_local_players_',
  STORYTELLER_LOCAL_PLAYERS: 'storyteller_local_players_',
  /** Unsent text of the current turn per story; in a room in session storage (`storyDraft.ts`, #2199). */
  STORYTELLER_DRAFT: 'storyteller_draft_',
  WEBRTC_TRACKER_URLS: '_tracker_urls',
  WEBRTC_TRACKER_PREF: '_tracker_preferences',
  /** Peer ids of every connection, stored until #1458; `WebRTCHostProvider` removes it. */
  WEBRTC_ACTIVE_PEERS_LEGACY: '_active_peer_ids',
} as const;
