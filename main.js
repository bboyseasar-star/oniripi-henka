// main.js ── 変化の割合マスター
'use strict';

/* ===== 採点（DOM に触らない。回帰テストからも呼ぶ） =====
   採点は GRADER-CORE（grader-core.js）に任せる。正解は文字列（q.ansLatex）で持ち、小数の誤差で比べない。
   戻り値は GraderCore の結果 {status, reason, …} に、画面に出すアプリ側の一言 note を足したもの。 */
// Lv.6：その問題の単位（q.units）を付けた答えは○。別の単位を付けたら×＋一言。
// 長い単位を先に並べる（km より先に m を試すと「5k」が残って読めなくなる）。
var HENKA_UNIT_VARIANTS = {
  'L': ['L'],
  'cm': ['cm'],
  'km': ['km'],
  '%': ['\\%', '%'],
  // MathLive で「°」を打つと {}^{\degree} や ^{\degree} になる。{}^ の形を先に試す（後ろだけ外すと「{}」が残って読めない）
  '℃': ['{}^{\\degree}\\mathrm{C}', '{}^{\\degree}C', '{}^{\\circ}\\mathrm{C}', '{}^{\\circ}C', '{}^{\\degree}', '{}^{\\circ}',
    '^{\\degree}\\mathrm{C}', '^{\\degree}C', '^\\degree C', '^{\\degree}', '^\\degree', '度',
    '℃', '^{\\circ}\\mathrm{C}', '^{\\circ}\\text{C}', '^{\\circ}C', '^\\circ C', '^\\circ{C}', '^\\circ', '^{\\circ}', '\\degree\\mathrm{C}', '\\degree C', '\\degree{C}', '\\degree', '°C', '°']
};
var HENKA_OTHER_UNITS = ['km', 'cm', 'mm', 'mL', 'dL', 'kg', 'm', 'L', 'g', '\\%', '%', '℃', '°C', '°', '分', '時間', '秒', '円', '個', '度'];
// （「度」は水温の問題では q.units の側で先に○になる。ここに残すのは、ほかの問題で「単位がちがう」と言うため）
// 小文字のエル（3l・3ℓ）。○にはせず、L で書くよう一言を出す
var HENKA_LOWER_L = ['\\ell', 'ℓ', 'l'];
function henkaUnits(units){
  var out = [];
  (units || []).forEach(function(u){ (HENKA_UNIT_VARIANTS[u] || [u]).forEach(function(v){ out.push(v); }); });
  return out;
}
// 入力に小数点があるか（全角の「．」も小数点として数える）
function henkaHasDecimal(raw){
  var n = GraderCore.normalize(raw);
  return !!(n && n.s && n.s.indexOf('.') >= 0);
}
// 正解が有限小数で書けるか（分母が 2 と 5 だけ）
function henkaTerminates(ans){
  var s = String(ans), m = s.match(/\\d?frac\{(\d+)\}\{(\d+)\}/) || s.match(/(\d+)\/(\d+)/);
  var d = m ? parseInt(m[2], 10) : 1;
  while (d % 2 === 0) d /= 2;
  while (d % 5 === 0) d /= 5;
  return d === 1;
}
function gradeAnswer(q, raws){
  var raw = raws && raws.length ? raws[0] : '';
  var r;
  if (q.units && q.units.length){
    r = GraderCore.gradeNumber(raw, q.ansLatex, { units: henkaUnits(q.units) });
    if (r.status !== 'correct' && r.status !== 'empty'){
      var other = GraderCore.gradeNumber(raw, q.ansLatex, { units: HENKA_OTHER_UNITS });
      var plain = GraderCore.gradeNumber(raw, q.ansLatex);
      if (other.status === 'correct' && plain.status !== 'correct') r = { status: 'wrong', reason: 'wrongUnit' };
      if (q.units.indexOf('L') >= 0 && plain.status !== 'correct'
          && GraderCore.gradeNumber(raw, q.ansLatex, { units: HENKA_LOWER_L }).status === 'correct') r = { status: 'wrong', reason: 'lowerL' };
    }
  } else {
    r = GraderCore.gradeNumber(raw, q.ansLatex);
  }
  r.note = henkaNote(r, raw, q.ansLatex);
  return r;
}
// GraderCore の一言が無いときに足す、アプリ側の一言（未約分・符号2つは決定どおり何も出さない）
function henkaNote(r, raw, ans){
  if (r.reason === 'expression') return '計算を最後までして、1つの数で答えよう';
  if (r.reason === 'wrongUnit') return '単位がちがいます。単位は付けなくてよいよ';
  if (r.reason === 'lowerL') return '単位はL（大文字）で書こう。単位は付けなくてもよいよ';
  if (r.reason === 'unknownLetter' || r.reason === 'hasLetter') return '文字を使わずに、数だけで答えよう';
  if (r.status === 'wrong' && r.reason === 'value' && henkaHasDecimal(raw) && !henkaTerminates(ans)) return '割り切れない数は分数で答えよう';
  return '';
}
// 採点せずに書き直してもらう入力（空欄・空の枠）
function henkaNeedsRewrite(r){ return r.reason === 'empty' || r.reason === 'emptySlot'; }

