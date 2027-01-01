project('ludus',
  version: '1.3.2',
  meson_version: '>= 1.0',
  license: 'AGPL-3.0-or-later',
)

base_id = 'de.nexumia.Ludus'
# Nightly app next to the stable one (docs/tech/linux-host-app.md §7).
nightly = get_option('profile') == 'development'
app_id = nightly ? base_id + '.Devel' : base_id

i18n = import('i18n')
python = import('python').find_installation('python3')
pythondir = python.get_install_dir()

python.install_sources(
  'ludus/__init__.py',
  'ludus/__main__.py',
  'ludus/demo.py',
  'ludus/downloads.py',
  'ludus/downloads_monitor.py',
  'ludus/downloads_page.py',
  'ludus/game_launcher.py',
  'ludus/headline.py',
  'ludus/i18n.py',
  'ludus/library.py',
  'ludus/log_page.py',
  'ludus/main.py',
  'ludus/preferences.py',
  'ludus/restart_dialog.py',
  'ludus/auto_page.py',
  'ludus/auto_rows.py',
  'ludus/auto_separation.py',
  'ludus/auto_session.py',
  'ludus/separation.py',
  'ludus/separation_box.py',
  'ludus/separation_watch.py',
  'ludus/settings_file.py',
  'ludus/share.py',
  'ludus/share_device_rows.py',
  'ludus/share_devices.py',
  'ludus/share_errors.py',
  'ludus/share_found.py',
  'ludus/share_found_group.py',
  'ludus/share_frame.py',
  'ludus/share_give.py',
  'ludus/share_items.py',
  'ludus/share_note.py',
  'ludus/share_page.py',
  'ludus/share_rows.py',
  'ludus/share_session.py',
  'ludus/share_stem_groups.py',
  'ludus/share_stems.py',
  'ludus/share_lyrics.py',
  'ludus/share_lyrics_box.py',
  'ludus/share_take.py',
  'ludus/server_monitor.py',
  'ludus/song_row.py',
  'ludus/songs.py',
  'ludus/songs_page.py',
  'ludus/songs_row.py',
  'ludus/songs_watch.py',
  'ludus/get_page.py',
  'ludus/window.py',
  subdir: 'ludus',
)
python.install_sources(
  'ludus/server/__init__.py',
  'ludus/server/client.py',
  'ludus/server/library_client.py',
  'ludus/server/share_client.py',
  'ludus/server/command.py',
  'ludus/server/interfaces.py',
  'ludus/server/links.py',
  'ludus/server/output.py',
  'ludus/server/supervisor.py',
  subdir: 'ludus/server',
)
# Loaded next to the Python files, also from the source tree.
install_data('ludus/style.css', install_dir: pythondir / 'ludus')

conf = configuration_data()
conf.set('PYTHON', python.full_path())
conf.set('PYTHONDIR', get_option('prefix') / pythondir)
configure_file(
  input: 'data/ludus.in',
  output: 'ludus',
  configuration: conf,
  install: true,
  install_dir: get_option('bindir'),
  install_mode: 'rwxr-xr-x',
)

config = configuration_data()
config.set('APP_ID', app_id)
config.set('BUILD_LABEL', get_option('build_label'))
config.set('LOCALEDIR', get_option('prefix') / get_option('localedir'))
config.set('SERVER_ENTRY', get_option('server_entry'))
configure_file(
  input: 'ludus/config.py.in',
  output: 'config.py',
  configuration: config,
  install: true,
  install_dir: pythondir / 'ludus',
)

subdir('po')

# The German entries are merged into the desktop file and the metainfo.
desktop_in = files('data' / base_id + '.desktop')
metainfo_in = files('data' / base_id + '.metainfo.xml')
if nightly
  variant = [python, files('build-aux/nightly.py'), '@INPUT@', '@OUTPUT@', app_id]
  desktop_in = configure_file(input: desktop_in,
    output: app_id + '.desktop.in', command: variant)
  metainfo_in = configure_file(input: metainfo_in,
    output: app_id + '.metainfo.xml.in', command: variant)
endif
desktop = i18n.merge_file(type: 'desktop', po_dir: 'po',
  input: desktop_in, output: app_id + '.desktop',
  install: true, install_dir: get_option('datadir') / 'applications')
i18n.merge_file(type: 'xml', po_dir: 'po',
  input: metainfo_in, output: app_id + '.metainfo.xml',
  install: true, install_dir: get_option('datadir') / 'metainfo')
install_data('data/icons/hicolor/scalable/apps' / base_id + '.svg',
  install_dir: get_option('datadir') / 'icons/hicolor/scalable/apps',
  rename: app_id + '.svg')

desktop_file_validate = find_program('desktop-file-validate', required: false)
if desktop_file_validate.found()
  test('validate-desktop', desktop_file_validate, args: [desktop])
endif
