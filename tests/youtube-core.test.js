const test = require('node:test');
const assert = require('node:assert/strict');
const Y = require('../youtube-core.js');
const Media = require('../media-core.js');
const Video = require('../video-core.js');
const id = 'jNQXAC9IVRw';
const direct = 'https://rr1---sn-test.googlevideo.com/videoplayback?itag=18&sig=a%2Bb&n=keep';
const response = {playabilityStatus:{status:'OK'},videoDetails:{videoId:id,title:'Zoo {with} "sound"',lengthSeconds:'19'},streamingData:{formats:[
 {itag:18,url:direct,mimeType:'video/mp4; codecs="avc1.42001E, mp4a.40.2"',width:320,height:240,audioQuality:'AUDIO_QUALITY_LOW'},
 {itag:22,url:direct+'&hd=1',mimeType:'video/mp4; codecs="avc1.64001F, mp4a.40.2"',width:1280,height:720,audioQuality:'AUDIO_QUALITY_MEDIUM'}
],adaptiveFormats:[{itag:137,url:direct+'&track=1',mimeType:'video/mp4; codecs="avc1.640028"'}]}};
test('extracts complete YouTube formats in descending resolution and preserves signed URLs',()=>{
 const videos=Y.videos(response,'https://www.youtube.com/watch?v='+id);
 assert.equal(videos.length,2);assert.equal(videos[0].height,720);assert.equal(videos[1].url,direct);
 assert.equal(videos[0].youtubeId,id);assert.equal(videos[0].format,'mp4');
});
test('Shorts scope accepts only the current public VOD response',()=>{
 assert.equal(Y.videos(response,'https://www.youtube.com/shorts/'+id).length,2);
 for(const page of ['https://youtube.com/watch?v=abcdefghijk','https://youtube.com.evil.test/watch?v='+id,'https://youtube.com/']) assert.deepEqual(Y.videos(response,page),[]);
 assert.deepEqual(Y.videos({...response,videoDetails:{...response.videoDetails,isLiveContent:true}},'https://youtube.com/watch?v='+id),[]);
 assert.deepEqual(Y.videos({...response,playabilityStatus:{status:'LOGIN_REQUIRED'}},'https://youtube.com/watch?v='+id),[]);
});
test('rejects separate, cipher-only, range and untrusted media URLs',()=>{
 for(const f of [
 {url:direct,mimeType:'video/mp4; codecs="avc1.42"'},
 {signatureCipher:'url='+direct,mimeType:'video/mp4; codecs="avc1, mp4a"'},
 {url:direct+'&range=0-100',mimeType:'video/mp4; codecs="avc1, mp4a"'},
 {url:'https://googlevideo.com.evil.test/videoplayback',mimeType:'video/mp4; codecs="avc1, mp4a"'}
 ]) assert.deepEqual(Y.videos({...response,streamingData:{formats:[f]}},'https://youtube.com/watch?v='+id),[]);
});
test('download retry preserves YouTube identity and complete MP4 metadata',()=>{
 const item=Y.videos(response,'https://youtube.com/watch?v='+id)[0];
 const stored=Media.downloadDescriptor(item);
 const [retry]=Media.retryDescriptors({status:'failed',images:[stored],failedItems:[{url:item.url}]});
 assert.equal(retry.youtubeId,id);assert.equal(retry.youtubeItag,22);assert.equal(retry.mime,'video/mp4');
});
test('network sniffing never offers googlevideo playback fragments as complete media',()=>{
 assert.equal(Video.classifyVideoRequest(direct+'&range=0-100',{contentType:'video/mp4',pageUrl:'https://youtube.com/watch?v='+id}),null);
});
test('public player request is scoped to a video id and does not carry account credentials',()=>{
 const request=Y.playerRequest('https://www.youtube.com/shorts/'+id);
 assert.equal(request.url,'https://www.youtube.com/youtubei/v1/player?prettyPrint=false');
 assert.equal(request.options.credentials,'omit');
 const body=JSON.parse(request.options.body);assert.equal(body.videoId,id);assert.equal(body.context.client.clientName,'IOS_PRODUCER');
 assert.throws(()=>Y.playerRequest('https://youtube.com/watch?v=bad'));
});
test('pairs resolved AVC video with default AAC audio instead of offering silent tracks',()=>{
 const payload={...response,streamingData:{adaptiveFormats:[
 {itag:137,url:direct+'&v=1',mimeType:'video/mp4; codecs="avc1.640028"',width:1920,height:1080,contentLength:'1000'},
 {itag:140,url:direct+'&a=1',mimeType:'audio/mp4; codecs="mp4a.40.2"',bitrate:128000,contentLength:'500',audioTrack:{audioIsDefault:true}},
 {itag:141,url:direct+'&dub=1',mimeType:'audio/mp4; codecs="mp4a.40.2"',bitrate:256000,contentLength:'700',audioTrack:{audioIsDefault:false}}
 ]}};
 const [video]=Y.videos(payload,'https://youtube.com/watch?v='+id);
 assert.equal(video.youtubeItag,137);assert.equal(video.youtubeTracks.length,2);assert.equal(video.youtubeTracks[1].itag,140);
 assert.deepEqual(Y.videos({...payload,streamingData:{adaptiveFormats:payload.streamingData.adaptiveFormats.slice(0,1)}},'https://youtube.com/watch?v='+id),[]);
});
test('existing MP4 muxer can split complete fragmented tracks without changing their samples',()=>{
 const fs=require('node:fs');const M=require('../mp4-mux.js');
 const init=fs.readFileSync(__dirname+'/fixtures/video/dash/init-stream0.m4s');
 const segment=fs.readFileSync(__dirname+'/fixtures/video/dash/chunk-stream0-00001.m4s');
 const parts=M.splitFile(Buffer.concat([init,segment]));
 assert.deepEqual(Buffer.from(parts.init),init);assert.deepEqual(Buffer.from(parts.segments[0]),segment);
 assert.throws(()=>M.splitFile(Buffer.from('not an MP4')));
});
test('uncached YouTube preview clears the previous decoded frame while waiting for media',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');const source=fs.readFileSync(__dirname+'/../popup.js','utf8');
 let loads=0;
 const video={hidden:false,pause(){},load(){loads++},removeAttribute(){},play:async()=>{}};
 const image={hidden:false};
 const context={previewLoadToken:0,MediaCore:require("../media-core.js"),stopStreamPreview(){},previewCandidates:()=>[],isAnimatedVideoRecord:()=>true,releasePreviewObjectUrl(){},
   els:{previewImage:image,previewVideo:video,previewError:{},previewErrorDetail:{},previewErrorText:{},retryPreview:{},openPreviewPage:{}},
   loadPreviewFromCache:async()=>false,requestImageCache:()=>new Promise(()=>{}),t:key=>key,setTimeout,clearTimeout};
 vm.createContext(context);
 const start=source.indexOf('async function loadPreviewWithFallback('),end=source.indexOf('\nfunction openPreview(',start);
 vm.runInContext(source.slice(start,end)+'\nthis.load=loadPreviewWithFallback;',context);
 void context.load({youtubeId:'k5Z7sFwFF7Q'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(video.hidden,true);assert.equal(loads,1);assert.equal(context.els.previewError.hidden,false);
});
