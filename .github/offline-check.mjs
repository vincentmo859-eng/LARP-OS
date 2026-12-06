import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const targets=await (await fetch('http://localhost:9222/json/list')).json();
const ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise((ok,bad)=>{ws.onopen=ok;ws.onerror=bad});
let counter=0;
const pending=new Map(),errors=[];
ws.onmessage=({data})=>{const m=JSON.parse(data);
 if(m.id&&pending.has(m.id)){const {ok,bad}=pending.get(m.id);pending.delete(m.id);if(m.error)bad(Error(m.error.message));else ok(m.result)}
 if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)};
function cmd(method,params={}){return new Promise((ok,bad)=>{const id=++counter;pending.set(id,{ok,bad});ws.send(JSON.stringify({id,method,params}))})}
async function js(expression){let v=await cmd('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description||v.exceptionDetails.text);return v.result.value}
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
async function until(expr){for(let i=0;i<160;i++){try{if(await js(expr))return}catch{}await sleep(150)}throw Error('Timed out at '+expr)}
await cmd('Runtime.enable');await cmd('Page.enable');
await cmd('Page.navigate',{url:'http://127.0.0.1:8741/LARP-OS/'});await until("typeof workerReady !== 'undefined' && workerReady && document.querySelectorAll('.tile').length===18");
await js("cacheApps(APPS)");await until('downloaded.size===18');
const urls=await js('APPS.map(a=>[a.id,a.url])');console.log('Downloaded all '+urls.length+' apps.');
process.kill(Number(await readFile('/tmp/larp-server.pid','utf8')),'SIGTERM');
await cmd('Page.reload');await until("typeof downloaded !== 'undefined' && downloaded.size===18 && navigator.serviceWorker.controller");
for(let [id,url] of urls){
 await js("openApp("+JSON.stringify(id)+")");
 await until("document.querySelector('#frame').contentWindow.location.pathname.endsWith("+JSON.stringify(url)+") && document.querySelector('#frame').contentDocument.readyState==='complete' && document.querySelector('#frame').contentDocument.body.innerText.trim().length>8");
 const frame="document.querySelector('#frame').contentWindow";
 if(id==='macro'){await js(frame+".document.querySelector('button.primary').click()");assert.equal(await js("JSON.parse(localStorage.getItem('larpos.macro.v1')).q"),1)}
 if(id==='china'){await js(frame+".document.querySelector('#title').value='Local test entry';"+frame+".document.querySelector('button.primary').click()");assert.equal(await js("JSON.parse(localStorage.getItem('larpos.china.v1')).entries[0].title"),'Local test entry')}
 if(id==='olympus'){await js(frame+".document.querySelector('#tex').value='x^2';"+frame+".document.querySelector('#tex').dispatchEvent(new Event('input'))");assert.ok(await js(frame+".document.querySelector('math')!==null"))}
 console.log(id+' opened offline');await js("closeApp()");
}
await js("openApp('china')");await until("document.querySelector('#frame').contentDocument?.body?.innerText.includes('Local test entry')");
await js("closeApp(); window.confirm=()=>true; window.backupBlob=null; const origURL=URL.createObjectURL; URL.createObjectURL=b=>{window.backupBlob=b;return origURL.call(URL,b)}; document.querySelector('#backup').click()");
await until("window.backupBlob instanceof Blob");
await js("(async()=>{let f=new File([window.backupBlob],'restore.json',{type:'application/json'});let d=new DataTransfer();d.items.add(f);localStorage.removeItem('larpos.china.v1');document.querySelector('#upload').files=d.files;await document.querySelector('#upload').onchange()})()");
assert.equal(await js("JSON.parse(localStorage.getItem('larpos.china.v1')).entries[0].title"),'Local test entry');
assert.deepEqual(errors,[]);console.log('Offline reload, navigation, save persistence and local math rendering passed.');ws.close();
