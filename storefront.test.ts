import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const appSource = fs.readFileSync('app.js', 'utf8');
const rawManifest = JSON.parse(fs.readFileSync('data.json', 'utf8'));

const sandbox: Record<string, unknown> = { URL, encodeURIComponent };
vm.createContext(sandbox);
vm.runInContext(appSource, sandbox, { filename: 'app.js' });

const validateData = sandbox.validateData as (data: unknown) => {
  brand: Record<string, unknown>;
  contacts: Array<Record<string, unknown>>;
  apps: Array<{
    id: string;
    title: string;
    pricing: 'free' | 'paid';
    platforms: string[];
    downloadUrl: string;
    sourceAvailable: boolean;
    checksum: string;
  }>;
};
const filterApps = sandbox.filterApps as (
  apps: ReturnType<typeof validateData>['apps'],
  filters: { query?: string; pricing?: string; platform?: string }
) => ReturnType<typeof validateData>['apps'];
const buildMailtoHref = sandbox.buildMailtoHref as (email: string, appTitle?: string) => string;
const isSafeUrl = sandbox.isSafeUrl as (url: string) => boolean;
const escapeHtml = sandbox.escapeHtml as (val: string) => string;
const formatChecksumShort = sandbox.formatChecksumShort as (checksum: string) => string;
const getPrimaryEmail = sandbox.getPrimaryEmail as (contacts: Array<Record<string, unknown>>) => string;

test('data.json manifest validates cleanly with 2 sample entries', () => {
  const validated = validateData(rawManifest);
  assert.equal(validated.apps.length, 2);
  assert.equal(validated.apps[0].pricing, 'free');
  assert.equal(validated.apps[1].pricing, 'paid');
  assert.equal(validated.apps[1].sourceAvailable, true);
  assert.equal(validated.apps[1].downloadUrl, '');
  assert.ok(validated.contacts.length >= 4);
});

test('filterApps filters by pricing, platform, and search query', () => {
  const { apps } = validateData(rawManifest);

  assert.equal(filterApps(apps, { pricing: 'all', platform: 'all', query: '' }).length, 2);
  assert.deepEqual(
    filterApps(apps, { pricing: 'free', platform: 'all', query: '' }).map((a) => a.id),
    ['slatediff']
  );
  assert.deepEqual(
    filterApps(apps, { pricing: 'paid', platform: 'all', query: '' }).map((a) => a.id),
    ['ledgergrid']
  );
  assert.deepEqual(
    filterApps(apps, { pricing: 'all', platform: 'Android', query: '' }).map((a) => a.id),
    ['slatediff']
  );
  assert.deepEqual(
    filterApps(apps, { pricing: 'all', platform: 'Web', query: '' }).map((a) => a.id),
    ['ledgergrid']
  );
  assert.deepEqual(
    filterApps(apps, { pricing: 'all', platform: 'Windows', query: 'ledger' }).map((a) => a.id),
    ['ledgergrid']
  );
  assert.equal(
    filterApps(apps, { pricing: 'free', platform: 'Web', query: '' }).length,
    0
  );
});

test('buildMailtoHref pre-fills subject for paid app negotiation', () => {
  const email = getPrimaryEmail(rawManifest.contacts);
  assert.equal(email, 'dev@example.com');
  const href = buildMailtoHref(email, 'LedgerGrid');
  assert.ok(href.startsWith('mailto:dev@example.com?subject='));
  assert.ok(href.includes(encodeURIComponent('Source Code Inquiry: LedgerGrid')));
});

test('isSafeUrl blocks javascript: and data: URIs while permitting relative and https/mailto', () => {
  assert.equal(isSafeUrl('https://github.com/user/repo/releases'), true);
  assert.equal(isSafeUrl('mailto:dev@example.com'), true);
  assert.equal(isSafeUrl('./assets/slatediff.jpg'), true);
  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeUrl(''), false);
});

test('escapeHtml neutralizes HTML special characters', () => {
  assert.equal(
    escapeHtml(`<img src=x onerror="alert('xss')">&`),
    '&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;'
  );
});

test('formatChecksumShort compresses SHA-256 hashes cleanly', () => {
  assert.equal(
    formatChecksumShort('8f14e45fceea167a5a36dedd4bea2543a9b7c2d10e48f3a1204c9e2b77d6a510'),
    '8f14e45f...77d6a510'
  );
  assert.equal(formatChecksumShort('abc123'), 'abc123');
  assert.equal(formatChecksumShort(''), '');
});

test('parseYouTubeId and embed/watch builders support standard YouTube URL formats', () => {
  const parseYouTubeId = sandbox.parseYouTubeId as (url: unknown) => string;
  const buildYouTubeEmbedUrl = sandbox.buildYouTubeEmbedUrl as (url: unknown) => string;
  const buildYouTubeWatchUrl = sandbox.buildYouTubeWatchUrl as (url: unknown) => string;

  assert.equal(parseYouTubeId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(parseYouTubeId('https://youtu.be/aqz-KE-bpKQ?t=12'), 'aqz-KE-bpKQ');
  assert.equal(parseYouTubeId('https://www.youtube.com/embed/aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(parseYouTubeId('https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(parseYouTubeId('https://www.youtube.com/shorts/aqz-KE-bpKQ'), 'aqz-KE-bpKQ');

  assert.equal(
    buildYouTubeEmbedUrl('https://youtu.be/aqz-KE-bpKQ'),
    'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ'
  );
  assert.equal(
    buildYouTubeWatchUrl('https://www.youtube.com/embed/aqz-KE-bpKQ'),
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
  );

  assert.equal(parseYouTubeId(''), '');
  assert.equal(parseYouTubeId(null), '');
  assert.equal(parseYouTubeId('https://vimeo.com/123456789'), '');
  assert.equal(parseYouTubeId('javascript:alert(1)'), '');
  assert.equal(buildYouTubeEmbedUrl('https://example.com/watch?v=aqz-KE-bpKQ'), '');
});
