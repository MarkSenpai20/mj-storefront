import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync('admin.html', 'utf8');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'admin.html must contain an inline <script> block');

const existingManifest = JSON.parse(fs.readFileSync('data.json', 'utf8'));

const sandbox: Record<string, unknown> = {};
vm.createContext(sandbox);
vm.runInContext(scriptMatch[1], sandbox, { filename: 'admin.inline.js' });

const createBlankManifest = sandbox.createBlankManifest as () => {
  brand: Record<string, string>;
  contacts: Array<{ id: string; label: string; handle: string; url: string; copyValue: string }>;
  apps: Array<Record<string, unknown>>;
};
const normalizeImportedData = sandbox.normalizeImportedData as (raw: unknown) => ReturnType<typeof createBlankManifest>;
const buildExportJson = sandbox.buildExportJson as (m: ReturnType<typeof createBlankManifest>) => string;
const moveArrayItem = sandbox.moveArrayItem as <T>(list: T[], index: number, delta: number) => T[];
const validateAppDraft = sandbox.validateAppDraft as (
  draft: { id: string; title: string },
  existing: Array<{ id: string }>,
  editingIndex: number
) => string;
const slugifyId = sandbox.slugifyId as (text: string) => string;

test('createBlankManifest creates valid empty storefront schema', () => {
  const blank = createBlankManifest();
  assert.equal(blank.apps.length, 0);
  assert.deepEqual(
    Array.from(blank.contacts.map((c) => c.id)),
    ['email', 'github', 'facebook', 'discord']
  );
  const parsed = JSON.parse(buildExportJson(blank));
  assert.deepEqual(parsed.apps, []);
  assert.equal(parsed.contacts.length, 4);
});

test('normalizeImportedData round-trips repository data.json cleanly', () => {
  const normalized = normalizeImportedData(existingManifest);
  assert.equal(normalized.brand.name, 'Build Archive');
  assert.equal(normalized.apps.length, 2);

  const exported = JSON.parse(buildExportJson(normalized));
  assert.equal(exported.apps[0].id, 'slatediff');
  assert.equal(exported.apps[0].downloads.length, 2);
  assert.equal(exported.apps[0].videoUrl, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
  assert.equal(exported.apps[1].id, 'ledgergrid');
  assert.equal(exported.apps[1].pricing, 'paid');
  assert.equal(exported.apps[1].downloadUrl, '');
  assert.equal(exported.apps[1].videoUrl, '');
  assert.equal(exported.apps[1].sourceAvailable, true);
});

test('normalizeImportedData supports alias fields and strips downloadUrl for paid apps', () => {
  const imported = normalizeImportedData({
    brandName: 'Custom Studio',
    tagline: 'Indie tools',
    contacts: { email: 'hi@studio.test', github: 'https://github.com/studio' },
    apps: [
      {
        title: 'Paid Tool',
        pricing: 'paid',
        platform: 'Windows, Web',
        downloadUrl: 'https://should-be-cleared.example/app.exe',
        sha256: 'abc123',
      },
    ],
  });
  assert.equal(imported.brand.name, 'Custom Studio');
  assert.equal(imported.brand.tagline, 'Indie tools');
  assert.equal(imported.contacts[0].handle, 'hi@studio.test');
  assert.equal(imported.contacts[0].url, 'mailto:hi@studio.test');
  const exported = JSON.parse(buildExportJson(imported));
  assert.equal(exported.apps[0].downloadUrl, '');
  assert.equal(exported.apps[0].checksum, 'abc123');
  assert.deepEqual(exported.apps[0].platforms, ['Windows', 'Web']);
});

test('moveArrayItem reorders safely without mutating source', () => {
  const orig = ['a', 'b', 'c'];
  assert.deepEqual(moveArrayItem(orig, 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(moveArrayItem(orig, 1, 1), ['a', 'c', 'b']);
  assert.deepEqual(moveArrayItem(orig, 0, -1), ['a', 'b', 'c']);
  assert.deepEqual(orig, ['a', 'b', 'c']);
});

test('validateAppDraft enforces required fields and unique ids', () => {
  const existing = [{ id: 'slatediff' }, { id: 'ledgergrid' }];
  assert.equal(validateAppDraft({ id: '', title: 'Demo' }, existing, -1), 'Application id is required.');
  assert.equal(validateAppDraft({ id: 'demo', title: '' }, existing, -1), 'Application title is required.');
  assert.match(validateAppDraft({ id: 'slatediff', title: 'Other' }, existing, -1), /already exists/);
  assert.equal(validateAppDraft({ id: 'slatediff', title: 'SlateDiff' }, existing, 0), '');
  assert.equal(slugifyId('My Cool App v2!'), 'my-cool-app-v2');
});