/* ===== 仮想キーボード（タッチ端末） =====
   仮想キーボードの ⏎ は keydown を出さず、欄に beforeinput（inputType 'insertLineBreak'）を出す（MathLive 0.98.4 で確認）。
   キーボードの Enter は keydown で受けて既定の動作を止めるので beforeinput は出ないが、念のため直前に Enter の keydown が
   あったときは何もしない（二重に採点しない）。 */
function onVirtualEnter(field, fn){
  if(!field) return;
  var lastKeyEnter = 0;
  field.addEventListener('keydown', function(e){ if(e.key === 'Enter') lastKeyEnter = Date.now(); }, { capture: true });
  field.addEventListener('beforeinput', function(e){
    if(e.inputType !== 'insertLineBreak') return;
    e.preventDefault();
    if(Date.now() - lastKeyEnter < 500) return;
    fn(e);
  });
}
// 締め切ったら仮想キーボードを閉じる（「次へ」を隠さないように）。
// 出ていたときだけ欄からフォーカスを外す（キーボード付きの端末では、そのまま Enter で次へ進めるように）
function closeVirtualKeyboard(fields){
  var vk = window.mathVirtualKeyboard, wasVisible = false;
  try{ wasVisible = !!(vk && vk.visible); if(vk && vk.hide) vk.hide(); }catch(e){ /* 何もしない */ }
  if(wasVisible) (fields || []).forEach(function(f){ try{ if(f && f.blur) f.blur(); }catch(e){ /* 何もしない */ } });
}

