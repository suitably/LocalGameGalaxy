project('ludus',
  version: '0.1.0',
  meson_version: '>= 1.0',
  license: 'AGPL-3.0-or-later',
)

app_id = 'de.nexumia.Ludus'

python = import('python').find_installation('python3')
pythondir = python.get_install_dir()

python.install_sources(
  'ludus/__init__.py',
  'ludus/__main__.py',
  'ludus/game_launcher.py',
  'ludus/library.py',
  'ludus/log_page.py',
  'ludus/main.py',
  'ludus/preferences.py',
  'ludus/settings_file.py',
  'ludus/window.py',
  subdir: 'ludus',
)
python.install_sources(
  'ludus/server/__init__.py',
  'ludus/server/client.py',
  'ludus/server/command.py',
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

install_data('data' / app_id + '.desktop', install_dir: get_option('datadir') / 'applications')
install_data('data' / app_id + '.metainfo.xml', install_dir: get_option('datadir') / 'metainfo')
install_data('data/icons/hicolor/scalable/apps' / app_id + '.svg',
  install_dir: get_option('datadir') / 'icons/hicolor/scalable/apps')

desktop_file_validate = find_program('desktop-file-validate', required: false)
if desktop_file_validate.found()
  test('validate-desktop', desktop_file_validate, args: [files('data' / app_id + '.desktop')])
endif
