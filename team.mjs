import {networkInterfaces} from 'node:os';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {once} from 'node:events';
import {makeServer} from './server.mjs';

const links=Object.entries(networkInterfaces()).filter(([key])=>/^en\d+$/.test(key));
const isPrivate=ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const net=links.flatMap(([,ips])=>ips).find(ip=>!ip.internal && ip.family==='IPv4' && isPrivate(ip.address));
if(!net)throw Error('没有找到 Wi-Fi 或有线内网地址。请先连接办公网络。');
const ipv4=ip=>ip.split('.').reduce((n,part)=>(n<<8)+Number(part),0);
const subnet=ip=>ipv4(ip)&ipv4(net.netmask);
const password=randomBytes(18).toString('base64url');
const url=`http://${net.address}:4318/`,admin='http://127.0.0.1:4319/';
const desk=await makeServer({password,warmTop:true});
desk.on('connection',socket=>{
  const remote=socket.remoteAddress||'';
  if(!isPrivate(remote)||subnet(remote)!==subnet(net.address))socket.destroy();
});
// This separate page is never served on the shared network interface.
const local=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('Referrer-Policy','no-referrer');
  if(req.method!=='GET'||req.url!=='/'||req.headers.host!=='127.0.0.1:4319')return res.writeHead(403).end();
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end(`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Trend Desk · 团队访问</title><style>body{background:#101113;color:#fafafa;font:16px/1.8 system-ui;max-width:540px;margin:12vh auto;padding:20px}a,b{color:#c2f65a}section{padding:22px;background:#212227;border-radius:18px;overflow-wrap:anywhere}small{color:#adb0ba}code{user-select:all}</style>
    <b>Trend Desk</b><h1>内网共享已开启</h1><p>将以下三项发给同一办公子网的同事。</p>
    <section>地址　<a href="${url}">${url}</a><br>账号　<code>team</code><br>口令　<code>${password}</code></section>
    <p><small>只有本机可以打开此口令页。重启共享会更换口令。内网地址使用 HTTP，请在可信网络使用。</small></p></html>`);
});
local.listen(4319,'127.0.0.1');await once(local,'listening');
desk.listen(4318,net.address);await once(desk,'listening');
console.log(`团队工作台 ${url}  本机查看登录口令 ${admin}`);
console.log('按 Control+C 停止共享。');
if(process.env.TREND_OPEN==='1')execFile('/usr/bin/open',[admin],e=>{if(e)console.warn('请在本机浏览器查看口令。');});
