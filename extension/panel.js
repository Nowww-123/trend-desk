(() => {
  if (!/^\/trends\/[\w-]+\/?$/.test(location.pathname)) return;
  const files = globalThis.trendMedia.parseScripts([...document.scripts].filter(node=>!node.src).map(node=>node.textContent));
  if (!files.length || document.querySelector('#trend-desk-files')) return;
  const host = document.createElement('div');
  host.id = 'trend-desk-files';
  document.body.append(host);
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = `<style>
    :host{all:initial;position:fixed;bottom:22px;right:20px;z-index:2147483646;color:white;font:14px/1.4 system-ui}
    details{border-radius:18px;background:#191c26;box-shadow:0 6px 30px #0004;max-height:67vh;overflow:auto}
    summary,a{display:block;cursor:pointer;padding:13px 19px;text-decoration:none;color:#fff;font-weight:600}
    a:hover{background:#343846}summary{background:#ccf56d;color:#162305}summary::-webkit-details-marker{display:none}
    span{font-size:12px;opacity:.7;display:block;padding:4px 19px 14px}
  </style><details open><summary></summary><div></div><span>站内版本 · 请按授权使用</span></details>`;
  root.querySelector('summary').textContent = `↓  趋势视频下载  ·  ${files.length}`;
  files.forEach((v,i)=>{
    const link = document.createElement('a');
    link.textContent = i ? '↓  ' + v.author : `↓  下载主视频${v.audio ? '（有声版）' : '（预览版）'}`;
    link.href = v.path;
    link.download = `${v.id}-${i ? v.path.split('/').pop().split('?')[0] : v.audio ? 'sound.mp4' : 'loop.mp4'}`;
    root.querySelector('div').append(link);
  });
  chrome.runtime.sendMessage({type:'ready'}).then(file=>{
    if(!file)return;
    const index=files.findIndex(v=>v.path.split('?')[0]===file.split('?')[0]);
    const match=index>=0?index:file.split('?')[0]===`/trends/${files[0].id}/loop.mp4`?0:-1;
    if(match>=0)root.querySelectorAll('a')[match].click();
    return chrome.runtime.sendMessage({type:'submitted',ok:match>=0});
  }).catch(()=>{});
})();
