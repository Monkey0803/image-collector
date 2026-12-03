const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('video previews share the total cache budget while static images retain their per-entry cap',async()=>{
 const source=fs.readFileSync(__dirname+'/../library.js','utf8');
 const start=source.indexOf('  const MAX_CACHE_ENTRY_BYTES =');
 const end=source.indexOf('  async function pruneCache(',start);
 const stored=[];
 const context={Date,CACHE_STORE:"cache", imageId:url=>url,noteCacheWriteFailure(){},openDatabase:async()=>({transaction:()=>({objectStore:()=>({put:record=>stored.push(record)})})}),transactionDone:async()=>{},pruneCache:async()=>{}};
 vm.createContext(context);vm.runInContext(source.slice(start,end)+'\nthis.put=putCachedImage;',context);
 assert.equal(await context.put('https://site/clip', {size:32*1024*1024,type:'video/mp4'}, {mime:'video/mp4'}),true);
 assert.equal(stored[0].size,32*1024*1024);
 assert.equal(await context.put('https://site/photo', {size:32*1024*1024,type:'image/jpeg'}, {mime:'image/jpeg'}),false);
 assert.equal(await context.put('https://site/huge', {size:121*1024*1024,type:'video/mp4'}, {mime:'video/mp4'}),false);
});
