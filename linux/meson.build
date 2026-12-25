project('ludus',
  version: '1.2.0',
  meson_version: '>= 1.0',
  license: 'AGPL-3.0-or-later',
)

base_id = 'de.nexumia.Ludus'
# Nightly app next to the stable one (docs/tech/linux-host-app.md §7).
nightly = get_option('profile') == 'development'
app_id = nightly ? base_id + '.Devel' : base_id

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
  'ludus/library.py',
  'ludus/log_page.py',
  'ludus/main.py',
  'ludus/preferences.py',
  'ludus/restart_dialog.py',
  'ludus/settings_file.py',
  'ludus/window.py',
  subdir: 'ludus',
)
python.install_sources(
  'ludus/server/__init__.py',
  'ludus/server/client.py',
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
config.set('SERVER_ENTRY', get_option('server_entry'))
configure_file(
  input: 'ludus/config.py.in',
  output: 'config.py',
  configuration: config,
  install: true,
  install_dir: pythondir / 'ludus',
)

if nightly
  variant = [python, files('build-aux/nightly.py'), '@INPUT@', '@OUTPUT@', app_id]
  desktop = configure_file(input: 'data' / base_id + '.desktop',
    output: app_id + '.desktop', command: variant)
  metainfo = configure_file(input: 'data' / base_id + '.metainfo.xml',
    output: app_id + '.metainfo.xml', command: variant)
else
  desktop = files('data' / base_id + '.desktop')
  metainfo = files('data' / base_id + '.metainfo.xml')
endif
install_data(desktop, install_dir: get_option('datadir') / 'applications')
install_data(metainfo, install_dir: get_option('datadir') / 'metainfo')
install_data('data/icons/hicolor/scalable/apps' / base_id + '.svg',
  install_dir: get_option('datadir') / 'icons/hicolor/scalable/apps',
  rename: app_id + '.svg')

desktop_file_validate = find_program('desktop-file-validate', required: false)
if desktop_file_validate.found()
  test('validate-desktop', desktop_file_validate, args: [desktop])
endif
