// Forward only explicit clicks on this workbench's download controls.
window.addEventListener('click',async event=>{
  const button=event.target.closest?.('button[data-detail][data-file]');
  if(!button||!event.isTrusted||button.disabled)return;
  event.stopImmediatePropagation();
  event.preventDefault();
  const {detail,file}=button.dataset;
  button.disabled=true;
  button.classList.add('busy');
  try{
    const ok=await chrome.runtime.sendMessage({type:'save',detail,file});
    if(!ok)button.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  }catch{button.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
  finally{button.disabled=false;button.classList.remove('busy');}
},true);
