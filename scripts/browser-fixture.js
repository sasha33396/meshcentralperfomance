'use strict';
// Offline browser fixture; no credentials, network or real agent. Output is ignored by git.
const fs = require('fs');
const obj = {};
require('../views/client').attach(obj);
const exportsText = Object.entries(obj).map(([name, fn]) => `pluginHandler.performance.${name} = ${fn.toString()};`).join('\n');
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Performance UI fixture</title>
<body style="margin:0;font:14px system-ui;background:#0f172a;color:#e5e7eb" class="night">
<div id="p19headers"></div><div id="p19pages"></div><pre id="result">RUNNING</pre>
<script>
var errors = []; window.onerror = function(message) { errors.push(String(message)); };
var currentNode = {_id:'node//a'}, xxcurrentView = 19, userinfo = {lang:'en'}, messages=[];
var pluginHandler = {performance:{}, registerPluginTab: function(d) {
    if (!document.getElementById(d.tabId)) {
        document.getElementById('p19headers').innerHTML += '<span class="on" id="p19ph-'+d.tabId+'">'+d.tabTitle+'</span>';
        document.getElementById('p19pages').innerHTML += '<div id="'+d.tabId+'"></div>';
    }
}};
function sample(i) { return {timestamp:Date.now()-(99-i)*2500,cpu:45+20*Math.sin(i/8),memory:60+8*Math.sin(i/12),
    cpus:[20,40,60,80],logicalProcessors:4,total:17179869184,used:10307921510,free:6871947674}; }
var meshserver = {send:function(c) { messages.push(c); if(c.op==='subscribe') setTimeout(function(){
    pluginHandler.performance.receive(null,{nodeid:c.nodeid,status:'online',history:Array.from({length:100},function(_,i){return sample(i);})});
},10); }};
${exportsText}
pluginHandler.performance.onWebUIStartupEnd(); pluginHandler.performance.onDeviceRefreshEnd();
var checks=[];
function check(value,name) { if(!value) throw new Error(name); checks.push(name); }
function wait(n) { return new Promise(function(r){setTimeout(r,n);}); }
async function run() {
 await wait(600);
 var api=pluginHandler.performance, s=api.state;
 check(s.active && s.data.length===100,'visible tab subscribes and renders history');
 check(s.root.querySelectorAll('canvas').length===2 && s.root.querySelectorAll('.core').length===4,'charts and logical CPU tiles');
 check(s.cards.cpu.canvas.getContext('2d').getImageData(40,12,10,120).data.some(function(n){return n>0;}),'Canvas contains plotted pixels');
 s.root.querySelectorAll('button')[0].click(); check(s.paused && !s.active,'pause unsubscribes');
 s.root.querySelectorAll('button')[0].click(); await wait(30); check(!s.paused && s.active,'resume subscribes');
 var select=s.root.querySelector('select'); select.value='2'; select.dispatchEvent(new Event('change')); await wait(30);
 check(s.interval===2 && messages.filter(function(x){return x.op==='subscribe';}).at(-1).interval===2,'interval change sends subscription');
 s.root.querySelectorAll('button')[1].click(); check(s.data.length===0,'clear charts');
 document.getElementById('p19pages').innerHTML += '<div id="eventlog-fixture">EventLog fixture</div>';
 await wait(400); check(document.getElementById('meshPerformance').shadowRoot && document.getElementById('eventlog-fixture'),'recover after another plugin reparses tabs');
 document.getElementById('p19ph-meshPerformance').classList.remove('on'); await wait(400);
 check(!s.active,'unselected Performance tab does not collect even if its container remains visible');
 document.getElementById('p19ph-meshPerformance').classList.add('on'); await wait(400);
 xxcurrentView=12; await wait(400); check(!s.active,'leave device Plugins panel unsubscribes');
 xxcurrentView=19; await wait(400); check(s.active,'return to Performance subscribes');
 currentNode={_id:'node//b'}; await wait(400); check(s.node==='node//b' && s.active,'device switch changes subscription');
 api.receive(null,{nodeid:'node//a',status:'online',sample:sample(99)}); check(s.node==='node//b','late response from old node ignored');
 api.receive(null,{nodeid:'node//b',status:'denied'}); check(s.data.length===0 && s.statusEl.textContent==='Access denied','revocation clears data and displays denial');
 userinfo.lang='ru'; api.onWebUIStartupEnd(); api.onDeviceRefreshEnd(); await wait(400);
 check(api.state.pauseEl.textContent==='Пауза','Russian account language');
 check(api.state.mounted.hasAttribute('data-dark'),'MeshCentral night theme');
 check(errors.length===0,'no uncaught browser errors');
 document.getElementById('result').textContent=JSON.stringify({passed:checks,errors:errors});
}
run().catch(function(error){document.getElementById('result').textContent=JSON.stringify({failed:error.message,passed:checks,errors:errors});});
</script></body></html>`;
fs.mkdirSync('.research', { recursive: true });
fs.writeFileSync('.research/browser-fixture.html', html);
console.log('.research/browser-fixture.html');
