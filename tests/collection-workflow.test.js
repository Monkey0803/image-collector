const test = require('node:test');
const assert = require('node:assert/strict');
const workflow = require('../collection-workflow');
test('only browser-confirmed complete items suppress another download', () => {
  const images = [{ url: 'https://cdn.test/a.jpg' }, { url: 'https://cdn.test/b.jpg' }];
  const record = { images, completedUrls: images.map((image) => image.url), browserDownloads: [{ state: 'complete', imageUrls: [images[0].url] }, { state: 'interrupted', imageUrls: [images[1].url] }] };
  const result = workflow.partitionDownloads(images, [record], {});
  assert.deepEqual(result.skipped, [images[0]]); assert.deepEqual(result.pending, [images[1]]);
  assert.equal(workflow.partitionDownloads(images, [{ images, status: 'completed', completedUrls: images.map((image) => image.url) }], {}).pending.length, 2);
});
test('download identity accounts for output settings and preserves unrelated URL queries', () => {
  const image = { url: 'https://cdn.test/a?variant=1' };
  const record = { images: [image], options: { imageFormat: 'webp', imageMaxEdge: 1000 }, browserDownloads: [{ state: 'complete', imageUrls: [image.url] }] };
  assert.equal(workflow.partitionDownloads([image], [record], {}).skipped.length, 0);
  assert.equal(workflow.partitionDownloads([image], [record], { imageFormat: 'webp', imageMaxEdge: 1000 }).skipped.length, 1);
  assert.equal(workflow.partitionDownloads([{ url: 'https://cdn.test/a?variant=2' }], [record], record.options).skipped.length, 0);
});
test('signed CDN identity refreshes only the same asset and representation', () => {
  const a = { url: 'https://scontent-a.cdninstagram.com/path/photo.jpg?stp=dst-jpg_s640x640&oh=old&oe=old' };
  const b = { url: 'https://scontent-a.cdninstagram.com/path/photo.jpg?stp=dst-jpg_s640x640&oh=new&oe=new' };
  assert.equal(workflow.matchFresh(a, [b]), b);
  assert.equal(workflow.matchFresh(a, [{ ...b, url: b.url.replace('640x640', '1280x1280') }]), null);
  assert.equal(workflow.matchFresh(a, [b, { ...b }]), null, 'ambiguous matches must remain unresolved');
});
test('link import validates and deduplicates without modifying signed query bytes', () => {
  const result = workflow.parseLinks('https://example.com/post\nhttps://example.com/post\nchrome://settings\nhttps://u:p@example.com/a\nhttps://example.com/a.mp4?sig=1%2f2');
  assert.equal(result.items.length, 2); assert.equal(result.invalid.length, 2); assert.equal(result.duplicates, 1);
  assert.equal(result.items[1].url, 'https://example.com/a.mp4?sig=1%2f2'); assert.equal(result.items[1].kind, 'media');
});
test('content hashes and YouTube identities survive transport URL changes', () => {
  assert.equal(workflow.matchFresh({ url: 'a', contentHash: 'same' }, [{ url: 'b', contentHash: 'same' }]).url, 'b');
  assert.equal(workflow.matchFresh({ youtubeId: 'abc', youtubeItag: 22 }, [{ url: 'b', youtubeId: 'abc', youtubeItag: 22 }]).url, 'b');
  assert.equal(workflow.matchFresh({ youtubeId: 'abc', youtubeItag: 22 }, [{ url: 'b', youtubeId: 'abc', youtubeItag: 18 }]), null);
});
test('legacy records with null options do not break resource rendering', () => {
  const image = { url: 'https://example.com/a.jpg' };
  assert.equal(workflow.partitionDownloads([image], [{ options: null, images: [image], browserDownloads: [{ state: 'complete', imageUrls: [image.url] }] }], {}).skipped.length, 1);
});
test('known changed content at the same URL is downloaded again and never relinked', () => {
  const old = { url: 'https://example.com/current.png', contentHash: 'old' };
  const fresh = { ...old, contentHash: 'new' };
  const records = [{ images: [old], browserDownloads: [{ state: 'complete', imageUrls: [old.url] }] }];
  assert.equal(workflow.partitionDownloads([fresh], records, {}).pending.length, 1);
  assert.equal(workflow.matchFresh(old, [fresh]), null);
});
test('pasted HLS and DASH links retain the segmented manifest route', () => {
  for (const extension of ['m3u8', 'mpd']) {
    const image = workflow.mediaLink(`https://example.com/master.${extension}?sig=x`);
    assert.equal(image.format, extension); assert.equal(image.videoSniffed, true); assert.equal(image.sniffKind, 'manifest');
  }
});
test('page hash routes stay distinct while media fragments do not duplicate a file', () => {
  const result = workflow.parseLinks('https://example.com/#/post/1\nhttps://example.com/#/post/2\nhttps://example.com/a.mp4#t=1\nhttps://example.com/a.mp4#t=2');
  assert.equal(result.items.length, 3); assert.equal(result.duplicates, 1);
  assert.equal(result.items[0].url, 'https://example.com/#/post/1');
  assert.equal(result.items[1].url, 'https://example.com/#/post/2');
});

test('saved batches exclude rejected secrets and combine only successful distinct outputs', () => {
  const batch = workflow.createBatch('https://user:secret@example.com/ https://example.com/a.jpg', 'example');
  assert.equal(batch.invalid.length, 1);
  assert.ok(!JSON.stringify(batch).includes('secret'));
  const first = { url: 'https://example.com/a.jpg', contentHash: 'a' };
  const same = { url: 'https://example.com/b.jpg', contentHash: 'a' };
  const other = { url: 'https://example.com/c.jpg', contentHash: 'b' };
  assert.deepEqual(workflow.batchAssets([{state: 'success',images: [first, same]}, {state: 'failed',images: [other]}]), [first]);
});
