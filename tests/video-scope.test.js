const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const popup = fs.readFileSync(require.resolve('../popup.js'), 'utf8');

function panel(sendMessage) {
  const state = { tabId: 1, scanId: 1, images: [], sniffedVideos: [], pageRecords: [] };
  const context = { state, chrome: { runtime: { sendMessage } }, renderVideoSniffPanel() {}, mergeSniffedVideosIntoResults() {} };
  vm.createContext(context);
  vm.runInContext(popup.slice(popup.indexOf('async function loadSniffedVideos('), popup.indexOf('// 3.7.1：')), context);
  return { state, load: context.loadSniffedVideos };
}

test('late sniff response cannot overwrite the new tab scan', async () => {
  let finish;
  const p = panel(() => new Promise((resolve) => { finish = resolve; }));
  const pending = p.load();
  p.state.tabId = 2; p.state.scanId++;
  finish({ videos: [{ url: 'https://old.example/video.mp4', tabId: 1 }] });
  await pending;
  assert.equal(p.state.sniffedVideos.length, 0);
});

test('a scan loads sniffed media for each selected tab', async () => {
  const requested = [];
  const p = panel(async ({ tabId }) => {
    requested.push(tabId); return { videos: [{ url: `https://cdn.example/${tabId}.mp4`, tabId }] };
  });
  await p.load([{ id: 1 }, { id: 2 }]);
  assert.deepEqual(requested, [1, 2]);
  assert.equal(p.state.sniffedVideos.length, 2);
});

function sniffer() {
  const context = { URL, Date, setTimeout: () => 1, VideoCore: require('../video-core.js'), chrome: {
    runtime: { getURL: () => 'chrome-extension://test/' }, storage: { session: { set: async () => {} } }
  } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../video-sniffer.js'), 'utf8'), context);
  return context.VideoSniffer;
}

test('page navigation clears the old document sniff cache but hash changes keep it', () => {
  const s = sniffer();
  s.rememberVideoTabUrl(1, 'https://weibo.com/one');
  s.observeVideoRequest({ tabId: 1, url: 'https://cdn.example/one.mp4' });
  assert.equal(s.getSniffedVideos(1).length, 1);
  s.rememberVideoTabUrl(1, 'https://weibo.com/one#comments');
  assert.equal(s.getSniffedVideos(1).length, 1);
  s.rememberVideoTabUrl(1, 'https://weibo.com/two');
  assert.equal(s.getSniffedVideos(1).length, 0);
});

test('delayed session hydration cannot restore cache cleared by navigation', async () => {
  let resolveStorage;
  const context = { URL, Date, setTimeout: () => 1, VideoCore: require('../video-core.js'), chrome: {
    runtime: { getURL: () => 'chrome-extension://test/' }, storage: {
      local: { get: async () => ({videoSniffingEnabled:true}) },
      session: { get: () => new Promise(r => {resolveStorage=r;}), set: async () => {} }
    }
  } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../video-sniffer.js'), 'utf8'), context);
  const s = context.VideoSniffer;
  const pending = s.loadVideoSniffState();
  await new Promise(setImmediate);
  s.rememberVideoTabUrl(1, 'https://www.instagram.com/', true);
  resolveStorage({videoSniffCache:{1:[{url:'https://cdn.example/old.mp4',pageUrl:'https://weibo.com/',lastSeen:Date.now()}]}});
  await pending;
  assert.equal(s.getSniffedVideos(1).length, 0);
});

test('late old-document media response cannot repopulate the new page', () => {
  const s=sniffer();
  s.rememberVideoTabUrl(1, 'https://weibo.com/', true);
  const request={tabId:1,requestId:'old',url:'https://cdn.example/old.mp4'};
  s.observeVideoRequest(request);
  s.rememberVideoTabUrl(1, 'https://www.instagram.com/', true);
  s.observeVideoRequest(request, 'response');
  assert.equal(s.getSniffedVideos(1).length, 0);
});

test('Weibo TV navigation drops the outgoing player and late ranges but permits return and other tabs', () => {
  const scope = require('../media-core').createWeiboVideoScope();
  const first = 'https://weibo.com/tv/show/1034:123';
  const second = 'https://weibo.com/tv/show/1034:456';
  const old = { url: 'https://a.video.weibocdn.com/a.mp4?token=old' };
  const late = { url: 'https://b.video.weibocdn.com/a.mp4?token=new' };
  const next = { url: 'https://b.video.weibocdn.com/b.mp4' };
  const photo = { url: 'https://example.org/photo.jpg' };
  assert.deepEqual(scope.filter(1, first, [old]), [old]);
  assert.deepEqual(scope.filter(1, second, [old, photo]), [photo]);
  assert.deepEqual(scope.filter(1, second + '?mid=123', [late, next]), [next]);
  assert.deepEqual(scope.filter(2, second, [old]), [old]);
  assert.deepEqual(scope.filter(1, first, [old, next]), [old]);
  scope.remove(1);
  assert.deepEqual(scope.filter(1, first, [next]), [next]);
});
