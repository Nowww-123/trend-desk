const $=selector=>document.querySelector(selector);
const icons={search:'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',save:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',sync:'M20 4v6h-6M4 20v-6h6M5 8a8 8 0 0 1 15 2M4 14a8 8 0 0 0 15 2',plugin:'M4 4h5a3 3 0 1 1 6 0h5v6a3 3 0 0 1 0 6v4h-6a3 3 0 0 0-6 0H4v-5a3 3 0 1 0 0-6Z',sort:'M3 5h14M3 12h10M3 19h6M19 11v9m-3-3 3 3 3-3',close:'m6 6 12 12M6 18 18 6',play:'M7 4l13 8-13 8Z',eye:'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',chevron:'m6 9 6 6 6-6'};
function icon(name,solid=false){const el=document.createElementNS('http://www.w3.org/2000/svg','svg');el.setAttribute('viewBox','0 0 24 24');el.setAttribute('aria-hidden','true');el.innerHTML=`<path d="${icons[name]}" fill="${solid?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;return el;}
document.querySelectorAll('[data-icon]').forEach(el=>el.prepend(icon(el.dataset.icon)));
function make(tag,cls='',text=''){const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;}
const labels={top:'热门',dance:'舞蹈',funny:'搞笑',transform:'变装转场',pets:'萌宠',memes:'热梗',cinematic:'电影感',action:'动作',emotional:'情感',couples:'情侣',friends:'多人',solo:'单人',real:'TikTok 趋势',cars:'汽车',christmas:'圣诞节',photo:'图集预览','sunrise-on-the-reaping':'饥饿游戏','jensen-huang':'黄仁勋','spotify-wrapped':'Spotify 年度回顾','he-wanna-pay-full-price':'Full Price','eagles-cowboys-thanksgiving':'感恩节'};
const tabs={top:'热门趋势',all:'全部视频',saved:'我的收藏'};
const online=document.documentElement.dataset.mode==='pages';
const origin='https://jumponthetrend.app';
const poster=row=>online?(row.poster?origin+row.poster:''):'/poster/'+row.id;
const variants=row=>row.files?.length?row.files:[{path:row.loop,fallback:true}];
function audioLabel(item){
  if(item.hasAudio===true)return '有声';
  if(item.hasAudio===false)return '无音轨';
  if(item.audio)return '原站有声版 · 待核验';
  return item.fallback?'预览 · 待核验':'音轨待核验';
}
let feed={rows:[],cats:{}},tab=online?'all':'top',tag='',expanded=false,limit=24,selected,version=0,toastTimer,requestId=0;
if(online){
  $('#audio-filter').hidden=false;
  $('#sync').title='刷新已发布目录';$('#sync').setAttribute('aria-label',$('#sync').title);
  $('#install p').textContent='在原站保存主片或同款。安装 v1.1 版后，刷新本页也可以直接点击下载。';
  document.querySelector('nav').prepend($('[data-tab=all]'));
}
const saved=new Set(JSON.parse(localStorage.getItem('trend-desk-favorites')||'[]'));
const viewer=$('#viewer'),player=$('#player');
const label=k=>labels[k]||feed.cats[k]||k;
const views=n=>n>=1e8?+(n/1e8).toFixed(2)+'亿':n>=1e4?+(n/1e4).toFixed(1)+'万':n.toLocaleString();
const time=t=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Shanghai'});
function tell(text){const el=$('#toast');(document.querySelector('dialog[open]')||document.body).append(el);el.hidden=false;el.textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3200);}
async function json(path,options){const res=await fetch(path,options);if(!res.ok)throw Error('获取失败');return res.json();}
function star(btn,id){const on=saved.has(id);btn.setAttribute('aria-pressed',on);btn.title=on?'取消收藏':'收藏';btn.setAttribute('aria-label',btn.title);btn.replaceChildren(icon('save',on));btn.onclick=()=>{if(saved.has(id))saved.delete(id);else saved.add(id);localStorage.setItem('trend-desk-favorites',JSON.stringify([...saved]));star(btn,id);if(viewer.open||tab==='saved')render();tell(saved.has(id)?'已存到本机收藏':'已取消收藏');};}
const downloading=new Set();
async function download(row,i,btn){
  if(online){
    const file=variants(row)[i];
    $('#mp4-link').href=origin+file.path;
    $('#detail-link').href=origin+row.path;
    $('#save-online h2').textContent=row.title;
    $('#save-audio').textContent=file.hasAudio===false?'此文件没有音轨，下载后也没有声音。':audioLabel(file);
    $('#save-online').showModal();
    return;
  }
  const key=`${row.id}/${i}`;if(downloading.has(key))return;downloading.add(key);btn.disabled=true;btn.classList.add('busy');
  try{
    const res=await fetch('/download/'+key);
    if(!res.ok||!res.headers.get('content-type')?.includes('video/mp4'))throw Error();
    const file=await res.blob();if(!file.size)throw Error();
    const a=make('a');a.href=URL.createObjectURL(file);a.download=res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1]||`${row.id}-${i}.mp4`;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);tell('已提交下载 · '+a.download);
  }catch{tell('下载失败，请到视频详情查看来源或稍后重试');}
  finally{downloading.delete(key);btn.disabled=false;btn.classList.remove('busy');}
}
function card(r){
  const article=make('article','card');const visual=make('button','cover');visual.setAttribute('aria-label','播放 '+r.title);visual.onclick=()=>openVideo(r);
  const img=make('img');img.loading='lazy';img.decoding='async';img.alt='';img.src=poster(r);img.onerror=()=>{img.hidden=true;visual.prepend(make('span','fallback','封面暂不可用'));};
  const play=make('span','play');play.append(icon('play',true));
  const duration=r.seconds?Math.floor(r.seconds/60)+':'+String(Math.round(r.seconds%60)).padStart(2,'0'):'图集';
  visual.append(img,play,make('span','duration',duration));
  if(online){
    const main=variants(r)[0];
    visual.append(make('span','sound-label'+(main.hasAudio?' yes':''),main.hasAudio==null?'待核验':audioLabel(main)));
  }
  const chips=r.cats.filter(k=>!['top','real','friends','solo'].includes(k)).slice(0,2);
  if(!chips.length)chips.push(...r.cats.filter(k=>k!=='top').slice(0,1));
  const save=make('button','bookmark');star(save,r.id);
  const title=make('button','name',r.title);title.title=r.title;title.onclick=visual.onclick;
  const bottom=make('div','card-bottom');const meta=make('div','meta');
  if(r.views){const count=make('span','views',views(r.views));count.prepend(icon('eye'));meta.append(count);}
  if(chips.length)meta.append(make('span','topic',chips.map(label).join(' · ')));
  const dl=make('button','dl');dl.title='下载主视频';dl.setAttribute('aria-label','下载 '+r.title);dl.append(icon('download'));dl.onclick=()=>download(r,0,dl);
  if(online){dl.dataset.detail=r.path;dl.dataset.file=variants(r)[0].path;}
  bottom.append(meta,dl);article.append(visual,save,title,bottom);return article;
}
function render(){
  const search=$('#query').value.toLowerCase().trim();
  document.querySelectorAll('[data-tab]').forEach(el=>el.classList.toggle('selected',el.dataset.tab===tab));
  $('#title').textContent=tabs[tab];
  const rows=feed.rows.filter(r=>(tab==='all'||(tab==='saved'?saved.has(r.id):r.cats.includes('top')))&&(!search||search.split(/\s+/).every(word=>r.search.includes(word))));
  const options=[...new Set([...Object.keys(labels),...Object.keys(feed.cats),...rows.flatMap(r=>r.cats)])].filter(k=>k!=='top'&&rows.some(r=>r.cats.includes(k)));
  const tags=$('#tags');tags.replaceChildren();
  if(!options.includes(tag))tag='';
  for(const k of ['',...options.filter((k,i)=>expanded||i<7||k===tag)]){
    const btn=make('button',tag===k?'active':'',k?label(k):'全部分类');btn.setAttribute('aria-pressed',tag===k);btn.onclick=()=>{tag=k;limit=24;render();};tags.append(btn);
  }
  if(options.length>7){const more=make('button','expand',expanded?'收起':'更多');more.append(icon('chevron'));more.onclick=()=>{expanded=!expanded;render();};tags.append(more);}
  const soundOnly=online&&$('#sound-only').checked;
  let filtered=rows.filter(r=>(!tag||r.cats.includes(tag))&&(!soundOnly||r.files?.[0]?.hasAudio===true));
  const compare={new:(a,b)=>b.first.localeCompare(a.first),views:(a,b)=>b.views-a.views,short:(a,b)=>(a.seconds||Infinity)-(b.seconds||Infinity)}[$('#order').value];
  if(compare)filtered.sort(compare);
  $('#count').textContent=`${filtered.length} 条`;$('#grid').replaceChildren(...filtered.slice(0,limit).map(card));
  $('#empty').hidden=!!filtered.length;$('#empty p').textContent=tab==='saved'&&!saved.size?'点击视频右上角的书签，保存在这个浏览器里。':'试试其他关键词或分类。';
  if(soundOnly)$('#empty p').textContent='当前结果里没有已确认有音轨的主片。可以取消「仅看有声」再试。';
  $('#more').hidden=limit>=filtered.length;$('#more').textContent=`加载更多 · 还有 ${Math.max(0,filtered.length-limit)} 条`;
}
async function openVideo(row){
  selected=row;const ticket=++requestId;version=0;
  $('#video-title').textContent=row.title;$('#facts').textContent=[row.views?'约 '+views(row.views)+' 次播放':'',row.seconds?row.seconds+' 秒':'图集预览',row.cats.filter(c=>c!=='top').slice(0,3).map(label).join(' · ')].filter(Boolean).join('  /  ');
  $('#desc').textContent=row.desc;$('#source').href='https://jumponthetrend.app'+row.path;$('#original').hidden=true;
  $('#versions').replaceChildren();$('#audio-note').hidden=true;$('#get').disabled=true;star($('#save'),row.id);player.poster=poster(row);
  $('#video-status').textContent='正在读取视频…';viewer.showModal();
  try{
    const files=online?variants(row):await json('/api/item/'+row.id);if(ticket!==requestId)return;
    const select=i=>{
      version=i;const item=files[i];$('#original').hidden=!item.source;if(item.source)$('#original').href=item.source;
      $('#versions').querySelectorAll('button').forEach((b,j)=>b.classList.toggle('chosen',i===j));
      $('#video-status').textContent='加载中…';player.src=online?origin+item.path:`/watch/${row.id}/${i}`;player.play().catch(()=>{});
      if(online){$('#get').dataset.detail=row.path;$('#get').dataset.file=item.path;}
      updateLabels();
      $('#get').disabled=false;$('#get').onclick=()=>download(row,i,$('#get'));
    };
    function updateLabels(){
      files.forEach((item,i)=>{
        const note=audioLabel(item);
        const info=[i&&item.views?views(item.views)+' 播放':'',note,item.cached?'已缓存':''].filter(Boolean);
        $('#versions').children[i].querySelector('small').textContent=info.join(' · ');
      });
      const current=files[version],note=$('#audio-note');
      note.hidden=current.hasAudio===true;
      note.textContent=current.hasAudio===false?'这个版本没有音轨，下载后也没有声音。':current.audio?'已选原站有声版，音轨还未核验。':'此预览可能没有声音，建议先试听再下载。';
      if(version&&files[0].hasAudio===true)note.textContent+=' 可切回有声主视频。';
    }
    files.forEach((item,i)=>{
      const button=make('button','version');button.append(make('span','',i?`同款 ${i} · ${item.author}`:`主视频 ${item.by || ''}`),make('small'));button.onclick=()=>select(i);$('#versions').append(button);
    });
    player.onloadedmetadata=async()=>{
      const i=version;
      if(online||files[i]?.cached)return;
      try{
        const current=await json('/api/item/'+row.id);
        if(ticket!==requestId||current[i]?.path!==files[i].path)return;
        files[i]=current[i];updateLabels();
      }catch{}
    };
    select(0);
  }catch{if(ticket===requestId)$('#video-status').textContent='视频信息暂时不可用，请查看趋势详情';}
}
player.oncanplay=()=>$('#video-status').textContent='';player.onerror=()=>{if(viewer.open)$('#video-status').textContent='视频暂时无法播放，请查看来源';};
viewer.onclose=()=>{requestId++;player.onloadedmetadata=null;player.pause();player.removeAttribute('src');player.load();};
document.querySelectorAll('dialog').forEach(d=>{d.querySelector('.close').onclick=()=>d.close();d.onclick=e=>{if(e.target===d)d.close();};});
$('#plugin').onclick=()=>$('#install').showModal();
$('#show-plugin').onclick=()=>{$('#save-online').close();$('#install').showModal();};
function switchTab(t){tab=t;tag='';expanded=false;limit=24;$('#query').value='';render();}
document.querySelectorAll('[data-tab]').forEach(el=>el.onclick=()=>switchTab(el.dataset.tab));
$('#query').oninput=()=>{tab='all';limit=24;tag='';render();};$('#order').onchange=()=>{limit=24;render();};
$('#sound-only').onchange=()=>{limit=24;render();};
$('#clear').onclick=()=>{$('#sound-only').checked=false;switchTab('all');};$('#more').onclick=()=>{limit+=24;render();};
async function refresh(){
  try{
    const current=online?await json('./feed.json',{cache:'no-cache'}):await json('/api/feed');
    const changed=!feed.updated || current.updated!==feed.updated;
    feed=current;feed.rows.forEach(r=>r.search=[r.title,r.id,r.keywords,r.desc,...r.cats,...r.cats.map(label)].join(' ').toLowerCase());
    $('#state').textContent=feed.failure||(feed.busy?'同步中…':feed.updated?`已同步 ${time(feed.updated)} · 每 ${feed.interval/3600000} 小时更新`:'正在初始化目录…');
    $('#state').title=feed.next?'下次同步 '+time(feed.next):'';
    $('#state').classList.toggle('error',!!feed.failure);
    const hot=feed.hot;
    $('#hot-cache').textContent=online?`全库 ${feed.rows.length} 条 · 热门 ${feed.rows.filter(r=>r.cats.includes('top')).length} 条 · 有声 ${feed.rows.filter(r=>r.files?.[0]?.hasAudio===true).length} 条`:hot?`热门已缓存 ${hot.ready}/${hot.total}${hot.failed?' · '+hot.failed+' 条失败':''}`:'';
    if(changed)render();
    clearTimeout(refresh.timer);
    if(feed.busy||hot&&hot.ready+hot.failed<hot.total)refresh.timer=setTimeout(refresh,8000);
    return true;
  }catch{$('#state').textContent=online?'目录获取失败，点击刷新重试':'服务连接失败，请检查工作台是否已启动';return false;}
}
$('#sync').onclick=async()=>{
  const btn=$('#sync');btn.disabled=true;btn.classList.add('busy');
  if(online){const ok=await refresh();tell(ok?'已刷新公开目录':'无法获取目录，请稍后重试');btn.disabled=false;btn.classList.remove('busy');return;}
  try{const before=feed.updated;const result=await json('/api/sync',{method:'POST',headers:{'X-Trend-Desk':'sync'}});await refresh();tell(result.failure||(before===feed.updated?'刚刚已同步，请稍后再试':`同步完成 · 新增 ${feed.added} 条`));}
  catch{tell('同步失败，已保留当前目录');}finally{btn.disabled=false;btn.classList.remove('busy');}
};
refresh();setInterval(()=>{if(!document.hidden)refresh();},300000);
