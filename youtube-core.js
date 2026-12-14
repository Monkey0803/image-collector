/* YouTube public VOD metadata. Complete MP4 formats or validated AVC/AAC
 * pairs use the shared reader/muxer. SABR, cipher-only and live are excluded. */
(function (root) {
  'use strict';
  function videoId(raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || !/(^|\.)youtube\.com$/.test(url.hostname)) return '';
      const id = url.pathname === '/watch' ? url.searchParams.get('v') : /^\/shorts\/([^/]+)\/?$/.exec(url.pathname)?.[1];
      return /^[\w-]{11}$/.test(id || '') ? id : '';
    } catch { return ''; }
  }
  function videos(response, pageUrl) {
    const id = videoId(pageUrl);
    const details = response?.videoDetails;
    if (!id || details?.videoId !== id || details.isPrivate || details.isLiveContent || details.isLive || response.playabilityStatus?.status !== 'OK') return [];
    const validUrl = (raw) => {
      try {
        const url = new URL(raw);
        return url.protocol === 'https:' && !url.username && !url.password && /(^|\.)googlevideo\.com$/.test(url.hostname) && url.pathname === '/videoplayback' && !url.searchParams.has('range') && !url.searchParams.has('sq');
      } catch { return false; }
    };
    const entry = (item) => ({url:item.url,displayUrl:item.url,format:'mp4',mime:'video/mp4',videoMedia:true,
      codecs: 'H.264, AAC', audioMode: 'muxed',
      youtubeId:id,youtubeItag:Number(item.itag),width:Number(item.width)||0,height:Number(item.height)||0,size:Number(item.contentLength)||0,
      name:`${String(details.title || id).slice(0,120)}.mp4`,alt:String(details.title||id),
      frameUrl:pageUrl,pageUrl,source:'VIDEO',sniffKind:'direct',sniffPlatform:'youtube'});
    const complete = (Array.isArray(response.streamingData?.formats) ? response.streamingData.formats : [])
      .filter(item => validUrl(item.url) && /^video\/mp4\s*;.*avc1.*mp4a/i.test(item.mimeType || '')).map(entry);
    const tracks = (Array.isArray(response.streamingData?.adaptiveFormats) ? response.streamingData.adaptiveFormats : [])
      .filter(item => validUrl(item.url) && Number(item.contentLength)>0);
    const audio = tracks.filter(item => /^audio\/mp4\s*;.*mp4a/i.test(item.mimeType || '') && item.audioTrack?.audioIsDefault !== false)
      .sort((a,b) => (b.bitrate||0)-(a.bitrate||0))[0];
    const video = tracks.filter(item => /^video\/mp4\s*;.*avc1/i.test(item.mimeType || '') && !/mp4a/i.test(item.mimeType) && item.height<=1080)
      .sort((a,b)=> b.width*b.height-a.width*a.height || (b.bitrate||0)-(a.bitrate||0));
    if(audio) for (const variant of video) complete.push({...entry(variant),audioMode:'separate',size:Number(variant.contentLength)+Number(audio.contentLength),youtubeTracks:[variant,audio].map(({url,itag,contentLength})=>({url,itag,size:Number(contentLength)}))});
    return complete.sort((a,b)=>b.width*b.height-a.width*a.height);
  }
  function playerRequest(pageUrl) {
    const id = videoId(pageUrl);
    if (!id) throw new Error('Invalid YouTube video page');
    // Public, anonymous client. Never forward Chrome account cookies or tokens.
    const client = {clientName:'IOS_PRODUCER',clientVersion:'0.147.945',deviceMake:'Apple',deviceModel:'iPhone16,2',osName:'iPhone',osVersion:'18.3.2.22D82',hl:'en',gl:'US'};
    return {url:'https://www.youtube.com/youtubei/v1/player?prettyPrint=false', options:{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','X-YouTube-Client-Name':'92','X-YouTube-Client-Version':client.clientVersion},body:JSON.stringify({context:{client},videoId:id})}};
  }
  const api=Object.freeze({videoId,videos,playerRequest});
  if(typeof module==='object'&&module.exports) module.exports=api;
  root.YouTubeCore=api;
})(globalThis);