(function(){

/* ===== localStorage（フォールバック付き） ===== */
const STORE_KEY = 'oniripi_henka_v1';
const mem = {};
const store = {
  get(k){ try{ return localStorage.getItem(k); }catch(e){ return mem[k]??null; } },
  set(k,v){ try{ localStorage.setItem(k,v); }catch(e){ mem[k]=v; } },
  del(k){ try{ localStorage.removeItem(k); }catch(e){ delete mem[k]; } }
};
function loadData(){ try{ return JSON.parse(store.get(STORE_KEY))||{high:0,history:[]}; }catch(e){ return {high:0,history:[]}; } }
function saveData(d){ store.set(STORE_KEY, JSON.stringify(d)); }

/* ===== 状態 ===== */
let level=1, session=[], idx=0, score=0, hintStep=0, locked=false, busy=false, results=[];
// 「決定」の連打で、同じ位置に出る「次へ」まで押してしまわないよう、採点直後は少しだけ押せなくする
const NEXT_GUARD_MS=400;
let nextGuardUntil=0;
const QN = 5;

/* ===== DOM ===== */
const $ = id=>document.getElementById(id);
const screens = { start:$('screen-start'), quiz:$('screen-quiz'), result:$('screen-result') };
function show(name){ Object.values(screens).forEach(s=>s.classList.remove('active')); screens[name].classList.add('active'); }
function typeset(el){ if(window.MathJax&&MathJax.typesetPromise) MathJax.typesetPromise(el?[el]:undefined).catch(()=>{}); }

/* ===== レベル選択 ===== */
document.querySelectorAll('.level-btn').forEach(btn=>{
  btn.onclick=()=>{
    document.querySelectorAll('.level-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active'); level=+btn.dataset.level;
  };
});

/* ===== 履歴・ハイスコア表示 ===== */
function renderHome(){
  const d=loadData();
  $('high-score').textContent = d.high||0;
  const list=$('history-list');
  if(!d.history||!d.history.length){ list.innerHTML='<p class="no-history">まだ記録がないよ！</p>'; return; }
  list.innerHTML = d.history.slice(-20).reverse().map(h=>{
    const pass = h.score>=Math.ceil(h.total*0.8);
    return `<div class="history-item"><span>${h.date} <small>Lv.${h.level}</small></span>
      <span class="${pass?'pass':'fail'}">${h.score}/${h.total} ${pass?'合格':' '}</span></div>`;
  }).join('');
}

/* ===== ヘルパーキー（MathLive） ===== */
const mf = ()=>$('answer-field');
document.querySelector('.helper-keys').addEventListener('click',e=>{
  const b=e.target.closest('.hkey'); if(!b||locked||busy) return;
  const f=mf();
  if(b.dataset.cmd==='frac'){ try{ f.executeCommand(['insert','\\frac{#0}{#?}']); }catch(_){ try{ f.insert('\\frac{#0}{#?}'); }catch(__){} } }
  else if(b.dataset.cmd==='minus'){ try{ f.insert('-'); }catch(_){} }
  else if(b.dataset.cmd==='clear'){ f.value=''; }
  f.focus();
});
// 入力欄の設定は欄ごとに1回だけ（問題ごとに呼ぶと Enter の処理が重なり、二重採点になる）。
// 値の書き換え（全角→半角など）はしない。全角は採点のときに GraderCore がそろえる。
let fieldReady=false;
function setupField(){
  if(fieldReady||!mf()||!window.GraderCore) return;
  fieldReady=true;
  const onEnter=e=>{
    if(e&&e.repeat) return;               // 押しっぱなしで次々に進まない
    if(busy) return;                      // 確認の画面が出ている間は何もしない
    if(locked){ if(!$('next-btn').classList.contains('hidden')) $('next-btn').click(); }
    else submit();
  };
  GraderCore.setupMathField(mf(),{ onEnter });
  onVirtualEnter(mf(), onEnter);          // 仮想キーボードの ⏎
  // タッチ端末で入力できるよう、仮想キーボードは auto にしておく（MathLive 0.98 の欄は OS のキーボードが出ない）。
  // 部品の版が古くても auto になるよう、ここでも指定する（キーボード付きの端末では出ない）
  mf().setAttribute('math-virtual-keyboard-policy','auto');
  try{ mf().mathVirtualKeyboardPolicy='auto'; }catch(e){}
}

/* ===== ゲーム進行 ===== */
function startGame(reuse){
  if(!reuse) session = generateSession(level, QN);
  idx=0; score=0; results=[];
  $('level-tag').textContent='Lv.'+level;
  show('quiz'); loadQuestion();
}
function loadQuestion(){
  locked=false; hintStep=0; clearFlash();
  const q=session[idx];
  $('q-counter').textContent=`Q ${idx+1} / ${session.length}`;
  $('progress-fill').style.width = (idx/session.length*100)+'%';
  $('score-display').textContent=score+'点';
  const questionCard=$('question-label').closest('.question-card');
  questionCard.classList.toggle('context-mode',Boolean(q.context));
  if(q.context){
    $('question-label').innerHTML=`<span class="context-kicker">状況</span><span>${q.context}</span>`;
    $('question-display').innerHTML=q.display;
    $('question-extra').innerHTML=`<p class="context-question"><span class="context-kicker">問い</span><span>${q.label}</span></p>${q.extra||''}`;
  }else{
    $('question-label').innerHTML=q.label;
    $('question-display').innerHTML=q.display;
    $('question-extra').innerHTML=q.extra||'';
  }
  $('feedback-box').className='feedback-box hidden';
  resetHints();
  $('hint-btn').classList.remove('hidden');
  $('hint-btn').textContent='💡 ヒント';
  $('hint-btn').disabled=false;
  $('submit-btn').classList.remove('hidden');
  $('submit-btn').disabled=false;
  $('next-btn').classList.add('hidden');
  const f=mf(); f.value=''; setTimeout(()=>{ try{f.focus();}catch(_){} },50);
  setTimeout(()=>{ try{ if(window.clearMemo) window.clearMemo(); }catch(_){} },80);
  typeset(screens.quiz);
}

function getLatex(){ const f=mf(); return f.getValue ? f.getValue('latex') : f.value; }
function submit(){
  if(locked||busy) return;
  const q=session[idx];
  const userLatex = getLatex();
  const r = gradeAnswer(q, [userLatex]);
  // 空欄・空の枠は採点せず、書き直してもらう（この問題は締め切らない）
  if(henkaNeedsRewrite(r)){ flashNote(r.reason==='emptySlot'||GraderCore.hasEmptySlot(userLatex)?'空いている枠（□）があるよ。うめてから決定してね':'答えを入力してね！'); return; }
  finishQuestion(r, userLatex);
}
let noteTimer;
function flashNote(msg){
  const note=document.querySelector('.input-note');
  // 元の案内は innerHTML ごと戻す（数式の表示が文字に化けないように）
  if(note.dataset.orig===undefined) note.dataset.orig=note.innerHTML;
  note.textContent=msg; note.style.color='var(--ng)';
  clearTimeout(noteTimer);
  noteTimer=setTimeout(clearFlash,2200);
}
// 一時的な注意を消して、元の案内に戻す（採点したとき・次の問題へ進んだときも）
function clearFlash(){
  clearTimeout(noteTimer);
  const note=document.querySelector('.input-note');
  if(note&&note.dataset.orig!==undefined){ note.innerHTML=note.dataset.orig; note.style.color=''; delete note.dataset.orig; }
}

// r: gradeAnswer の結果（ギブアップは {status:'wrong', reason:'giveUp'}）
function finishQuestion(r, userLatex, gaveUp){
  locked=true;
  closeVirtualKeyboard([mf()]);
  nextGuardUntil=Date.now()+NEXT_GUARD_MS;
  clearFlash();
  const q=session[idx];
  const ok = r.status==='correct';
  const tri = r.status==='negDenominator';   // △（0点）。×と同じ流れで締め切り、復習リストへ
  if(ok) score+=20;
  $('score-display').textContent=score+'点';
  const shown = hasInput(userLatex) ? userLatex : null;   // ギブアップでも、書いていた答えは見せる
  results.push({ q, userLatex: shown, ok, mark: GraderCore.mark(r) });
  const fb=$('feedback-box');
  fb.className='feedback-box '+(ok?'ok':tri?'tri':'ng');
  const msg = gaveUp ? '' : (r.note || GraderCore.message(r));
  if(ok){
    fb.innerHTML=`<div class="fb-row" style="font-weight:700;font-size:2.2vh">⭕ 正解！</div>`;
  }else{
    const head = gaveUp ? '🏳️ ギブアップ' : tri ? '△ おしい！（0点）' : '❌ 不正解';
    const rule = ruleNote(q);
    fb.innerHTML=`<div class="fb-row" style="font-weight:700;font-size:2.2vh">${head}</div>
      ${msg?`<div class="fb-row fb-msg">${escapeHtml(msg)}</div>`:''}
      <div class="fb-row"><span class="fb-label">あなたの解答：</span> ${shown?`\\(${texOf(shown)}\\)`:'（なし）'}</div>
      <div class="fb-row"><span class="fb-label">正しい答え：</span> \\(${q.ansLatex}\\)</div>
      <div class="fb-row"><span class="fb-label">解き方：</span> ${q.solution}${rule?`<br><small>${rule}</small>`:''}</div>`;
  }
  fb.classList.remove('hidden');
  $('submit-btn').classList.add('hidden');
  $('hint-btn').classList.add('hidden');
  $('next-btn').classList.remove('hidden');
  typeset(fb);
  if(ok) try{ confetti({particleCount:60,spread:55,origin:{y:.7}}); }catch(_){}
}
function hasInput(s){ return !!s && !GraderCore.isBlank(s); }
// 生徒の入力（MathLive の LaTeX）を MathJax で表示できる形にする。生の LaTeX を文字のまま見せない
function texOf(s){
  return escapeHtml(String(s)
    // 全角の数字・記号は半角にそろえて見せる（「１．５」が「1、5」のように崩れないように）
    .replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/　/g,' ')
    .replace(/[−ーｰ]/g,'-')
    .replace(/\\dfrac/g,'\\frac').replace(/\\mleft/g,'\\left').replace(/\\mright/g,'\\right')
    .replace(/\\placeholder(?![A-Za-z])\s*(?:\[[^\]]*\])?\s*(?:\{[^{}]*\})?/g,'\\square')
    // キーボードで打った <= >= や \le \ge・≤ ≥ は、正しい答えと同じ ≦ ≧ で見せる
    .replace(/<=|=</g,'\\leqq ').replace(/>=|=>/g,'\\geqq ')
    .replace(/\\leq?(?![A-Za-z])/g,'\\leqq').replace(/\\geq?(?![A-Za-z])/g,'\\geqq')
    .replace(/\u2264/g,'\\leqq ').replace(/\u2265/g,'\\geqq ')
    // % は MathJax ではコメントの記号なので、\% にして消えないようにする
    .replace(/(^|[^\\])%/g,'$1\\%')
    // スラッシュの分数（MathLive で「-4/2」と打ったまま）も縦の分数で見せる
    .replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g,'\\frac{$1}{$2}')
    // MathJax が知らない \degree は ^{\circ} にする
    .replace(/\{\}\^\{?\\degree\}?/g,'^{\\circ}').replace(/\^\{?\\degree\}?/g,'^{\\circ}').replace(/\\degree(?![A-Za-z])/g,'^{\\circ}'));
}
function escapeHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
// 答えが分数の問題では、約束ごとをヒント・解説に出しておく（×の画面では未約分の理由を言わない決定のため）
function ruleNote(q){
  return /frac|\//.test(String(q.ansLatex)) ? '※分数は約分して書こう。割り切れない数は分数で答えよう。' : '';
}

