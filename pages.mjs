import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {catalog,getHtml,root,versions} from './source.mjs';

const interval=6*3600000;
const site='https://nowww-123.github.io/trend-desk/';
async function previous(){
  try{
    const response=await fetch(site+'feed.json',{signal:AbortSignal.timeout(12000),redirect:'error'});
    if(response.status===404)return null;
    if(!response.ok)throw Error(`Previous feed HTTP ${response.status}`);
    const feed=await response.json();
    return Array.isArray(feed.rows)?feed:null;
  }catch(e){console.warn('Previous snapshot unavailable:',e.message);return null;}
}

export async function publish(folder,read=getHtml,last=null){
  const feed=catalog(await read('/trends/'));
  const old=new Map((last?.rows||[]).map(row=>[row.id,row]));
  if(feed.rows.length<old.size*.75)throw Error('Unexpected drop in catalog size');
  const now=new Date().toISOString();
  feed.updated=now;feed.interval=interval;
  for(const row of feed.rows){
    const prior=old.get(row.id);
    row.first=prior?.first||now;
    if(prior?.loop===row.loop&&prior.files?.length){
      row.files=prior.files;row.checked=prior.checked;
    }
  }
  // Avoid a full crawl. Refresh top entries, then rotate through a small batch.
  const hot=feed.rows.filter(row=>row.cats.includes('top'));
  const others=feed.rows.filter(row=>!row.cats.includes('top'))
    .sort((a,b)=>(a.checked||'').localeCompare(b.checked||''));
  let errors=0;
  for(const row of [...hot,...others.slice(0,16)]){
    try{
      const files=versions(await read(row.path),row);
      if(files.length){row.files=files;row.checked=now;}
    }catch(e){
      console.warn(row.id,e.message);
      if(e.status===429||e.status===403||++errors>=3)break;
    }
    if(read===getHtml)await pause(350);
  }
  // Publish only the static client and public metadata. Never copy the local cache.
  await mkdir(folder,{recursive:true});
  const html=await readFile(join(root,'public/index.html'),'utf8');
  await writeFile(join(folder,'index.html'),html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-mode="pages">'));
  for(const file of ['app.js','style.css','icon.svg'])await copyFile(join(root,'public',file),join(folder,file));
  await copyFile(join(root,'Trend-Desk-Chrome.zip'),join(folder,'plugin.zip'));
  await writeFile(join(folder,'feed.json'),JSON.stringify(feed));
  console.log(`Pages: ${feed.rows.length} previews, ${hot.length} trending, ${feed.rows.filter(r=>r.files).length} detailed`);
  return feed;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const last=await previous();
  await publish(join(root,'_site'),getHtml,last);
}
