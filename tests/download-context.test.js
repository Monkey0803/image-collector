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

const { mediaWorker } = require('./helpers/media-worker');
const clip = {
  url: 'https://video.twimg.com/amplify_video/123/vid/avc1/1320x1544/s1nNdeRXtfqEYp0q.mp4?tag=29',
  candidateUrls: ['https://video.twimg.com/amplify_video/123/vid/avc1/720x842/ab.mp4'],
  videoMedia: true, width: 1320, height: 1544, alt: '视频', pageTitle: '主页 / X', mime: 'video/mp4'
};

test('smart names preserve descriptive filenames and replace generic or opaque ones', () => {
  const { normalizeName } = mediaWorker().context;
  assert.equal(normalizeName({ url: 'https://a.test/mountain-sunset.jpg' }), 'mountain-sunset.jpg');
  for (const name of ['', '下载 (1).mp4', 'download.mp4', 'HZP3cfzaoAA_9V0.mp4', '123456.mp4']) {
    assert.match(normalizeName({ ...clip, name }), /^X_\d{8}_1320x1544_[a-f0-9]{4}\.mp4$/);
  }
  assert.equal(normalizeName(clip, '', { namingMode: 'original' }), 's1nNdeRXtfqEYp0q.mp4');
  assert.equal(MediaCore.namingMode({ filenameTemplate: '{name}' }), 'smart');
  assert.equal(MediaCore.namingMode({ filenameTemplate: 'old_{name}' }), 'custom');
  assert.equal(MediaCore.namingMode({ namingMode: 'original', filenameTemplate: 'old_{name}' }), 'original');
});

test('quality, conversion and custom fields match the actual output', () => {
  const { outputName } = mediaWorker().context;
  const image = { ...clip, alt: '旅行随拍' };
  const settings = { videoMaxHeight: 900 };
  const preview = outputName(image, {}, settings);
  assert.match(preview, /^X_旅行随拍_720x842_[a-f0-9]{4}\.mp4$/);
  assert.equal(outputName(image, { url: clip.candidateUrls[0], contentType: 'video/mp4' }, settings), preview);
  assert.equal(outputName(image, {}, { filenameTemplate: '{site}_{title}_{resolution}_{id}', videoMaxHeight: 900 }), preview);
  assert.equal(outputName({ name: 'a.png', url: 'https://a.test/a.png' },
    { converted: true, contentType: 'image/jpeg', width: 50, height: 40 },
    { filenameTemplate: '{resolution}_{filename}' }), '50x40_a.jpg');
  assert.equal(outputName({ url: 'https://a.test/news.m3u8' }, { contentType: 'video/mp2t' }, {}), 'news.ts');
  assert.equal(outputName({ url: 'https://a.test/news.m3u8' }, { contentType: 'video/mp4' }, {}), 'news.mp4');
});

test('names remain safe, short and stable without revealing query parameters', () => {
  const { normalizeName } = mediaWorker().context;
  const value = normalizeName({ ...clip, alt: '旅行:/?*|"<>'.repeat(50) });
  assert.ok(Buffer.byteLength(value) < 255);
  assert.doesNotMatch(value, /[\\/:*?"<>|]/);
  assert.equal(normalizeName({ ...clip, name: 'CON.mp4' }), '_CON.mp4');
  assert.equal(normalizeName({ ...clip, url: clip.url + '&token=secret' }), normalizeName(clip));
  assert.match(normalizeName({ ...clip, name: '日'.repeat(500) }), /^日{73}\.mp4$/);
  assert.match(normalizeName(clip, '', { filenameTemplate: 'old_{width}', dateFolder: true }), /^\d{4}\.\d\d\.\d\d\/old_1320.mp4$/);
});

test('only our pending downloads suggest a name, before or after the browser returns an ID', async () => {
  let listener;
  const { context } = mediaWorker({ onDeterminingFilename: { addListener(fn) { listener = fn; } } });
  const options = { url: 'data:video/mp4;base64,AQ==', filename: 'clips/旅行.mp4', conflictAction: 'uniquify' };
  const suggestions = [];
  const suggest = item => listener(item, value => suggestions.push(value && { ...value }));
  const expected = { filename: options.filename, conflictAction: options.conflictAction };
  const id = await context.submitNamedDownload(options);
  suggest({ id: 999, url: options.url });
  suggest({ id, byExtensionId: 'another-extension' });
  suggest({ id, byExtensionId: 'qa' });
  suggest({ id, byExtensionId: 'qa' });
  context.chrome.downloads.download = async request => {
    suggest({ id: 2, url: request.url });
    suggest({ id: 2, url: request.url, byExtensionId: 'qa' });
    return 2;
  };
  await context.submitNamedDownload(options);
  suggest({ id: 2, byExtensionId: 'qa' });
  assert.deepEqual(suggestions, [undefined, undefined, expected, undefined, undefined, expected, undefined]);
});