/* ヒント（積み重ね式・最後＝答え→ギブアップ確定・右カラム固定） */
const HINT_PLACEHOLDER='<div class="hint-placeholder">💡 ヒントを押すと、ここに順番に出るよ</div>';
function resetHints(){
  const box=$('hint-text');
  // 右カラムは最初から表示（空でもプレースホルダーで埋める）
  box.className='hint-text';
  box.innerHTML=HINT_PLACEHOLDER;
}
function appendHint(html,stepNo,isAnswer){
  const box=$('hint-text');
  box.classList.remove('hidden');
  // 最初のヒントが出たらプレースホルダーを消す
  const ph=box.querySelector('.hint-placeholder');
  if(ph) ph.remove();
  const block=document.createElement('div');
  block.className='hint-step'+(isAnswer?' hint-step--answer':'');
  const label=isAnswer?'答え':('ステップ'+stepNo);
  block.innerHTML='<span class="hint-step-no">'+label+'</span>'
    +'<span class="hint-step-body">'+html+'</span>';
  box.appendChild(block);
  typeset(box);
  box.scrollTop=box.scrollHeight;
}
$('hint-btn').onclick=async()=>{
  if(locked||busy) return;
  const q=session[idx];
  const last = hintStep>=q.hints.length-1;
  if(last){
    busy=true;
    let yes=false;
    try{ yes=await showConfirm({title:'答えを見る？',message:'次のヒントは答えだよ！見ると不正解（ギブアップ）になります。',okText:'見る',danger:true}); }
    finally{ busy=false; }
    if(!yes||locked) return;
    const rule=ruleNote(q);
    appendHint(q.hints[q.hints.length-1]+(rule?`<br><small>${rule}</small>`:''), hintStep+1, true);
    finishQuestion({status:'wrong',reason:'giveUp'}, getLatex(), true);
    return;
  }
  appendHint(q.hints[hintStep], hintStep+1, false);
  hintStep++;
  if(hintStep>=q.hints.length-1) $('hint-btn').textContent='⚠️ 答えを見る';
};

