/**
 * The page players open from the invite link. Self-contained (no scripts,
 * fonts or images from anywhere else), works in any modern browser.
 */
export const GUEST_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Study Showdown</title>
<style>
:root{--bg:#080d20;--surface:#101a31;--text:#f2f5ff;--muted:#aab7d4;--focus:#74eefc;--violet:#c8a8ff;--coral:#ff879e;--good:#4ade80}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(900px 500px at 10% -10%,#2a1a5e,transparent 60%),radial-gradient(800px 500px at 110% 20%,#0f4a5e,transparent 60%),var(--bg);color:var(--text);font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:640px;margin:0 auto;padding:20px 16px 40px}
h1{font-size:28px;margin:8px 0 4px}.muted{color:var(--muted)}
.card{background:rgb(16 26 49/.9);border:1px solid rgb(116 238 252/.35);border-radius:20px;padding:20px;margin-top:16px;box-shadow:0 0 40px -14px var(--focus)}
input,button{font:inherit}input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgb(255 255 255/.2);background:rgb(255 255 255/.06);color:var(--text)}
button{cursor:pointer;border:0;border-radius:14px;padding:12px 16px;font-weight:700}
.primary{background:linear-gradient(90deg,#6d8bff,#a855f7);color:#fff;width:100%;margin-top:12px;box-shadow:0 0 20px -4px #a855f7}
.opt{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;margin-top:10px;background:rgb(255 255 255/.06);border:1px solid rgb(255 255 255/.15);color:var(--text);font-weight:500}
.opt b{display:inline-grid;place-items:center;min-width:26px;height:26px;border-radius:8px;background:rgb(255 255 255/.12)}
.opt.mine{border-color:var(--violet);background:rgb(200 168 255/.15)}.opt.right{border-color:var(--good);background:rgb(74 222 128/.15)}.opt.wrong{border-color:var(--coral);background:rgb(255 135 158/.15)}
.opt:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.bar{height:8px;border-radius:9px;background:rgb(255 255 255/.1);overflow:hidden;margin-top:12px}.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--focus),var(--violet),var(--coral))}
ol{padding-left:22px}li{margin:4px 0}.row{display:flex;justify-content:space-between;gap:12px}
.status{position:fixed;bottom:10px;left:50%;transform:translateX(-50%);background:#3b1d2a;color:#ffd2dc;padding:6px 12px;border-radius:99px;font-size:13px;display:none}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head>
<body><main id="app" aria-live="polite"></main><div class="status" id="status">Reconnecting…</div>
<script>
(function(){
var q=new URLSearchParams(location.search),k=q.get("k"),app=document.getElementById("app"),statusEl=document.getElementById("status");
var me=null;try{me=JSON.parse(sessionStorage.getItem("sd-"+k)||"null")}catch(e){}
var state=null,es=null,tick=null;
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function api(path,body){return fetch(path+"?k="+encodeURIComponent(k)+(me?"&p="+me.id+"&t="+me.token:""),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body||{})}).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.error||"Something went wrong");return d})})}
function joinView(err){app.innerHTML='<h1>Study Showdown</h1><p class="muted">Pick a nickname to join the quiz.</p><div class="card"><form id="f"><label for="n">Nickname</label><input id="n" maxlength="20" autocomplete="nickname" required style="margin-top:6px"><button class="primary">Join</button></form>'+(err?'<p style="color:var(--coral)">'+esc(err)+'</p>':'')+'</div>';
document.getElementById("n").focus();
document.getElementById("f").onsubmit=function(e){e.preventDefault();api("/join",{name:document.getElementById("n").value}).then(function(d){me=d;sessionStorage.setItem("sd-"+k,JSON.stringify(d));connect()}).catch(function(e){joinView(e.message)})}}
function connect(){if(es)es.close();es=new EventSource("/events?k="+encodeURIComponent(k)+"&p="+me.id+"&t="+me.token);
es.onmessage=function(e){statusEl.style.display="none";state=JSON.parse(e.data);state.got=Date.now();render()};
es.onerror=function(){statusEl.style.display="block"}}
function board(top){return top.length?'<ol>'+top.map(function(p){return'<li class="row"><span>'+esc(p.name)+'</span><b>'+p.score+'</b></li>'}).join("")+'</ol>':""}
function render(){clearInterval(tick);var s=state;if(!s)return;var head='<div class="row muted"><span>'+esc(s.title)+'</span><span>'+esc(s.you.name)+' · '+s.you.score+' pts</span></div>';
if(s.phase==="lobby"){app.innerHTML=head+'<div class="card"><h1>You\\'re in!</h1><p class="muted">Waiting for the host to start. '+s.players+' player'+(s.players===1?'':'s')+' here.</p>'+board(s.top)+'</div>';return}
if(s.phase==="final"){app.innerHTML=head+'<div class="card"><h1>Final scores</h1>'+board(s.top)+'<p class="muted">Thanks for playing. You can close this page.</p></div>';es&&es.close();return}
var qn=s.question,reveal=s.phase==="reveal";
var opts=qn.options.map(function(o,i){var c="opt"+(qn.yourChoice===i?" mine":"")+(reveal&&qn.correct===i?" right":"")+(reveal&&qn.yourChoice===i&&qn.correct!==i?" wrong":"");return'<button class="'+c+'" data-i="'+i+'"'+(qn.yourChoice!==null||reveal?' disabled':'')+'><b>'+(i+1)+'</b><span>'+esc(o)+'</span></button>'}).join("");
app.innerHTML=head+'<div class="card"><div class="muted">Question '+(s.index+1)+' of '+s.total+'</div><h1 style="font-size:22px">'+esc(qn.prompt)+'</h1>'+(reveal?'':'<div class="bar"><i id="t"></i></div>')+opts+(reveal?'<p>'+(qn.yourChoice===qn.correct?'✅ Correct!':qn.yourChoice===null?'⏱ No answer this time.':'❌ Not this time.')+'</p>'+board(s.top):(qn.yourChoice!==null?'<p class="muted">Answer locked in. Waiting for the others…</p>':''))+'</div>';
Array.prototype.forEach.call(app.querySelectorAll(".opt"),function(b){b.onclick=function(){var i=Number(b.dataset.i);api("/answer",{n:qn.n,choice:i}).then(function(){qn.yourChoice=i;render()}).catch(function(e){alert(e.message)})}});
if(!reveal){var t=document.getElementById("t");tick=setInterval(function(){var left=Math.max(0,qn.msLeft-(Date.now()-s.got));t.style.width=(left/200)+"%"},100)}}
document.addEventListener("keydown",function(e){var n=Number(e.key);var b=app.querySelector('.opt[data-i="'+(n-1)+'"]');if(b&&!b.disabled)b.click()});
if(me)connect();else joinView();
})();
</script></body></html>`;
