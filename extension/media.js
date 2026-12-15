// Shared by the browser content script and Node. Only accept media for this trend.
(() => {
  const origin = 'https://jumponthetrend.app';
  function media(value, slug, variant) {
    if (!value || !/^[a-z0-9_-]+$/i.test(slug)) return '';
    try {
      const u = new URL(value, origin);
      const prefix = `/trends/${slug}/`;
      if (u.origin !== origin || u.username || u.password || !u.pathname.startsWith(prefix)) return '';
      const filename = u.pathname.slice(prefix.length);
      if (variant === 'popular' ? !/^popular\/[\w-]+\.mp4$/.test(filename) : filename !== `${variant}.mp4`) return '';
      return u.pathname + u.search;
    } catch { return ''; }
  }
  function external(link) {
    try {
      const u = new URL(link);
      if (u.protocol === 'https:' && !u.username && !u.password && /(^|\.)(tiktok\.com|instagram\.com|youtu\.be|youtube\.com)$/i.test(u.hostname)) return u.href;
    } catch {}
    return '';
  }
  function parseScripts(scripts, row) {
    let info = {};
    const videos = [];
    for (const raw of scripts) {
      const s = raw.trim();
      try {
        if (/^window\.T0\s*=/.test(s)) info = JSON.parse(s.slice(s.indexOf('=') + 1, s.lastIndexOf('}') + 1));
        else if (s.includes('VideoObject') && s.startsWith('{')) {
          const v = JSON.parse(s);
          if (v['@type'] === 'VideoObject') videos.push(v);
        }
      } catch {}
    }
    const slug = row?.id || info?.slug || videos[0]?.contentUrl?.match(/\/trends\/([\w-]+)\/loop\.mp4/)?.[1];
    if (!slug) return [];
    const listedLoop = [info?.loop, ...videos.map(v=>v.contentUrl)].map(x=>media(x, slug, 'loop')).find(Boolean);
    const sound = media(info?.sound, slug, 'sound');
    // The catalog alone is not evidence that a detail page was read successfully.
    if (row && !sound && info?.slug !== slug && !listedLoop) return [];
    const loop = listedLoop || media(row?.loop, slug, 'loop');
    if (!loop && !sound) return [];
    const items = [{path:sound || loop, by:info?.source?.by || info?.embed?.by || '', audio:!!sound,
      source:external(info?.source?.url) || external(info?.embed?.url), id:slug}];
    const seen = new Set();
    for (const v of videos) {
      const path = media(v.contentUrl, slug, 'popular');
      if (!path || seen.has(path.split('?')[0])) continue;
      seen.add(path.split('?')[0]);
      items.push({path, author:v.creator?.name || `同款 ${items.length}`, source:external(v.url),
        views:Number(v.interactionStatistic?.userInteractionCount) || 0, id:slug});
    }
    return items;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {media, parseScripts};
  else globalThis.trendMedia = {media, parseScripts};
})();
