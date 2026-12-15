import { load } from 'cheerio';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import parser from './extension/media.js';

export const origin = 'https://jumponthetrend.app';
export const root = dirname(fileURLToPath(import.meta.url));
export const dataFile = join(process.env.TREND_DATA || join(root, 'data'), 'feed.json');
const normalize = text => text.replace(/\s+/g, ' ').trim();

export function catalog(html) {
  const $ = load(html);
  const cats = Object.create(null);
  $('button[data-cat]').each((_, el) => {
    const id = $(el).attr('data-cat');
    if (id && /^[\w-]+$/.test(id)) cats[id] = normalize($(el).clone().find('small').remove().end().text());
  });
  const rows = new Map();
  const cards = $('a.tc[data-cats]');
  cards.each((_, el) => {
    const a = $(el);
    const path = a.attr('href');
    if (!/^\/trends\/[\w-]+\/$/.test(path)) return;
    const raw = a.find('video[data-loop]').attr('data-loop');
    const id = raw?.match(/\/trends\/([\w-]+)\/loop\.mp4/)?.[1];
    const loop = id && parser.media(raw, id, 'loop');
    const title = normalize(a.find('b').first().text());
    if (!loop || !title || rows.has(id)) return;
    const tags = a.attr('data-cats').split(/\s+/).filter(c=>/^[\w-]+$/.test(c));
    const label = normalize(a.find('small').text());
    const v = label.match(/([\d.,]+)\s*([KMB]?)\s*views/i);
    const views = v ? Math.round(Number(v[1].replaceAll(',','')) * ({K:1e3,M:1e6,B:1e9}[v[2].toUpperCase()] || 1)) : 0;
    const seconds = Number(label.match(/([\d.]+)\s*s\b/i)?.[1]) || 0;
    const poster = a.find('img').first().attr('src') || '';
    rows.set(id,{id, path, loop, title, cats:tags, views, seconds, label,
      poster:/^\/(cards|trends)\/[\w/-]+\.(webp|jpg|jpeg|png|avif)(\?v=\d+)?$/.test(poster) ? poster : '',
      desc:normalize(a.find('.sc').text()), keywords:a.attr('data-k') || ''});
  });
  const expected = Number($('button[data-cat=""] small').first().text().replaceAll(',',''));
  if (!rows.size || (expected && cards.length < expected * .95)) throw Error('来源目录为空或不完整，已保留上次结果');
  const result = [...rows.values()];
  return {cats:{...cats}, rows:result, total:cards.length};
}

export function versions(html, row) {
  const $ = load(html);
  return parser.parseScripts($('script:not([src])').toArray().map(el=>$(el).text()),row);
}

export function audioTrack(buf){
  // An MP4 handler reference box stores its track type 12 bytes after 'hdlr'.
  let video=false;
  for(let offset=buf.indexOf('hdlr');offset>=0;offset=buf.indexOf('hdlr',offset+4)){
    const type=buf.toString('ascii',offset+12,offset+16);
    if(type==='soun')return true;
    if(type==='vide')video=true;
  }
  return video?false:null;
}

export async function request(path, options={}) {
  if (!/^\/trends\/(?:[\w-]+\/)?$/.test(path) && !/^\/trends\/[\w-]+\/(?:sound|loop|popular\/[\w-]+)\.mp4(?:\?[^#]*)?$/.test(path) && !/^\/(cards|trends)\/[\w/-]+\.(webp|jpg|jpeg|png|avif)(\?v=\d+)?$/.test(path)) throw Error('未知资源');
  const response = await fetch(origin+path, {redirect:'error', signal:AbortSignal.timeout(35000),
    headers:{'user-agent':'TrendDesk/1.0 (internal trend index)', ...options.headers}});
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error(`来源返回 ${response.status}`), {status:response.status});
  }
  return response;
}
export async function getHtml(path) {
  const r=await request(path);
  if (!r.headers.get('content-type')?.includes('text/html')) throw Error('来源页面格式异常');
  return r.text();
}
export async function cached(file=dataFile) {
  try { return JSON.parse(await readFile(file,'utf8')); }
  catch(e) { if(e.code==='ENOENT') return null; throw e; }
}
export async function save(file, obj) {
  await mkdir(dirname(file),{recursive:true});
  const tmp=`${file}.${randomUUID()}.tmp`;
  await writeFile(tmp,JSON.stringify(obj));
  await rename(tmp,file);
}
export async function sync(file=dataFile, fetchPage=getHtml) {
  const last = await cached(file);
  const next = catalog(await fetchPage('/trends/'));
  const old = new Map(last?.rows.map(r=>[r.id,r.first]) || []);
  if (next.rows.length < old.size*.75) throw Error('视频数量异常下降，保留上次目录');
  next.updated = new Date().toISOString();
  next.added = next.rows.filter(r=>!old.has(r.id)).length;
  for(const r of next.rows) r.first = old.get(r.id) || next.updated;
  next.baseline = last?.baseline || next.updated;
  await save(file,next);
  return next;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const feed=await sync();
  console.log({time:feed.updated, cards:feed.total, videos:feed.rows.length, hot:feed.rows.filter(r=>r.cats.includes('top')).length, labels:Object.keys(feed.cats).length, first:feed.rows.slice(0,6).map(r=>r.id)});
}