$('next-btn').onclick=e=>{
  // 指・マウスで押したときだけ止める（Enter から呼ぶ click() は止めない）
  if(e&&e.isTrusted&&Date.now()<nextGuardUntil) return;
  idx++;
  if(idx>=session.length) showResult();
  else loadQuestion();
};

/* ===== 結果 ===== */
function showResult(){
  $('progress-fill').style.width='100%';
  show('result');
  const total=session.length, max=total*20;
  $('result-score').textContent=`${score} / ${max} 点`;
  const pass = score>=Math.ceil(max*0.8);
  const msgs = pass
    ? ['🏆 おにリピ クリア！','🔥 完ぺき！キミは変化の割合マスター！','⭐ すごい！この調子！']
    : ['📘 もう一回チャレンジ！','💪 おしい！復習しよう','🌱 まちがいは成長のチャンス'];
  $('result-badge').textContent=pick(msgs);
  if(pass) try{ burst(); }catch(_){}
  // 履歴保存
  const d=loadData();
  d.high=Math.max(d.high||0, score);
  d.history=d.history||[];
  d.history.push({ date:new Date().toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}), score, total:max, level });
  if(d.history.length>50) d.history=d.history.slice(-50);
  saveData(d);
  // 振り返り
  const wrong = results.filter(r=>!r.ok);
  $('review-wrong-btn').classList.toggle('hidden', wrong.length===0);
  $('review-list').innerHTML = results.map((r,i)=>{
    const icon = r.ok?'⭕':r.mark==='△'?'△':'❌';
    return `<div class="review-item ${r.ok?'ok':r.mark==='△'?'tri':'ng'}">
      <div class="ri-q">${icon} 第${i+1}問　${r.q.label} ${r.q.display?('　\\('+stripWrap(r.q.display)+'\\)'):''}</div>
      ${r.q.extra||''}
      <div class="ri-ans">あなた: ${r.userLatex?`\\(${texOf(r.userLatex)}\\)`:'なし'} ／ 正解: \\(${r.q.ansLatex}\\)</div></div>`;
  }).join('');
  typeset($('review-list'));
}
function stripWrap(s){ return String(s).replace(/\\\(|\\\)/g,''); }
function pick(a){ return a[Math.floor(Math.random()*a.length)]; }
function burst(){
  const end=Date.now()+800;
  (function frame(){
    confetti({particleCount:5,angle:60,spread:55,origin:{x:0}});
    confetti({particleCount:5,angle:120,spread:55,origin:{x:1}});
    if(Date.now()<end) requestAnimationFrame(frame);
  })();
}

