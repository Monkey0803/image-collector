const test = require('node:test');
const assert = require('node:assert/strict');
const MediaCore = require('../media-core');

test('retry retains every candidate, source page and stream descriptor', () => {
  const image = { url: 'https://cdn.test/master.m3u8', candidateUrls: ['https://cdn.test/master.m3u8', 'https://cdn.test/alternate'], originalCandidates: ['https://cdn.test/original'], pageUrl: 'https://site.test/post', frameUrl: 'https://site.test/frame', kind: 'manifest', platform: 'twitter', contentType: 'application/vnd.apple.mpegurl', pageTitle: 'Post', width: 1920 };
  const snapshot = MediaCore.downloadDescriptor(image);
  image.candidateUrls.push('changed');
  const retry = MediaCore.retryDescriptors({ kind: 'video', images: [snapshot], failedItems: [{ url: snapshot.url }] });
  assert.equal(retry[0].pageUrl, 'https://site.test/post');
  assert.equal(retry[0].frameUrl, 'https://site.test/frame');
  for (const url of [...snapshot.candidateUrls, ...snapshot.originalCandidates]) assert.ok(retry[0].candidateUrls.includes(url));
  assert.equal(retry[0].candidateUrls.includes('changed'), false);
  assert.equal(retry[0].sniffKind, 'manifest');
  assert.equal(retry[0].videoSniffed, true);
});

test('retry handles legacy records without inventing unavailable source metadata', () => {
  const retry = MediaCore.retryDescriptors({ kind: 'images', failedItems: [{ url: 'https://cdn.test/a.jpg', candidateUrls: ['https://cdn.test/a.jpg', 'https://cdn.test/b.jpg', 'https://cdn.test/c.jpg', 'https://cdn.test/d.jpg', 'https://cdn.test/e.jpg'] }] });
  assert.equal(retry[0].url, 'https://cdn.test/a.jpg');
  assert.equal(retry[0].candidateUrls.length, 5);
  assert.equal(retry[0].pageUrl, undefined);
});

test('download options are snapshotted without replacing the active UI preferences', () => {
  const options = MediaCore.downloadOptions({ saveAs: false, zipLayout: 'page', filenameTemplate: '{domain}_{name}', conflictAction: 'overwrite', dateFolder: true, language: 'en', unexpected: 'omit' });
  assert.deepEqual(options, { saveAs: false, zipLayout: 'page', filenameTemplate: '{domain}_{name}', conflictAction: 'overwrite', dateFolder: true, language: 'en' });
});

test('legacy failed ZIP preparation URLs are not mistaken for saved files', () => {
  const record = { kind: 'zip', status: 'failed', urls: ['https://cdn.test/a.jpg'], completedUrls: ['https://cdn.test/a.jpg'], failedItems: [], error: 'ZIP download failed' };
  assert.equal(MediaCore.retryDescriptors(record).length, 1);
});
