import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {createHash, timingSafeEqual, randomUUID} from 'node:crypto';
import {readFile, writeFile, rename, mkdir, readdir, stat, unlink} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {cached,sync,root,dataFile,request,getHtml,versions,save} from './source.mjs';

const hour=3600000;
const content=new Map([['/','index.html'],['/app.js','app.js'],['/style.css','style.css'],['/icon.svg','icon.svg']]);
const formats={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml'};
const digest=x=>createHash('sha256').update(x).digest();
const inflight=new Map();
const mediaFile=(dir,path,image=false)=>join(dir,'media',digest(path).toString('hex')+(image?'.img':'.mp4'));
function audioTrack(buf){
  // An MP4 handler reference box stores its track type 12 bytes after 'hdlr'.
  let video=false;
  for(let offset=buf.indexOf('hdlr');offset>=0;offset=buf.indexOf('hdlr',offset+4)){
    const type=buf.toString('ascii',offset+12,offset+16);
    if(type==='soun')return true;
    if(type==='vide')video=true;
  }
  return video?false:null;
}
async function cacheInfo(dir,item){
  try{
    const bytes=await readFile(mediaFile(dir,item.path));
    return {...item,cached:true,hasAudio:audioTrack(bytes)};
  }catch(e){if(e.code!=='ENOENT')throw e;return {...item,cached:false,hasAudio:null};}
}
function one(key,fn){
  if(!inflight.has(key)) inflight.set(key,Promise.resolve().then(fn).finally(()=>inflight.delete(key)));
  return inflight.get(key);
}
async function resource(dir, path, getMedia, image=false){
  const filename=mediaFile(dir,path,image);
  return one(filename,async()=>{
    try {return await readFile(filename);} catch(e){if(e.code!=='ENOENT') throw e;}
    const upstream=await getMedia(path);
    const type=upstream.headers.get('content-type')||'';
    const limit=(image?6:80)*1024*1024;
    if(!upstream.ok || !(image?/^image\/(jpeg|webp|avif|png)/i:/^(video\/mp4|application\/octet-stream)/i).test(type) || Number(upstream.headers.get('content-length'))>limit){
      await upstream.body?.cancel(); throw Error('源文件不可用');
    }
    const parts=[];let size=0;
    for await(const buf of upstream.body){
      size+=buf.length;
      if(size>limit) throw Error('源文件过大');
      parts.push(buf);
    }
    const bytes=Buffer.concat(parts);
    if(!size || (!image && bytes.toString('ascii',4,8)!=='ftyp')) throw Error('无效的媒体文件');
    await mkdir(dirname(filename),{recursive:true});
    const temp=filename+'.'+randomUUID()+'.tmp';
    await writeFile(temp,bytes);await rename(temp,filename);
    return bytes;
  });
}
async function trimCache(dir){
  const folder=join(dir,'media');
  const files=[];
  for(const name of await readdir(folder).catch(()=>[])){
    if(!/^[a-f0-9]{64}\.(img|mp4)$/.test(name))continue;
    const file=join(folder,name);const info=await stat(file);
    files.push({file,size:info.size,time:info.mtimeMs});
  }
  let size=0;
  for(const item of files.sort((a,b)=>b.time-a.time)){
    size+=item.size;
    if(size>2*1024**3) await unlink(item.file);
  }
}
function play(req,res,bytes,name){
  res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');
  if(name)res.setHeader('Content-Disposition',`attachment; filename="${name}"`);
  res.setHeader('Cache-Control',name?'private, no-store':'private, max-age=1800');
  const size=bytes.length;
  if(req.headers.range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    const start=m?.[1]?Number(m[1]):Math.max(0,size-Number(m?.[2]));
    const end=m?.[1] && m[2]?Math.min(size-1,Number(m[2])):size-1;
    if(!m || start>end || !Number.isSafeInteger(start))return res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();
    res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);bytes=bytes.subarray(start,end+1);
  }
  res.setHeader('Content-Length',bytes.length);res.end(bytes);
}
export async function makeServer({file=dataFile,readPage=getHtml,getMedia=request,password='',interval=6*hour,warmTop=false}={}){
  const dir=dirname(file);
  let hot=null;
  async function cacheTop(){
    if(!warmTop||!feed)return;
    const rows=feed.rows.filter(row=>row.cats.includes('top'));
    const job=hot={total:rows.length,ready:0,failed:0};
    // One transfer at a time. Stop processing the old list when a new one arrives.
    for(const row of rows){
      if(job!==hot||!server.listening)return;
      try{
        const [main]=await details(row);
        await resource(dir,main.path,getMedia);
        job.ready++;
      }catch(e){job.failed++;console.warn('热门缓存失败',row.id,e.message);}
    }
    console.log(`热门主视频已缓存 ${job.ready}/${job.total}，失败 ${job.failed}`);
  }
  let feed=await cached(file), busy=null, failure='', lastStart=0;
  let next=feed?Date.parse(feed.updated)+interval:Date.now();
  const refresh=()=>{
    if(busy)return busy;
    lastStart=Date.now();
    busy=sync(file,readPage).then(f=>{
      feed=f;hot=null;failure='';next=Date.now()+interval;
      console.log(`同步 ${f.rows.length} 条，新增 ${f.added} 条`);
      trimCache(dir).catch(e=>console.warn(e.message)).then(cacheTop);
    }).catch(e=>{failure='同步失败，已保留本地目录。15 分钟后重试。';next=Date.now()+900000;console.warn('同步失败',e.message);}).finally(()=>{busy=null;});
    return busy;
  };
  function details(row){
    const location=join(dir,'detail',row.id+'.json');
    return one(location,async()=>{
      const old=await cached(location);
      if(old?.loop===row.loop && Date.now()-old.time<interval)return old.items;
      try {
        const items=versions(await readPage(row.path),row);
        if(!items.length)throw Error('未找到主视频');
        await save(location,{loop:row.loop,time:Date.now(),items});return items;
      }catch(e){
        if(old?.items?.length)return old.items;
        console.warn(row.id,e.message);
        return [{path:row.loop,audio:false,by:'',source:'',id:row.id,fallback:true}];
      }
    });
  }
  const server=createServer(async(req,res)=>{
    const fail=(status,message)=>res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'}).end(message);
    const json=value=>res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(value));
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if(password){
      const expected='Basic '+Buffer.from('team:'+password).toString('base64');
      if(!timingSafeEqual(digest(expected),digest(req.headers.authorization||''))){
        res.setHeader('WWW-Authenticate','Basic realm="Trend Desk", charset="UTF-8"');return fail(401,'请用团队账号登录');
      }
    }else if(!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(req.headers.host||''))return fail(403,'仅允许本机');
    try{
      const path=new URL(req.url,'http://localhost').pathname;
      if(req.method==='POST' && path==='/api/sync'){
        if(req.headers['x-trend-desk']!=='sync' || (req.headers.origin && new URL(req.headers.origin).host!==req.headers.host))return fail(403,'请求无效');
        if(Date.now()-lastStart>=60000)await refresh();else if(busy)await busy;
        return json({failure,updated:feed?.updated});
      }
      if(!['GET','HEAD'].includes(req.method))return fail(405,'请求方式不支持');
      if(content.has(path)){
        const name=content.get(path);const bytes=await readFile(join(root,'public',name));
        return res.writeHead(200,{'Content-Type':formats[name.split('.').pop()],'Cache-Control':'no-cache'}).end(bytes);
      }
      if(path==='/api/feed')return json({...(feed || {rows:[],cats:{}}),next,busy:!!busy,failure,interval,hot});
      if(path==='/plugin.zip')return res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Trend-Desk-Chrome.zip"'}).end(await readFile(join(root,'Trend-Desk-Chrome.zip')));
      const m=path.match(/^\/(api\/item|poster|watch|download)\/([\w-]+)(?:\/(\d+))?$/);
      const row=m && feed?.rows.find(item=>item.id===m[2]);
      if(!row)return fail(404,'未找到该视频');
      if(m[1]==='poster'){
        if(!row.poster)return fail(404,'暂无封面');
        const buf=await resource(dir,row.poster,getMedia,true);
        const ext=row.poster.split('?')[0].split('.').pop();
        return res.writeHead(200,{'Content-Type':'image/'+(ext==='jpg'?'jpeg':ext),'Cache-Control':'private,max-age=21600'}).end(buf);
      }
      const items=await details(row);
      if(m[1]==='api/item')return json(await Promise.all(items.map(item=>cacheInfo(dir,item))));
      const index=Number(m[3]||0),item=items[index];
      if(!item)return fail(404,'未找到该版本');
      const bytes=await resource(dir,item.path,getMedia);
      const tag=index?item.path.split('/').pop().split('?')[0]:item.audio?'sound.mp4':'preview.mp4';
      return play(req,res,bytes,m[1]==='download'?`${row.id}-${tag}`:'');
    }catch(e){console.warn(req.url,e.message);if(!res.headersSent)fail(502,'暂时无法获取资源，请稍后重试或查看来源页。');else res.destroy();}
  });
  let tick;
  server.once('listening',()=>{
    const update=()=>{if(Date.now()>=next && !busy)void refresh();};
    tick=setInterval(update,Math.min(30000,interval)).unref();update();
    if(!busy)void cacheTop();
  });
  server.once('close',()=>clearInterval(tick));
  return server;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const host=process.env.TREND_HOST||'127.0.0.1',port=Number(process.env.TREND_PORT||4317);
  const password=process.env.TREND_PASSWORD||'';
  if(host!=='127.0.0.1' && password.length<12)throw Error('内网模式需要至少 12 位的 TREND_PASSWORD');
  const interval=Number(process.env.TREND_HOURS||6)*hour;
  if(!Number.isFinite(interval)||interval<hour)throw Error('同步间隔须至少一小时');
  const server=await makeServer({password,interval,warmTop:process.env.TREND_CACHE_TOP!=='0'});
  server.listen(port,host,()=>{
    const url=`http://${host}:${port}/`;
    console.log(`Trend Desk  ${url}  每 ${interval/hour} 小时同步`);
    if(process.env.TREND_OPEN==='1' && process.platform==='darwin'){
      execFile('/usr/bin/open',[url],{env:{...process.env,TREND_PASSWORD:''}},e=>{if(e)console.warn('请在浏览器中打开',url);});
    }
  });
}