/* ===== ボタン ===== */
$('quit-btn').onclick=()=>{ if(busy) return; busy=true; showConfirm({title:'ホームに戻る？',message:'いまのチャレンジは記録されません。',okText:'戻る'}).then(ok=>{ busy=false; if(ok){ renderHome(); show('start'); } }); };
$('submit-btn').onclick=submit;
$('start-btn').onclick=()=>startGame(false);
$('retry-btn').onclick=()=>startGame(false);
$('home-btn').onclick=()=>{ renderHome(); show('start'); };
$('review-wrong-btn').onclick=()=>{
  const wrong=results.filter(r=>!r.ok).map((r,i)=>({ ...r.q, id:i }));
  if(!wrong.length) return;
  session=wrong; idx=0; score=0; results=[];
  $('level-tag').textContent='復習';
  show('quiz'); loadQuestion();
};
$('reset-btn').onclick=()=>{ showConfirm({title:'履歴を消す？',message:'学習履歴と最高スコアを消すよ。',okText:'消す',danger:true}).then(ok=>{ if(ok){ store.del(STORE_KEY); renderHome(); } }); };

/* ===== 確認モーダル（confirm 置換） ===== */
function showConfirm({title,message,okText='OK',cancelText='キャンセル',danger=false}){
  return new Promise(resolve=>{
    const ov=$('modal-overlay'),card=$('modal-card');
    $('modal-title').textContent=title; $('modal-message').textContent=message;
    $('modal-ok').textContent=okText; $('modal-cancel').textContent=cancelText;
    $('modal-icon').textContent=danger?'⚠️':'❓'; card.classList.toggle('is-danger',danger);
    ov.classList.remove('hidden');
    const done=v=>{ov.classList.add('hidden');cleanup();resolve(v);};
    const onOk=()=>done(true),onCancel=()=>done(false),onBg=e=>{if(e.target===ov)done(false);};
    function cleanup(){$('modal-ok').removeEventListener('click',onOk);$('modal-cancel').removeEventListener('click',onCancel);ov.removeEventListener('click',onBg);}
    $('modal-ok').addEventListener('click',onOk);$('modal-cancel').addEventListener('click',onCancel);ov.addEventListener('click',onBg);
  });
}

