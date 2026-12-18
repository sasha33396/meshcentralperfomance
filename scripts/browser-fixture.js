'use strict';
// Offline browser fixture; no credentials, network or real agent. Output is ignored by git.
const fs = require('fs');
const obj = {};
require('../views/client').attach(obj);
require('../views/history-client').attach(obj);
require('../views/tasks-client').attach(obj);
require('../views/overview-client').attach(obj);
const exportsText = Object.entries(obj).map(([name, fn]) => `pluginHandler.performance.${name} = ${fn.toString()};`).join('\n');
// Prefer the actual 1.3.2 serialization/tab functions when its source path is supplied.
let builder = '';
if (process.argv[2]) {
    const source = fs.readFileSync(process.argv[2], 'utf8');
    const ph = { plugins: { performance: obj }, exports: { performance: Object.keys(obj) } };
    new Function('obj', source.slice(source.indexOf('obj.prepExports ='), source.indexOf('    obj.refreshJS =')))(ph);
    builder = ph.prepExports();
}
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Performance UI fixture</title>
<body style="margin:0;font:14px system-ui;background:#0f172a;color:#e5e7eb" class="night">
<div id="MainDevPlugins"></div><div id="p19headers"></div><div id="p19pages"></div><pre id="result">RUNNING</pre>
<script>
var errors = []; window.onerror = function(message) { errors.push(String(message)); };
var currentNode = {_id:'node//a'}, xxcurrentView = 19, userinfo = {lang:'en'}, messages=[];
var pluginHandler = {performance:{}, registerPluginTab: function(d) {
    if (!document.getElementById(d.tabId)) {
        var active=document.querySelector('#p19headers .on') ? '' : 'class="on"';
        document.getElementById('p19headers').innerHTML += '<span '+active+' id="p19ph-'+d.tabId+'">'+d.tabTitle+'</span>';
        document.getElementById('p19pages').innerHTML += '<div id="'+d.tabId+'"></div>';
    }
},callPluginPage:function(id){document.querySelectorAll('#p19pages>div').forEach(function(e){e.style.display=e.id===id?'':'none';});
 document.querySelectorAll('#p19headers>span').forEach(function(e){e.classList.toggle('on',e.id==='p19ph-'+id);});}};
var putstore=function(){};
function sample(i) { return {timestamp:Date.now()-(99-i)*2500,cpu:45+20*Math.sin(i/8),memory:60+8*Math.sin(i/12),
    cpus:[20,40,60,80],logicalProcessors:4,total:17179869184,used:10307921510,free:6871947674}; }
