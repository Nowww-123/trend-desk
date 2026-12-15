import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
const mod=existsSync(new URL('./source.mjs',import.meta.url))?await import('./source.mjs'):{};
const card=`<a class="tc" data-cats="dance friends top real solo" href="/trends/hill-ai-trend/"><div class="poster"><img src="/cards/hill.webp?v=1"><video data-loop="/trends/hill/loop.mp4?v=2"></video></div><b>Hill &amp; Lake</b><span class="sc">Three friends</span><small>≈44.8M views · 1–3 people · 15s</small></a>`;
const page=`<button data-cat="dance">Dance <small>3</small></button>${card}${card}<a class="tc" data-cats="photo" href="/trends/pic-ai-trend/"><b>Picture</b></a>`;
const detail=`<script>window.T0 = {"slug":"hill","audio":true,"sound":"/trends/hill/sound.mp4?v=3","source":{"by":"@creator","url":"https://www.tiktok.com/@creator/video/1"}};</script><script type="application/ld+json">{"@type":"VideoObject","creator":{"name":"@abc"},"contentUrl":"https://jumponthetrend.app/trends/hill/popular/12.mp4","url":"https://www.tiktok.com/@abc/video/12"}</script>`;
test('公开站独立构建，使用相对路径，只发布白名单文件和公开目录',async()=>{
  const {publish}=await import('./pages.mjs');
  const dir=await mkdtemp(join(tmpdir(),'desk-pages-'));
  const site=join(dir,'web');
  const feed=await publish(site,async path=>path==='/trends/'?page:detail);
  const {readdir}=await import('node:fs/promises');
  assert.deepEqual((await readdir(site)).sort(),['app.js','feed.json','icon.svg','index.html','plugin.zip','style.css']);
  const html=await readFile(join(site,'index.html'),'utf8');
  assert.match(html,/data-mode="pages"/);assert.doesNotMatch(html,/(src|href)="\//);
  assert.equal(feed.rows.length,1);assert.equal(feed.rows[0].files.length,2);
  assert.equal(feed.rows[0].files[0].path,'/trends/hill/sound.mp4?v=3');
  const second=await publish(join(dir,'second'),async path=>path==='/trends/'?page:Promise.reject(Error('offline')),feed);
  assert.equal(second.rows[0].first,feed.rows[0].first);
  assert.deepEqual(second.rows[0].files,feed.rows[0].files);
  await assert.rejects(publish(join(dir,'empty'),async()=>'<html></html>'));
});
test('普通视频超过一批时，末尾主片仍使用原站有声版，重复构建复用已查详情',async()=>{
  const {publish}=await import('./pages.mjs');
  const dir=await mkdtemp(join(tmpdir(),'desk-library-'));
  const cards=Array.from({length:30},(_,i)=>card.replace(' top ',' ').replaceAll('hill',`clip${i}`)).join('');
  const read=async path=>path==='/trends/'?cards:detail.replaceAll('hill',path.split('/')[2].replace('-ai-trend',''));
  const feed=await publish(dir,read);
  const disk=JSON.parse(await readFile(join(dir,'feed.json'),'utf8'));
  assert.equal(disk.rows.at(-1).files?.[0].path,'/trends/clip29/sound.mp4?v=3');
  assert.equal(disk.rows.filter(r=>r.files?.[0].audio).length,30);
  let requests=0;
  delete feed.rows[20].files;
  const next=await publish(dir,async path=>{if(path!=='/trends/')requests++;return read(path);},feed);
  assert.equal(next.rows[20].files[0].path,'/trends/clip20/sound.mp4?v=3');
  assert.equal(requests,1);
});
test('详情页损坏或临时不可用时保留原有有声版，恢复后再更新',async()=>{
  const {publish}=await import('./pages.mjs');
  const dir=await mkdtemp(join(tmpdir(),'desk-stale-'));
  const feed=await publish(dir,async path=>path==='/trends/'?page:detail);
  const changed=page.replace('loop.mp4?v=2','loop.mp4?v=5');
  const stale=await publish(dir,async path=>path==='/trends/'?changed:'<html>error</html>',feed);
  assert.equal(stale.rows[0].files?.[0].path,'/trends/hill/sound.mp4?v=3');
  const next=await publish(dir,async path=>path==='/trends/'?changed:detail.replace('v=3','v=6'),stale);
  assert.equal(next.rows[0].files[0].path,'/trends/hill/sound.mp4?v=6');
});
test('来源只有预览时不把 audio 标志当成真实音轨，错误页不能冒充已查详情',()=>{
  const row=mod.catalog(page).rows[0];
  const [file]=mod.versions(`<script>window.T0 = {"slug":"hill","loop":"${row.loop}","audio":true,"sound":null};</script>`,row);
  assert.equal(file.audio,false);
  assert.deepEqual(mod.versions('<html>error</html>',row),[]);
});
test('只用完整的 MP4 影片元数据判定无音轨，截断的数据保持未知',async()=>{
  const {probeAudio}=await import('./pages.mjs');
  function box(name,data){
    const bytes=Buffer.alloc(data.length+8);
    bytes.writeUInt32BE(bytes.length);bytes.write(name,4);data.copy(bytes,8);return bytes;
  }
  const track=type=>box('trak',box('mdia',box('hdlr',Buffer.from(`00000000${type}`))));
  const audio=box('moov',Buffer.concat([track('vide'),track('soun')]));
  const silent=box('moov',track('vide'));
  const probe=bytes=>probeAudio('/trends/hill/loop.mp4',async()=>new Response(bytes,{status:206}));
  assert.equal(await probe(audio),true);
  assert.equal(await probe(silent),false);
  assert.equal(await probe(audio.subarray(0,silent.length)),null);
  assert.equal(await probe(Buffer.from('not an mp4')),null);
});
test('主片音轨检测结果随文件复用，换版后重新检测',async()=>{
  const {publish}=await import('./pages.mjs');
  const dir=await mkdtemp(join(tmpdir(),'desk-audio-'));
  const read=async path=>path==='/trends/'?page:detail;
  const feed=await publish(dir,read,null,async path=>path==='/trends/hill/sound.mp4?v=3');
  assert.equal(feed.rows[0].files[0].hasAudio,true);
  const cached=await publish(dir,read,feed,async()=>false);
  assert.equal(cached.rows[0].files[0].hasAudio,true);
  const next=await publish(dir,async path=>path==='/trends/'?page:detail.replace('v=3','v=7'),cached,async()=>false);
  assert.equal(next.rows[0].files[0].hasAudio,false);
});
test('主片与同款音轨分别检测，同款重排时按文件保留结果',async()=>{
  const {publish}=await import('./pages.mjs');
  const dir=await mkdtemp(join(tmpdir(),'desk-variants-'));
  const first=await publish(dir,async path=>path==='/trends/'?page:detail,null,async path=>path.includes('sound.mp4'));
  assert.deepEqual(first.rows[0].files.map(f=>f.hasAudio),[true,false]);
  const added='<script>{"@type":"VideoObject","contentUrl":"/trends/hill/popular/88.mp4"}</script>';
  const probes=[];
  const next=await publish(dir,async path=>path==='/trends/'?page:added+detail,first,async path=>{probes.push(path);return true;});
  assert.deepEqual(probes,['/trends/hill/popular/88.mp4']);
  assert.deepEqual(next.rows[0].files.map(f=>f.hasAudio),[true,true,false]);
});
test('详情重定向时检查目录预览的真实音轨，恢复后重新查有声版',async()=>{
  const {publish}=await import('./pages.mjs');
  const dir=await mkdtemp(join(tmpdir(),'desk-redirect-'));
  const cards=card.replace(' top ',' ');
  const initial=await publish(dir,async path=>{
    if(path==='/trends/')return cards;
    throw Error('redirect');
  },null,async path=>path.includes('sound.mp4'));
  assert.equal(initial.rows[0].files?.[0].hasAudio,false);
  assert.equal(initial.rows[0].files[0].fallback,true);
  assert.equal(initial.rows[0].checked,undefined);
  const next=await publish(dir,async path=>path==='/trends/'?cards:detail,initial,async path=>path.includes('sound.mp4'));
  assert.equal(next.rows[0].files[0].hasAudio,true);
  assert.equal(next.rows[0].files[0].path,'/trends/hill/sound.mp4?v=3');
});
test('限流时保留已解决的主片并停止请求，下次只处理缺失的视频',async()=>{
  const {publish}=await import('./pages.mjs');
  const dir=await mkdtemp(join(tmpdir(),'desk-limit-'));
  const cards=Array.from({length:12},(_,i)=>card.replace(' top ',' ').replaceAll('hill',`clip${i}`)).join('');
  const read=async path=>path==='/trends/'?cards:detail.replaceAll('hill',path.split('/')[2].replace('-ai-trend',''));
  let calls=0;
  const partial=await publish(dir,async path=>{
    if(path!=='/trends/'&&++calls>=3)throw Object.assign(Error('limited'),{status:429});
    return read(path);
  });
  assert.ok(calls<12);
  assert.equal(partial.rows.filter(r=>r.files).length,2);
  const resumed=[];
  const next=await publish(dir,async path=>{resumed.push(path);return read(path);},partial);
  assert.ok(!resumed.includes('/trends/clip0-ai-trend/'));
  assert.equal(next.rows.filter(r=>r.files?.[0].audio).length,12);
});
test('目录去重并保留分类、数值和时长，排除纯图片',()=>{
  assert.ok(mod.catalog); const rows=mod.catalog(page).rows;
  assert.equal(rows.length,1); assert.equal(rows[0].title,'Hill & Lake');assert.equal(rows[0].views,44800000);assert.equal(rows[0].seconds,15);assert.ok(rows[0].cats.includes('top'));
});
test('有声版优先，识别同款，忽略相关推荐与外站文件',()=>{
  assert.ok(mod.versions); const row=mod.catalog(page).rows[0];const items=mod.versions(detail+'<video data-loop="/trends/other/loop.mp4"></video>',row);
  assert.equal(items.length,2);assert.match(items[0].path,/sound.mp4\?v=3$/);assert.equal(items[1].author,'@abc');assert.equal(items[0].by,'@creator');
  assert.equal(mod.versions(detail.replace('/trends/hill/sound.mp4','https://evil.test/trends/hill/sound.mp4'),row)[0].path,row.loop);
});
test('无法解析的目录不得覆盖快照，重复更新保留首次发现时间',async()=>{
  assert.ok(mod.sync);const dir=await mkdtemp(join(tmpdir(),'trend-test-'));const file=join(dir,'feed.json');
  const a=await mod.sync(file,async()=>page); const b=await mod.sync(file,async()=>page.replaceAll('44.8M','45M'));
  assert.equal(a.rows[0].first,b.rows[0].first);assert.equal(b.added,0);assert.equal(b.rows[0].views,45000000);
  await assert.rejects(mod.sync(file,async()=>'<html>error</html>'));assert.deepEqual(JSON.parse(await readFile(file,'utf8')),b);
});
test('下载插件仅在原站和公开工作台运行，无额外 API 权限',async()=>{
  assert.ok(existsSync(new URL('./extension/manifest.json',import.meta.url)));
  const m=JSON.parse(await readFile(new URL('./extension/manifest.json',import.meta.url),'utf8'));
  assert.deepEqual(m.content_scripts.flatMap(x=>x.matches),['https://jumponthetrend.app/trends/*','https://nowww-123.github.io/trend-desk/*']);
  assert.deepEqual(m.permissions??[],[]);
});
test('实际接口分开主片和同款，支持拖动播放，拒绝未知资源',async t=>{
  assert.ok(existsSync(new URL('./server.mjs',import.meta.url)));
  const {makeServer}=await import('./server.mjs');
  const file=join(await mkdtemp(join(tmpdir(),'desk-api-')),'feed.json');
  await mod.sync(file,async()=>page);
  const server=await makeServer({file,readPage:async()=>detail, getMedia:async path=>{
    const content=Buffer.from('0000ftypisom'+path);
    return new Response(content,{headers:{'content-type':'video/mp4'}});
  }});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const req=(path,opts)=>fetch('http://127.0.0.1:'+server.address().port+path,opts);
  const list=await (await req('/api/feed')).json();assert.equal(list.rows[0].title,'Hill & Lake');
  const versions=await (await req('/api/item/hill')).json();assert.equal(versions.length,2);
  const main=await req('/download/hill/0');assert.match(main.headers.get('content-disposition'),/attachment/);assert.match(await main.text(),/sound\.mp4/);
  const other=await req('/download/hill/1');assert.match(await other.text(),/popular\/12\.mp4/);
  const slice=await req('/watch/hill/1',{headers:{range:'bytes=4-7'}});assert.equal(slice.status,206);assert.equal(await slice.text(),'ftyp');
  assert.equal((await req('/watch/hill/3')).status,404);
  assert.equal((await req('/watch/hill/0',{headers:{range:'bytes=999-'}})).status,416);
  assert.equal((await req('/download/unknown/0?url=https://example.org')).status,404);
  assert.equal((await req('/data/feed.json')).status,404);
});
test('团队模式保护所有资源，并在启动及同步后自动缓存热门主视频',async t=>{
  const {makeServer}=await import('./server.mjs');
  const file=join(await mkdtemp(join(tmpdir(),'desk-team-')),'feed.json');
  await mod.sync(file,async()=>page);
  const files=[];
  const password='test-fixture-919';
  const server=await makeServer({file,password,warmTop:true,readPage:async path=>path==='/trends/'?page.replaceAll('hill','river'):detail.replaceAll('hill',path.includes('river')?'river':'hill'),getMedia:async path=>{
    files.push(path);
    return new Response(Buffer.from('0000ftypisom0000hdlr00000000vide'+(path.includes('sound')?'0000hdlr00000000soun':'')),{headers:{'content-type':'video/mp4'}});
  }});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const auth={authorization:'Basic '+Buffer.from('team:'+password).toString('base64')};
  const req=(path,method='GET')=>fetch(base+path,{headers:{...auth,'X-Trend-Desk':'sync'},method});
  for(const path of ['/','/plugin.zip','/api/feed','/watch/hill/0','/download/hill/0'])assert.equal((await fetch(base+path)).status,401);
  async function checkReady(id){
    for(let i=0;i<50;i++){
      const result=await (await req('/api/feed')).json();
      if(result.hot?.ready===1 && result.rows[0].id===id)break;
      await new Promise(done=>setTimeout(done,10));
    }
    assert.ok(files.some(path=>path===`/trends/${id}/sound.mp4?v=3`));
    const items=await (await req('/api/item/'+id)).json();
    assert.equal(items[0].cached,true);assert.equal(items[0].hasAudio,true);
    assert.equal(items[1].cached,false);assert.equal(items[1].hasAudio,null);
  }
  await checkReady('hill');assert.equal(files.length,1);
  await (await req('/watch/hill/1')).arrayBuffer();
  assert.equal((await (await req('/api/item/hill')).json())[1].hasAudio,false);
  assert.equal((await req('/api/sync','POST')).status,200);
  await checkReady('river');assert.equal(files.length,3);
});
