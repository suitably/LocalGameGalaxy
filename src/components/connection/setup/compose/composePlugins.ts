/**
 * The optional companion server plugins the compose generator and its form know, listed once
 * (server plugin names, `PLUGINS` env of `server/`) [ID: LIB-COMPOSE-PLUGINS]
 */

export type ComposePluginId = 'melodiq' | 'tabletop' | 'notes';

export interface ComposeMount {
  /** Key in `ComposeHostPaths`. */
  pathKey: 'music' | 'models' | 'tabletop' | 'notes';
  target: string;
  comment: string;
  /** Label key of the folder field in the form. */
  label: string;
}

export interface ComposePlugin {
  id: ComposePluginId;
  /** Label key of the service checkbox. */
  label: string;
  mounts: readonly ComposeMount[];
  /** Env var that points the plugin at its mounted folder. */
  dirEnv: { name: string; value: string };
  /** Position of the checkbox and folder fields in the form (the file order differs). */
  formRank: number;
}

/** Plugins that always run; the draw pot needs no folder (pots go to config/drawpots/). */
export const BASE_COMPOSE_PLUGINS: readonly string[] = ['relay', 'drawpot'];

/** Order is the order of `PLUGINS`, volumes and env lines in the generated file. */
export const COMPOSE_PLUGINS: readonly ComposePlugin[] = [
  {
    id: 'melodiq',
    label: 'settings.compose_service_melodiq',
    mounts: [
      {
        pathKey: 'music',
        target: '/app/music',
        comment: 'Melodiq: UltraStar song library',
        label: 'settings.compose_path_music',
      },
      {
        pathKey: 'models',
        target: '/app/models',
        comment: 'Melodiq: AI models',
        label: 'settings.compose_path_models',
      },
    ],
    dirEnv: { name: 'MUSIC_DIR', value: '/app/music' },
    formRank: 0,
  },
  {
    id: 'tabletop',
    label: 'settings.compose_service_tabletop',
    mounts: [
      {
        pathKey: 'tabletop',
        target: '/app/tabletop',
        comment: 'Tabletop: games, saved ones in saved/',
        label: 'settings.compose_path_tabletop',
      },
    ],
    dirEnv: { name: 'TABLETOP_DIR', value: '/app/tabletop' },
    formRank: 2,
  },
  {
    id: 'notes',
    label: 'settings.compose_service_notes',
    mounts: [
      {
        pathKey: 'notes',
        target: '/app/notes',
        comment: 'old Melodiq Notes library (moved into song folders)',
        label: 'settings.compose_path_notes',
      },
    ],
    dirEnv: { name: 'NOTES_DIR', value: '/app/notes' },
    formRank: 1,
  },
];

/** The plugins in the order the form shows them. */
export const COMPOSE_PLUGINS_IN_FORM_ORDER: readonly ComposePlugin[] = [...COMPOSE_PLUGINS].sort(
  (a, b) => a.formRank - b.formRank,
);
