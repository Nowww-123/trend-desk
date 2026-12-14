// No downloads, history or tabs permissions. The source tab verifies the file
// against its own page metadata and uses the same link as a manual download.
const pending=new Map();
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.frameId!==0 || !sender.tab)return;
  if(msg.type==='save' && sender.url.startsWith('https://nowww-123.github.io/trend-desk/')){
    if(!/^\/trends\/[\w-]+\/$/.test(msg.detail)||!/^\/trends\/[\w-]+\/(sound|loop|popular\/[\w-]+)\.mp4(\?v=\d+)?$/.test(msg.file))return reply(false);
    const url='https://jumponthetrend.app'+msg.detail;
    chrome.tabs.create({url,active:false}).then(tab=>{
      const finish=ok=>{
        clearTimeout(timer);pending.delete(tab.id);reply(ok);
        setTimeout(()=>chrome.tabs.remove(tab.id).catch(()=>{}),ok?3000:0);
      };
      const timer=setTimeout(()=>finish(false),25000);
      pending.set(tab.id,{url,file:msg.file,finish});
    },()=>reply(false));
    return true;
  }
  const job=pending.get(sender.tab.id);
  if(!job||sender.url!==job.url)return;
  if(msg.type==='ready')reply(job.file);
  if(msg.type==='submitted')job.finish(!!msg.ok);
});
