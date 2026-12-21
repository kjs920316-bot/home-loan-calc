import type { AdminSummary } from "./statsSummary";

/**
 * 관리자 화면(HTML 한 장). 페이지 자체엔 숫자가 없고, 비밀번호를 넣어야 서버가 자료를 준다.
 * demo를 넘기면 비밀번호 없이 그 자료로 그린다(로컬 미리보기용).
 */
export function adminPageHtml(demo?: AdminSummary): string {
  const demoJson = demo ? JSON.stringify(demo).replace(/</g, "\\u003c") : "null";
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>매매진단 플러스 운영 현황</title>
<style>
:root{color-scheme:light;--page:#f5f6f8;--s:#fff;--t:#191919;--t2:#666;--line:#e4e6ea;--series:#257de0;--track:#cce3fd;--good:#0aac23;--warning:#fbb315;--critical:#dc3c3d}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--page:#111;--s:#191919;--t:#efefef;--t2:#9c9c9c;--line:#333;--series:#338ced;--track:#0f3260}}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--page);color:var(--t);font:15px/1.5 system-ui,"Malgun Gothic",sans-serif}
main{max-width:1000px;margin:0 auto;padding:20px 16px 48px}
header{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;justify-content:space-between}
h1{font-size:20px;margin:0}h2{font-size:15px;margin:28px 0 10px}
.muted{color:var(--t2);font-size:13px}.card{background:var(--s);border:1px solid var(--line);border-radius:12px;padding:16px;min-width:0}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}
.two{grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}.small{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.big{font-size:26px;font-weight:650;line-height:1.25}.big small{font-size:14px;font-weight:400;color:var(--t2)}
.meter{height:8px;border-radius:4px;background:var(--track);margin:10px 0 8px;overflow:hidden}.meter i{display:block;height:100%;border-radius:0 4px 4px 0;background:var(--series)}
.st b{display:inline-flex;width:17px;height:17px;border-radius:50%;align-items:center;justify-content:center;font-size:11px;margin-right:6px;color:#fff}
.good b{background:var(--good)}.warning b{background:var(--warning);color:#191919}.critical b{background:var(--critical)}
.alerts{margin-top:14px;display:grid;gap:6px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--t2);font-weight:500;font-size:13px;white-space:nowrap}tr:last-child td{border-bottom:0}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td.w{white-space:nowrap}td.s{min-width:150px}
.scroll{overflow-x:auto}button{font:inherit;border:1px solid var(--line);background:var(--s);color:var(--t);border-radius:8px;padding:7px 12px;cursor:pointer}
input{font:inherit;padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--s);color:var(--t);width:100%;margin:10px 0}
svg{display:block;width:100%;height:auto}svg text{fill:var(--t2);font-size:11px}.hit{fill:transparent}.hit:hover+.bar,.hit:focus+.bar{opacity:.75}.hit:focus{outline:none;stroke:var(--t2)}
#tip{position:fixed;pointer-events:none;background:var(--t);color:var(--s);padding:6px 9px;border-radius:6px;font-size:13px;z-index:9}
.demo{background:var(--warning);color:#191919;padding:8px 12px;border-radius:8px;margin-bottom:14px;font-size:14px}
details{margin-top:10px}summary{cursor:pointer;color:var(--t2);font-size:13px;margin-bottom:8px}
</style></head><body><main>
<div class="demo" id="demo" hidden>미리보기입니다. 숫자는 화면 확인용 예시이고 실제 값이 아닙니다.</div>
<header><h1>매매진단 플러스 운영 현황</h1><div><span class="muted" id="asof"></span> <button id="mail" hidden>시험 메일 보내기</button> <button id="reload" hidden>새로고침</button></div></header>
<form id="login" class="card" style="max-width:380px;margin:60px auto" hidden><b>관리자 비밀번호</b><input id="pw" type="password" autocomplete="current-password" aria-label="관리자 비밀번호" required><button>열기</button><p class="muted" id="msg" role="alert"></p></form>
<div id="app" hidden></div></main><div id="tip" hidden></div>
<script>
const DEMO=${demoJson};
const $=(i)=>document.getElementById(i);
const esc=(s)=>String(s??"").replace(/[&<>"']/g,(c)=>"&#"+c.charCodeAt(0)+";");
const n=(v)=>Number(v).toLocaleString("ko-KR");
const when=(t)=>t?new Date(t).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}):"-";
const ICON={good:"✓",warning:"!",critical:"×"};
const st=(l,t)=>'<span class="st '+l+'"><b aria-hidden="true">'+ICON[l]+'</b></span>'+esc(t);
const KIND={report:"리포트",rtms:"실거래가 갱신",index:"단지 색인 갱신",kapt:"세대수 갱신",gemini:"Gemini",kakaoTest:"카카오 시험"};
const dur=(ms)=>ms>=60000?Math.floor(ms/60000)+"분 "+Math.round(ms%60000/1000)+"초":(ms/1000).toFixed(1)+"초";
function chart(rows,key,unit){
  const W=460,H=190,L=42,B=24,T=18,max=Math.max(1,...rows.map((r)=>r[key]??0));
  const p=Math.pow(10,Math.floor(Math.log10(max))),top=Math.max([1,2,4,6,8,10].map((x)=>x*p).find((x)=>x>=max),2);
  const bw=(W-L)/rows.length,y=(v)=>T+(H-T-B)*(1-v/top);let s="";
  for(const g of [0,top/2,top])s+='<line x1="'+L+'" x2="'+W+'" y1="'+y(g)+'" y2="'+y(g)+'" stroke="var(--line)"/><text x="'+(L-6)+'" y="'+(y(g)+4)+'" text-anchor="end">'+n(g)+"</text>";
  rows.forEach((r,i)=>{
    const v=r[key],x=L+i*bw,w=Math.min(22,bw-6),bx=x+(bw-w)/2,h=v?y(0)-y(v):0,q=Math.min(4,h),md=r.day.slice(5).replace("-","/");
    const tip=md+" · "+(v===null?"기록 없음":n(v)+unit);
    s+='<rect class="hit" tabindex="0" x="'+x+'" y="'+T+'" width="'+bw+'" height="'+(H-T-B)+'" data-tip="'+tip+'" aria-label="'+tip+'"/>';
    if(h)s+='<path class="bar" pointer-events="none" fill="var(--series)" d="M'+bx+","+y(0)+"v"+(-(h-q))+"q0,"+(-q)+" "+q+","+(-q)+"h"+(w-2*q)+"q"+q+",0 "+q+","+q+"v"+(h-q)+'z"/>';
    if(v===null)s+='<text x="'+(x+bw/2)+'" y="'+(y(0)-5)+'" text-anchor="middle" pointer-events="none">–</text>';
    if(i===rows.length-1&&v!==null)s+='<text x="'+(x+bw/2)+'" y="'+(y(v)-5)+'" text-anchor="middle" pointer-events="none" style="fill:var(--t);font-weight:600">'+n(v)+"</text>";
    if((rows.length-1-i)%3===0)s+='<text x="'+(x+bw/2)+'" y="'+(H-7)+'" text-anchor="middle">'+md+"</text>";
  });
  return '<svg viewBox="0 0 '+W+" "+H+'" role="group" aria-label="최근 14일 막대그래프">'+s+"</svg>";
}
function quotaCard(q,left){
  return '<div class="card"><div>'+st(q.level,q.label)+'</div><div class="big">'+n(q.remaining)+'<small> 회 남음</small></div>'
    +'<div class="meter" role="meter" aria-label="'+esc(q.label)+' 사용률" aria-valuenow="'+q.percent+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+Math.min(100,q.percent)+'%"></i></div>'
    +'<div class="muted">'+n(q.used)+" / "+n(q.limit)+"회 사용 ("+q.percent+"%)"+(q.key==="kakao"?"<br>리포트 최소 "+n(left)+"건 더 가능(건당 최대 30회)":"")+"</div></div>";
}
function freshRow(f){
  const run=f.lastRun?(f.lastRun.ok?"성공":"실패")+" · "+dur(f.lastRun.ms)+'<div class="muted">'+esc(f.lastRun.ok?f.lastRun.note:f.lastRun.err)+"</div>":'<span class="muted">아직 기록 없음</span>';
  return '<tr><td class="w">'+esc(f.label)+'</td><td class="s">'+st(f.level,f.statusText)+'</td><td class="w">'+when(f.updatedAt)+'</td><td class="w">'+esc(f.schedule)+"</td><td>"+run+"</td></tr>";
}
const tile=(a,b,c)=>'<div class="card"><div class="muted">'+a+'</div><div class="big">'+b+'</div><div class="muted">'+c+"</div></div>";
function draw(d){
  $("login").hidden=true;$("app").hidden=false;$("reload").hidden=$("mail").hidden=!!DEMO;$("asof").textContent=when(d.generatedAt)+" 기준 (한국시간)";
  const t=d.todayStats;
  let h='<div class="alerts card">'+(d.alerts.length?d.alerts.map((a)=>"<div>"+st(a.level,a.text)+"</div>").join(""):"<div>"+st("good","지금 확인할 문제가 없습니다")+"</div>")+"</div>";
  h+='<h2>오늘 남은 무료 호출</h2><div class="grid">'+d.quotas.map((q)=>quotaCard(q,d.reportsLeft)).join("")+"</div>";
  h+='<h2>자료 갱신 상태</h2><div class="card scroll"><table><thead><tr><th>자료</th><th>상태</th><th>마지막 갱신</th><th>예정</th><th>마지막 실행</th></tr></thead><tbody>'+d.freshness.map(freshRow).join("")+"</tbody></table></div>";
  h+='<h2>오늘 리포트</h2><div class="grid small">'
    +tile("생성",n(t.reports)+"<small> 건</small>","실패 "+n(t.failedReports)+"건")
    +tile("평균 소요",t.avgSeconds===null?"-":t.avgSeconds+"<small> 초</small>","통근 조회 포함")
    +tile("결과 5곳 미만",n(t.fewResults)+"<small> 건</small>","조건에 맞는 단지가 적음")
    +tile("Gemini",n(t.geminiCalls)+"<small> 회</small>",n(t.geminiTokens)+" 토큰")+"</div>";
  h+='<h2>최근 14일</h2><div class="grid two"><div class="card"><div>하루 리포트 생성(건)</div>'+chart(d.daily,"reports","건")+'</div><div class="card"><div>하루 카카오 통근 조회(회)</div>'+chart(d.daily,"kakao","회")+"</div></div>";
  h+='<details><summary>표로 보기</summary><div class="card scroll"><table><thead><tr><th>날짜</th><th class="n">리포트</th><th class="n">카카오</th><th class="n">실패한 작업</th></tr></thead><tbody>'
    +[...d.daily].reverse().map((r)=>"<tr><td>"+r.day+"</td>"+[r.reports,r.kakao,r.fails].map((v)=>'<td class="n">'+(v===null?"기록 없음":n(v))+"</td>").join("")+"</tr>").join("")+"</tbody></table></div></details>";
  h+='<h2>최근 실패</h2><div class="card scroll">'+(d.failures.length?"<table><thead><tr><th>시각</th><th>작업</th><th>내용</th></tr></thead><tbody>"
    +d.failures.map((f)=>'<tr><td class="w">'+when(f.t)+'</td><td class="w">'+esc(KIND[f.kind]||f.kind)+"</td><td>"+esc(f.err)+"</td></tr>").join("")+"</tbody></table>":'<span class="muted">최근 14일 실패가 없습니다.</span>')+"</div>";
  h+='<p class="muted">'+(d.recordingSince?"표시 중인 첫 기록: "+when(d.recordingSince)+". ":"아직 기록이 없습니다. ")+"남은 횟수는 우리 서버가 센 값으로 계산합니다. 내 컴퓨터에서 직접 돌린 호출은 포함되지 않아 실제 잔여량은 더 적을 수 있습니다. 역 이름 검색은 한도가 따로라서(하루 10만 회) 세지 않습니다.</p>";
  $("app").innerHTML=h;
}
const tip=$("tip");
const show=(e)=>{
  const x=e.target.dataset&&e.target.dataset.tip;if(!x){tip.hidden=true;return}
  const b=e.target.getBoundingClientRect();tip.textContent=x;tip.hidden=false;
  tip.style.left=Math.max(4,Math.min(innerWidth-tip.offsetWidth-4,b.left+b.width/2-tip.offsetWidth/2))+"px";tip.style.top=Math.max(4,b.top-30)+"px";
};
document.addEventListener("pointerover",show);document.addEventListener("focusin",show);
async function load(){
  const k=sessionStorage.getItem("adminKey");if(!k){$("login").hidden=false;return}
  $("reload").disabled=true;
  try{
    const r=await fetch(location.href,{method:"POST",body:"load",headers:{"x-admin-key":encodeURIComponent(k)}});
    if(r.status===401){sessionStorage.removeItem("adminKey");$("app").hidden=true;$("login").hidden=false;$("msg").textContent="비밀번호가 맞지 않습니다.";return}
    if(r.status===503){sessionStorage.removeItem("adminKey");$("app").hidden=true;$("login").hidden=false;$("msg").textContent="등록된 비밀번호가 16자보다 짧아 열 수 없습니다. 16자 이상으로 다시 등록한 뒤 배포해야 합니다.";return}
    if(!r.ok)throw new Error(r.status);
    draw(await r.json());
  }catch(e){
    if($("app").hidden){$("login").hidden=false;$("msg").textContent="불러오지 못했습니다. 잠시 후 다시 시도해 주세요."}
    else $("asof").textContent="새로고침 실패 — 이전 숫자입니다";
  }finally{$("reload").disabled=false}
}
$("login").addEventListener("submit",(e)=>{e.preventDefault();sessionStorage.setItem("adminKey",$("pw").value);$("pw").value="";$("msg").textContent="";load()});
$("reload").addEventListener("click",load);
$("mail").addEventListener("click",async()=>{
  const b=$("mail");b.disabled=true;b.textContent="보내는 중…";
  try{
    const r=await fetch(location.href,{method:"POST",body:"testmail",headers:{"x-action":"testmail","x-admin-key":encodeURIComponent(sessionStorage.getItem("adminKey")||"")}});
    const j=await r.json();b.textContent=j.sent?"보냈습니다. 메일함을 확인하세요":"실패 (코드 "+j.code+")";
  }catch(e){b.textContent="실패 — 다시 시도해 주세요"}
  b.disabled=false;
});
if(DEMO){$("demo").hidden=false;draw(DEMO)}else load();
</script></body></html>`;
}
