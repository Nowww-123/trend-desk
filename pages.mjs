import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {audioTrack,catalog,getHtml,request,root,versions} from './source.mjs';

const interval=6*3600000;
const site='https://nowww-123.github.io/trend-desk/';
async function previous(){
  try{
    const response=await fetch(`${site}feed.json?sync=${Date.now()}`,{signal:AbortSignal.timeout(12000),redirect:'error'});
    if(response.status===404)return null;
    if(!response.ok)throw Error(`Previous feed HTTP ${response.status}`);
    const feed=await response.json();
    return Array.isArray(feed.rows)?feed:null;
  }catch(e){console.warn('Previous snapshot unavailable:',e.message);return null;}
}

// Read only the movie header. A partial 'moov' could hide a later audio track.
export async function probeAudio(path,fetchMedia=request){
  const limit=65536;
  const response=await fetchMedia(path,{headers:{Range:`bytes=0-${limit-1}`}});
  const chunks=[];
  let length=0;
  for await(const chunk of response.body){
    chunks.push(chunk.subarray(0,limit-length));length+=chunk.length;
    if(length>=limit)break;
  }
  const buf=Buffer.concat(chunks);
  for(let start=0;start+8<=buf.length;){
    const size=buf.readUInt32BE(start);
    if(size<8||start+size>buf.length)return null;
    if(buf.toString('ascii',start+4,start+8)==='moov')return audioTrack(buf.subarray(start,start+size));
    start+=size;
  }
  return null;
}

// Limit simultaneous transfers and space out request starts across all workers.
async function batch(rows,task,delay){
  let next=0,started=0,stop=false,failures=0;
  const retry=[];
  async function worker(){
    while(!stop && next<rows.length){
      const row=rows[next++];
      started=Math.max(Date.now(),started+delay);
      if(delay)await pause(started-Date.now());
      if(stop)return;
      try{await task(row);failures=0;}
      catch(e){
        console.warn(row.id,e.message);
        if(e.status===429 || e.status===403 || ++failures>=5)stop=true;
        else if(!e.status||e.status>=500)retry.push(row);
      }
    }
  }
  await Promise.all(Array.from({length:3},worker));
  if(!stop && retry.length){
    if(delay)await pause(1500);
    for(const row of retry){
      try{await task(row);}
      catch(e){console.warn(row.id,e.message);if(e.status===429||e.status===403){stop=true;break;}}
      if(delay)await pause(delay);
    }
  }
  return !stop;
}

export async function publish(folder,read=getHtml,last=null,probe=read===getHtml?probeAudio:null){
  const feed=catalog(await read('/trends/'));
  const old=new Map((last?.rows||[]).map(row=>[row.id,row]));
  if(feed.rows.length<old.size*.75)throw Error('Unexpected drop in catalog size');
  const now=new Date().toISOString();
  feed.updated=now;feed.interval=interval;
  const missing=[],hot=[],rotate=[];
  for(const row of feed.rows){
    const prior=old.get(row.id);
    row.first=prior?.first||now;
    if(prior?.files?.length && (!prior.files[0].fallback || prior.loop===row.loop)){
      row.files=prior.files.map(file=>({...file}));
      if(prior.loop===row.loop && prior.path===row.path)row.checked=prior.checked;
    }
    if(!row.checked)missing.push(row);
    else if(row.cats.includes('top'))hot.push(row);
    else if(Date.now()-Date.parse(row.checked)>=24*3600000)rotate.push(row);
  }
  rotate.sort((a,b)=>a.checked.localeCompare(b.checked));
  const details=[...missing,...hot,...rotate.slice(0,24)];
  // Keep well below the burst that previously caused a 429 at 120 requests.
  const delay=read===getHtml?650:0;
  console.log(`Checking ${details.length} detail pages (${missing.length} new or changed)`);
  const ready=await batch(details,async row=>{
    const files=versions(await read(row.path),row);
    if(!files.length)throw Error('未找到视频详情');
    const tracks=new Map(row.files?.map(f=>[f.path,f.hasAudio]));
    for(const file of files){
      if(tracks.has(file.path))file.hasAudio=tracks.get(file.path);
    }
    row.files=files;row.checked=now;
  },delay);
  // Retain progress across rate limits. Unresolved rows remain first in the next sync.
  if(!ready)console.warn('暂停请求，已保留本次进度，下一次同步继续检查缺失的详情');
  if(ready&&probe){
    // A retired detail URL may redirect to an unrelated clip. Check this card's
    // own preview without marking its detail resolved or following the redirect.
    for(const row of feed.rows){
      if(!row.files)row.files=[{id:row.id,path:row.loop,fallback:true}];
    }
    const mains=feed.rows.map(r=>r.files?.[0]).filter(f=>f && f.hasAudio==null);
    const others=feed.rows.flatMap(r=>r.files?.slice(1)??[]).filter(f=>f.hasAudio==null);
    // Check new files before retrying inconclusive headers. Keep room for the next sync.
    others.sort((a,b)=>Number(a.hasAudio===null)-Number(b.hasAudio===null));
    const remaining=Math.max(0,1600-details.length-mains.length);
    const queue=[...mains,...others.slice(0,remaining)];
    console.log(`Checking ${queue.length} MP4 headers (${mains.length} main videos)`);
    await batch(queue,async file=>{
      file.hasAudio=await probe(file.path);
    },delay);
  }
  // Publish only the static client and public metadata. Never copy the local cache.
  await mkdir(folder,{recursive:true});
  const html=await readFile(join(root,'public/index.html'),'utf8');
  await writeFile(join(folder,'index.html'),html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-mode="pages">'));
  for(const file of ['app.js','style.css','icon.svg'])await copyFile(join(root,'public',file),join(folder,file));
  await copyFile(join(root,'Trend-Desk-Chrome.zip'),join(folder,'plugin.zip'));
  await writeFile(join(folder,'feed.json'),JSON.stringify(feed));
  console.log(`Pages: ${feed.rows.length} videos, ${feed.rows.filter(r=>r.checked).length} detailed, ${feed.rows.filter(r=>r.files?.[0].hasAudio).length} with audio`);
  return feed;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const last=await previous();
  await publish(join(root,'_site'),getHtml,last);
}