var meshserver = {State:2,send:function(c) { messages.push(c); if(c.op==='heartbeat')setTimeout(function(){pluginHandler.performance.receive(null,{nodeid:c.nodeid,status:'online',heartbeat:true});},1); if(c.op==='subscribe') setTimeout(function(){
    pluginHandler.performance.receive(null,{nodeid:c.nodeid,status:'online',history:Array.from({length:100},function(_,i){return sample(i);})});
},10); }};
${exportsText}
${builder ? `pluginHandler=(${builder})();` : ''}
function refreshCard(){
 document.getElementById('p19headers').innerHTML='';document.getElementById('p19pages').innerHTML='';
 pluginHandler.registerPluginTab({tabId:'eventlog-fixture',tabTitle:'EventLog fixture'});
 pluginHandler.performance.onDeviceRefreshEnd();
 pluginHandler.callPluginPage('meshPerformance',document.getElementById('p19ph-meshPerformance'));
}
pluginHandler.performance.onWebUIStartupEnd(); pluginHandler.performance.onDeviceRefreshEnd();
var checks=[];
function check(value,name) { if(!value) throw new Error(name); checks.push(name); }
function wait(n) { return new Promise(function(r){setTimeout(r,n);}); }
async function run() {
 await wait(600);
 var api=pluginHandler.performance, s=api.state;
 check(s.active && s.data.length===100,'visible tab subscribes and renders history');
 check(s.root.querySelectorAll('canvas').length===5 && s.root.querySelectorAll('.core').length===4,'charts and logical CPU tiles');
 check(s.cards.cpu.canvas.getContext('2d').getImageData(40,12,10,120).data.some(function(n){return n>0;}),'Canvas contains plotted pixels');
 s.root.querySelectorAll('button')[0].click(); check(s.paused && !s.active,'pause unsubscribes');
 s.root.querySelectorAll('button')[0].click(); await wait(30); check(!s.paused && s.active,'resume subscribes');
 var select=s.root.querySelector('select'); select.value='2'; select.dispatchEvent(new Event('change')); await wait(30);
 check(s.interval===2 && messages.filter(function(x){return x.op==='subscribe';}).at(-1).interval===2,'interval change sends subscription');
 s.root.querySelectorAll('button')[1].click(); check(s.data.length===0,'clear charts');
 document.getElementById('p19pages').innerHTML += '<div id="eventlog-fixture">EventLog fixture</div>';
 await wait(400); check(document.getElementById('meshPerformance').shadowRoot && document.getElementById('eventlog-fixture'),'recover after another plugin reparses tabs');
 document.getElementById('p19ph-meshPerformance').classList.remove('on'); await wait(400);
 await wait(1100);check(!s.active,'unselected Performance tab does not collect even if its container remains visible');
 document.getElementById('p19ph-meshPerformance').classList.add('on'); await wait(400);
 xxcurrentView=12; await wait(400); check(!s.active,'leave device Plugins panel unsubscribes');
 xxcurrentView=19; await wait(400); check(s.active,'return to Performance subscribes');
 currentNode={_id:'node//b'}; await wait(400); check(s.node==='node//b' && s.active,'device switch changes subscription');
 api.receive(null,{nodeid:'node//a',status:'online',sample:sample(99)}); check(s.node==='node//b','late response from old node ignored');
 api.receive(null,{nodeid:'node//b',status:'denied'}); check(s.data.length===0 && s.statusEl.textContent==='Access denied','revocation clears data and displays denial');
 s.pauseEl.click();await wait(30);
 userinfo.lang='ru'; api.onWebUIStartupEnd(); api.onDeviceRefreshEnd(); await wait(400);
 check(api.state.pauseEl.textContent==='Пауза','Russian account language');
 check(api.state.mounted.hasAttribute('data-dark'),'MeshCentral night theme');
 document.body.classList.remove('night'); document.body.style.background='#fff';document.body.style.color='#172033';await wait(1100);
 check(!api.state.mounted.hasAttribute('data-dark'),'MeshCentral light theme');
 var lone=sample(99);api.state.data=[];api.receive(null,{nodeid:'node//b',status:'online',history:[lone]});
 check(api.state.data.length===1,'single point retained');
 api.state.cards.cpu.canvas.dispatchEvent(new MouseEvent('mousemove',{clientX:500}));
 check(!api.state.cards.cpu.tooltip.hidden && api.state.cards.cpu.tooltip.textContent.includes('%'),'tooltip has sample time and value');
 check(api.state.coresEl.querySelector('.fill').style.width==='20%','CPU meter width matches percentage');
 document.body.classList.add('night');document.body.style.background='#0f172a';document.body.style.color='#e5e7eb';
 var samplesBefore=api.state.data.length, unsubBefore=messages.filter(function(x){return x.op==='unsubscribe';}).length;
 refreshCard();await wait(400);
 check(api.state.data.length===samplesBefore && messages.filter(function(x){return x.op==='unsubscribe';}).length===unsubBefore,'upstream card refresh with EventLog first preserves subscription and history');
 var rate=api.state.root.querySelector('select');rate.value='3';rate.dispatchEvent(new Event('change'));await wait(30);
 api.state.data=[];api.state.cutoff=0;var rollingMin=150;
 for(var second=3;second<=600;second+=3){
  await wait(3000);var live=sample(99);live.cpu=45+20*Math.sin(second/30);live.memory=60+8*Math.sin(second/50);
  api.receive(null,{nodeid:'node//b',status:'online',sample:live});
  if(second%60===0){var count=api.state.data.length;refreshCard();await wait(1);check(api.state.data.length===count,'minute '+second/60+' refresh retains history');}
  if(second>=300)rollingMin=Math.min(rollingMin,api.state.data.length);
 }
 check(rollingMin>=99 && api.state.data.length>=99 && api.state.data.length<=101,'ten minutes continuously retain about 100 samples');
 check(messages.filter(function(x){return x.op==='unsubscribe';}).length===unsubBefore,'ten-minute refresh loop has no spurious unsubscribe');
 var v2=sample(99);v2.protocol=2;
 v2.disks=[0,1].map(function(i){return {id:'disk-'+i,name:'Disk '+i,activity:20,read:1048576,write:0,readIops:10,writeIops:0,readMs:2,writeMs:null,queue:1};});
 v2.volumes=[{id:'C:',name:'<img src=x>',fs:'NTFS',total:1000,used:500,free:500,percent:50}];
 v2.network=[{id:'a'.repeat(32),name:'Wi-Fi',type:71,up:true,virtual:false,rx:10000,tx:20000,rxLink:1000000000,txLink:1000000000},
  {id:'b'.repeat(32),name:'VPN',type:131,up:false,virtual:true,rx:null,tx:null,rxLink:null,txLink:null}];
 api.receive(null,{nodeid:'node//b',status:'online',sample:v2});
 var panel=api.state.diskPanel, network=api.state.netPanel;
 check(panel.select.options.length===2 && panel.charts.read.stats.textContent.includes('1.00'),'disk selector and rate with native sample shape');
 panel.select.value='disk-1';panel.select.dispatchEvent(new Event('change'));
 refreshCard();await wait(5);
 check(api.state.diskPanel.select.value==='disk-1','physical disk choice survives host refresh');
 check(api.state.diskPanel.list.textContent.includes('<img src=x>') && !api.state.diskPanel.list.querySelector('img'),'volume label renders as text');
 network=api.state.netPanel;check(network.select.options.length===1 && network.charts.rx.stats.textContent.includes('80.00'),'active network default and bit-rate rendering');
 var toggle=network.card.querySelector('input');toggle.checked=true;toggle.dispatchEvent(new Event('change'));
 check(network.select.options.length===2 && network.list.textContent.includes('VPN'),'disabled virtual network filter');
 document.body.classList.remove('night');await wait(1100);
 check(!api.state.mounted.hasAttribute('data-dark') && api.state.diskPanel.list.querySelector('progress').value===50,'new cards and volume meter in light theme');
 check(errors.length===0,'no uncaught browser errors');
 document.getElementById('result').textContent=JSON.stringify({passed:checks,errors:errors});
 window.__meshPerformanceCleanup();
}
run().catch(function(error){document.getElementById('result').textContent=JSON.stringify({failed:error.message,passed:checks,errors:errors});});
</script></body></html>`;
fs.mkdirSync('.research', { recursive: true });
fs.writeFileSync('.research/browser-fixture.html', html);
console.log('.research/browser-fixture.html (ten simulated browser minutes; use --virtual-time-budget=630000)');
