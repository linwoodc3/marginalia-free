import importlib.util
import json
import stat
import tempfile
import unittest
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location('prepare_release', Path(__file__).with_name('prepare-release.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PrepareReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def archive(self, additions=None, full=True):
        target = self.root / 'release.zip'
        with zipfile.ZipFile(target, 'w') as archive:
            archive.writestr('marginalia/manifest.json', json.dumps({'id': 'marginalia', 'version': '0.3.0'}))
            if full:
                for file in module.REQUIRED - {'manifest.json'}:
                    archive.writestr('marginalia/' + file, 'runtime')
                archive.writestr('marginalia/fonts/MarginaliaSans.ttf', 'font')
                for style in ['Regular', 'Medium', 'Italic', 'MediumItalic']:
                    archive.writestr(f'marginalia/fonts/Roboto/Roboto-{style}.ttf', 'font')
                archive.writestr('marginalia/assets/fonts/report.txt', 'asset')
                archive.writestr('marginalia/data.json', 'never import settings')
                archive.writestr('marginalia/package.json', '{"scripts":{"build":"do not execute"}}')
            for name, value in (additions or {}).items():
                archive.writestr(name, value)
        return target

    def test_nested_release_extracts_only_runtime(self):
        target = self.archive()
        stage = Path(module.prepare(target, self.root))
        self.assertTrue((stage / 'main.js').is_file())
        self.assertTrue((stage / 'fonts/Roboto/Roboto-Regular.ttf').is_file())
        self.assertFalse((stage / 'data.json').exists())
        self.assertFalse((stage / 'package.json').exists())
        self.assertTrue(target.exists())

    def test_source_only_archive_rejected_before_staging(self):
        target = self.archive(full=False)
        with self.assertRaisesRegex(ValueError, 'prebuilt'):
            module.prepare(target, self.root)
        self.assertEqual([p.name for p in self.root.iterdir()], ['release.zip'])

    def test_traversal_and_ambiguous_packages_rejected(self):
        for additions, message in [({'../escaped': 'bad'}, 'Unsafe'), ({'another/manifest.json': json.dumps({'id':'marginalia'})}, 'exactly one')]:
            target = self.archive(additions)
            with self.assertRaisesRegex(ValueError, message):
                module.prepare(target, self.root)
        self.assertFalse((self.root.parent / 'escaped').exists())

    def test_symlink_entries_rejected(self):
        target = self.archive()
        with zipfile.ZipFile(target, 'a') as archive:
            entry = zipfile.ZipInfo('marginalia/assets/link')
            entry.create_system = 3
            entry.external_attr = (stat.S_IFLNK | 0o777) << 16
            archive.writestr(entry, '/outside')
        with self.assertRaisesRegex(ValueError, 'Unsupported'):
            module.prepare(target, self.root)


if __name__ == '__main__':
    unittest.main()