/* ===== 手書き計算メモ（Canvas 2D + Pointer Events） ===== */
function initMemo(){
  const canvas=$('memo-canvas'); if(!canvas) return;
  const ctx=canvas.getContext('2d');
  // 書いた線の控え（欄がいちばん大きかったときの大きさで持つ。欄が縮んでも線を失わない）
  const store=document.createElement('canvas'); const sctx=store.getContext('2d');
  let drawing=false, last=null, curDpr=1;
  function setStyle(c,dpr){ c.setTransform(dpr,0,0,dpr,0,0); c.lineWidth=2.5; c.lineCap='round'; c.lineJoin='round'; c.strokeStyle='#334155'; }
  // 欄の見た目の大きさに、内部の大きさを合わせる（大きさが変わったときだけ。clear=true なら必ず消す）
  function fit(clear){
    const r=canvas.getBoundingClientRect();
    if(r.width<=0||r.height<=0) return;
    const dpr=window.devicePixelRatio||1;
    const w=Math.round(r.width*dpr), h=Math.round(r.height*dpr);
    if(!clear&&canvas.width===w&&canvas.height===h&&curDpr===dpr) return;
    if(clear){ store.width=w; store.height=h; }
    else{
      const k=dpr/curDpr;
      const sw=Math.max(Math.round(store.width*k),w), sh=Math.max(Math.round(store.height*k),h);
      if(sw!==store.width||sh!==store.height){
        const tmp=document.createElement('canvas'); tmp.width=store.width; tmp.height=store.height;
        tmp.getContext('2d').drawImage(store,0,0);
        store.width=sw; store.height=sh;
        sctx.drawImage(tmp,0,0,tmp.width*k,tmp.height*k);
      }
    }
    canvas.width=w; canvas.height=h;
    ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(store,0,0);
    curDpr=dpr; setStyle(ctx,dpr); setStyle(sctx,dpr);
  }
  // ペン先の位置（見た目と内部の大きさがずれていても、倍率で補正する）
  function pos(e){
    const r=canvas.getBoundingClientRect();
    const sx=r.width>0?canvas.width/r.width/curDpr:1, sy=r.height>0?canvas.height/r.height/curDpr:1;
    return {x:(e.clientX-r.left)*sx,y:(e.clientY-r.top)*sy};
  }
  function line(c,a,b){ c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(b.x,b.y); c.stroke(); }
  canvas.addEventListener('pointerdown',e=>{ fit(false); drawing=true; last=pos(e); try{canvas.setPointerCapture(e.pointerId);}catch(_){} e.preventDefault(); });
  canvas.addEventListener('pointermove',e=>{ if(!drawing) return; const p=pos(e); line(ctx,last,p); line(sctx,last,p); last=p; e.preventDefault(); });
  const stop=()=>{ drawing=false; last=null; };
  canvas.addEventListener('pointerup',stop); canvas.addEventListener('pointercancel',stop); canvas.addEventListener('pointerleave',stop);
  const wipe=c=>{ c.save(); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,c.canvas.width,c.canvas.height); c.restore(); };
  $('memo-clear').addEventListener('click',()=>{ wipe(ctx); wipe(sctx); });
  window.addEventListener('resize',()=>fit(false));
  if(window.ResizeObserver){ new ResizeObserver(()=>fit(false)).observe(canvas); }
  // クイズ表示時・問題切替時にサイズを取り直して消す
  window.clearMemo=()=>{ fit(true); };
  fit(true);
}

/* ===== 起動 ===== */
function boot(){
  renderHome();
  initMemo();
  window.addEventListener('load',()=>typeset());
  // MathLive の定義を待ってから1回だけ設定する（定義前に設定すると要素の自前の値として残るため）
  const defined = window.customElements&&customElements.whenDefined ? customElements.whenDefined('math-field') : null;
  if(defined&&typeof defined.then==='function') defined.then(setupField,setupField);
  else setupField();
}
if(document.readyState==='loading') window.addEventListener('DOMContentLoaded',boot);
else boot();

})();
