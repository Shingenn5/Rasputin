const $ = id => document.getElementById(id);
if (location.hash) {
  sessionStorage.setItem('desk', location.hash.slice(1));
  history.replaceState(null, '', '/');
}
let current = '', paused = false, busy = false, previous = '', generation = 0;
let following = true;
function follow(enabled) {
  following=enabled;
  $('follow').setAttribute('aria-pressed',String(enabled));
  $('follow').textContent=enabled?'Following Codex':'Follow Codex';
}
function node(tag, text, style = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = style;
  return el;
}
async function request(action, fields = {}) {
  const res = await fetch('/desk', {method:'POST', headers:{
    'X-Desk':sessionStorage.getItem('desk'), 'Content-Type':'application/json'
  }, body:JSON.stringify({pass:current, action, ...fields})});
  if (!res.ok) throw Error('Reopen the project board from the desktop shortcut.');
  const result = await res.json();
  if (result.error) throw Error(result.error);
  return result;
}
function button(label, click, style) {
  const b = node('button', label, style);
  b.onclick = click;
  return b;
}
async function run(action, fields) {
  if (busy) return;
  busy = true;
  generation++;
  $('live').textContent = 'Working…';
  for (const b of document.querySelectorAll('button,select')) b.disabled = true;
  $('error').textContent = '';
  try {
    const result = await request(action, {...fields, screen:$('screen').querySelector(':checked').value});
    if (action === 'start') {
      follow(false);
      current = fields.pass;
      selectedAgent='';
      positions.clear();
    }
    if (action === 'add') positions.delete('ideas');
    if (action === 'review' || action === 'images') {
      const imagesOnly = action === 'images';
      $('pair').replaceChildren();
      $('confirm').hidden = $('diff').hidden = imagesOnly;
      if (imagesOnly || result.matching) {
        const shots = imagesOnly ? result : await request('images', fields);
        for (const side of ['before','after']) {
          const figure = node('figure','');
          const img = new Image();
          img.src = 'data:image/png;base64,' + shots[side];
          img.alt = side + ' · ' + fields.screenName;
          img.tabIndex = 0;
          img.onclick = () => img.classList.toggle('zoom');
          img.onkeydown = e => { if (e.key === 'Enter') img.click(); };
          figure.append(node('figcaption', side === 'before' ? 'Before' : 'After'), img);
          $('pair').append(figure);
        }
      }
      if (imagesOnly) {
        $('change').textContent = 'Captured comparison · ' + fields.screenName;
        $('revision').textContent = fields.kind + ' · Historical capture. Review changes to verify the current revision.';
        $('review').showModal();
        return;
      }
      const undo = result.verb === 'Undo';
      $('change').textContent = result.verb + ' idea #' + fields.id + ' in preview';
      $('revision').textContent = 'Preview ' + result.revision[1].slice(0,10) +
        ' · ' + (result.matching ? fields.kind : 'No matching screenshots') +
        ' · Check all files below. This creates a local commit. Binary contents are not shown.';
      $('diff').replaceChildren(...result.diff.split('\n').map(line =>
        node('div', line || ' ', line.startsWith('+') ? 'plus' : line.startsWith('-') ? 'minus' : '')));
      $('confirm').textContent = undo ? 'Roll back preview' : 'Apply to preview';
      $('confirm').onclick = () => run('confirm', {...fields, revision:result.revision});
      $('review').showModal();
    } else {
      document.querySelector('dialog[open]')?.close();
    }
  } catch (err) {
    if (action === 'confirm') $('review').close();
    const dialog = document.querySelector('dialog[open]');
    if (dialog) alert(err.message);
    else {
      $('error').textContent = err.message;
      $('error').scrollIntoView({block:'nearest'});
    }
  } finally {
    busy = false;
    for (const b of document.querySelectorAll('button,select')) b.disabled = false;
    await refresh(true);
  }
}
function ideaCard(item) {
  const {id, title, goal, owner, base, applied, parked} = item;
  const card = node('article', '');
  const titleRow = node('div', '', 'row');
  const status = parked ? 'Parked' : applied ? 'Applied' : base ? 'Workspace ready' : 'Proposed';
  titleRow.append(node('h3', title), node('em', status, applied ? 'applied' : ''));
  card.append(titleRow, node('small', '#' + id + ' · ' + owner +
    (base ? ' · codex/idea-' + id : '') + (applied ? ' · ' + applied.slice(0,9) : '')), node('p', goal));
  const controls = node('div', '', 'row');
  const job = item.run;
  const running = ['working','testing'].includes(job?.state);
  const info = {id, run:job?.id, kind:job?.kind, screenName:job?.screen};
  if (job) {
    card.append(node('p', job.note, job.state));
    if (job.evidence) card.append(node('p', job.evidence));
    if (job.kind) controls.append(button('Before & after', () => run('images', info)));
  }
  function add(label, action, style) {
    controls.append(button(label, () => run(action, info), style));
  }
  if (!parked) {
    if (!applied && !running) add('Launch agent', 'launch', 'primary');
    if (base) {
      if (!running && !applied) add('Run QA', 'test');
      if (!running) add(applied ? 'Review rollback' : 'Review changes', 'review', applied ? 'warning' : '');
      add('Idea folder', 'folder');
      add('Preview folder', 'preview');
    } else add('Create workspace', 'prepare', 'primary');
  }
  if (!running) controls.append(button('Edit', () => ideaForm(item)));
  if (!running && !applied) add(parked ? 'Restore' : 'Park', 'park');
  card.append(controls);
  return card;
}
// Pixel coordinates keep the landscape crisp at the board's normal 3x scale.
function drawLandscape() {
  const ctx = $('ridge').getContext('2d');
  let seed = 721;
  const random = n => Math.floor(((seed = seed * 16807 % 2147483647) / 2147483647) * n);
  function rect(x,y,w,h,color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x),Math.round(y),w,h);
  }
  const sky = ctx.createLinearGradient(0,0,0,74);
  ['#0f192b','#183456','#367582','#8ad9be','#ffd49b'].forEach((c,i) => sky.addColorStop(i/4,c));
  rect(0,0,420,92,sky);
  for (let i=0;i<125;i++) {
    const x=random(420), y=random(43);
    rect(x,y,1,1,'#aee8e3');
    if (i%13===0) {
      rect(x-1,y,3,1,'#8acac9');
      rect(x,y-1,1,3,'#ecfff1');
    }
  }
  for (let y=-13;y<=13;y++) {
    const w=Math.round(Math.sqrt(176-y*y));
    rect(285-w,28+y,w*2,1,'#fff1ca');
  }
  for(let i=0;i<46;i++) {
    const x=random(420),y=32+random(24);
    rect(x,y,random(29)+4,1,'#c7ffe344');
    rect(x+6,y-1,random(17),1,'#c7ffe327');
  }
  function mountain(points,shade,light,snow) {
    for (let i=1;i<points.length;i++) {
      const [a,b]=points[i-1], [c,d]=points[i];
      for(let x=a;x<c;x++){
        const y=Math.round(b+(d-b)*(x-a)/(c-a))+random(2);
        rect(x,y,1,92-y,shade);
        if(d<b) rect(x,y,1,Math.floor((c-x)*.32)+random(4),light);
        if(snow && y<42) rect(x,y,1,random(4)+Math.floor((42-y)*.4),d<b?'#caecde':'#689eaa');
      }
    }
  }
  mountain([[0,50],[161,41],[185,51],[215,30],[227,42],[235,37],[267,58],[295,52],[321,26],[342,49],[368,35],[420,52]],'#315572','#4c8190',true);
  mountain([[0,55],[148,50],[170,60],[195,42],[228,62],[247,53],[275,67],[327,44],[368,61],[420,36]],'#19374e','#245669');
  rect(0,66,420,26,'#37677a');
  for(let i=0;i<260;i++) {
    const x=180+random(240);
    rect(x,66+random(25),1+random(9),1,Math.abs(x-282)<random(29)?'#ffdd9e':'#589597');
  }
  function pine(x,y,h,color) {
    rect(x,y-h,1,h,color);
    for(let j=2;j<h-1;j++) {
      const r=Math.floor(j*.24)-(j%5===0?1:0);
      rect(x-r,y-h+j,r*2+1,1,color);
    }
  }
  for(let x=105;x<268;x+=2) pine(x,66+Math.round((x-220)*.09),5+random(12),'#132e42');
  for(let x=312;x<420;x+=2) pine(x,70,6+random(13),'#132e42');
  // A lantern tower on the rocky shore.
  for(let x=294;x<420;x++) {
    const y= Math.max(58,81-(x-294)*.53)+random(3);
    rect(x,y,1,92-y,'#0b1e2b');
    rect(x,y,1,random(4)+1,'#326061');
  }
  rect(347,28,11,34,'#102439');
  rect(347,33,3,26,'#38606a');
  rect(345,29,15,3,'#101d31');
  rect(346,22,13,7,'#ffa15b');
  for(const x of [346,350,354,358]) rect(x,22,1,7,'#19283b');
  rect(351,23,3,5,'#fff7be');
  for(let i=0;i<10;i++) rect(352-i,13+i,1+i*2,1,'#0e2133');
  rect(352,6,1,9,'#132234');
  rect(353,6,9,4,'#ffc47f');
  rect(360,8,5,3,'#ed905e');
  for(const y of [38,48]) rect(351,y,2,4,'#ffc47f');
  for(const [x,y,h] of [[339,63,17],[365,62,25],[374,63,16],[389,66,37],[406,68,49],[418,67,32],[198,89,37],[210,90,43],[226,87,25],[244,91,16]]) pine(x,y,h,'#091923');
  for(let x=0;x<420;x++) rect(x,Math.min(92,70+Math.sin(x/32)*7+(x-180)*.16,86-(x-340)*.24)+random(3),1,92,'#091923');
  const shade=ctx.createLinearGradient(85,0,257,0);
  shade.addColorStop(0,'#111d2b');
  shade.addColorStop(.5,'#111d2bde');
  shade.addColorStop(1,'#111d2b00');
  rect(0,0,420,92,shade);
}

function sprite(name, chest=false) {
  const icon = node('canvas','',chest?'chest':'portrait');
  icon.width=icon.height=16;
  icon.setAttribute('aria-hidden','true');
  const ctx=icon.getContext('2d');
  const id=name==='browser-suite'?1:[...name].reduce((sum,c)=>sum+c.charCodeAt(0),0);
  const palette=['','#0c1721',chest?'#ffc47f':['#88e4c0','#aed3ff','#ffc47f'][id%3],'#eff3f5','#426477'];
  const rows=chest ? ['','', '  111111111111',' 12222222222221',' 12322222222321',' 12144444444121',' 12144444444121',' 11111222211111',' 12222211222221',' 12144211244121',' 12144222244121',' 12144444444121',' 12222222222221','  111111111111'] :
    ['       22','       33','       44','   2222222222','  233333333322','  222222222222','4421111111111244','4221111111111224',id%2?'4221331111331224':'4221122112211224','4421221111221244','  211111111112','  222222222222','   4422222244','     444444','   2222442222','  222224422222'];
  if (!chest && id%2) {
    rows[0]='   22      22';
    rows[1]='   33      33';
    rows[2]='   44      44';
  }
  rows.forEach((line,y)=>[...line].forEach((n,x)=>{
    if (+n) {ctx.fillStyle=palette[n]; ctx.fillRect(x,y,1,1);}
  }));
  return icon;
}

function milestones(data) {
  const goals = [
    ['First idea',data.ideas.length>0,'Save an idea in this pass.'],
    ['Agent report',data.agents.some(a=>a.agent!=='browser-suite' && a.state==='done'),'Finish an agent task.'],
    ['Browser checks',data.agents.some(a=>a.agent==='browser-suite' && a.state==='done'),'Pass the browser suite.'],
    ['In preview',data.ideas.some(i=>i.applied),'Keep a change applied in preview.'],
    ['Parity',!data.gaps.length,'Meet the full comparative QA requirements.']
  ];
  if(data.passes.find(p=>p.name===data.name)?.chat){
    goals[0]=['Designs ready',data.reviews.length>0,'Publish three examples.'];
    goals[3]=['Design chosen',data.reviews.some(r=>r.choice>0),'Approve a design.'];
  }
  const count=goals.filter(g=>g[1]).length;
  $('quests').hidden=false;
  $('earned').textContent=count+' / '+goals.length;
  $('meter').replaceChildren(...goals.map((_,i)=>node('i','',i<count?'lit':'')));
  $('goals').replaceChildren(...goals.map(([title,won,hint])=>{
    const li=node('li','',won?'won':'');
    li.append(node('strong',title),node('small',won?'Complete':hint));
    return li;
  }));
}
drawLandscape();

let selectedAgent = '';
function station(agent,stale) {
  const status=agent.state;
  const live=!stale && ['working','testing'].includes(status);
  const scene=button('', () => showHistory(selectedAgent===agent.agent?'':agent.agent),live?'station active':'station');
  scene.setAttribute('aria-label','Activity for '+agent.agent);
  scene.dataset.agent=agent.agent;
  const frames=node('span','','frames');
  frames.setAttribute('aria-hidden','true');
  scene.append(frames,node('span','View log'));
  const bot=sprite(agent.agent);
  const mode=status==='blocked'?'blocked':stale?'idle':status;
  const accent={done:'#88e4c0',testing:'#aed3ff',working:'#88e4c0',blocked:'#ffc47f',idle:'#acbbc8'}[mode];
  for(let frame=0;frame<=(live?1:0);frame++){
    const canvas=node('canvas','');
    canvas.width=80;
    canvas.height=52;
    const c=canvas.getContext('2d');
    c.imageSmoothingEnabled=false;
    function box(x,y,w,h,color) {
      c.fillStyle=color;
      c.fillRect(x,y,w,h);
    }
    // Workbench, terminal pedestal and keyboard.
    box(3,46,74,2,'#0c1721');
    box(8,38,4,9,'#426477');
    box(68,38,4,9,'#426477');
    box(5,36,70,3,'#426477');
    box(5,36,70,1,'#acbbc8');
    box(49,29,6,6,'#426477');
    box(44,34,16,2,'#acbbc8');
    box(31,6,42,25,'#426477');
    box(33,8,38,21,'#0c1721');
    box(33,8,38,1,accent);
    box(40,10,24,17,'#101418');
    if (mode==='done' || mode==='blocked') {
      const symbol=mode==='done'?['       1','      11','     11','1   11','11 11',' 111','  1']:[' 11',' 11',' 11',' 11',' 11','',' 11'];
      symbol.forEach((line,y)=>[...line].forEach((v,x)=>{
        if(v==='1')box((mode==='done'?44:48)+x*2,12+y*2,2,2,accent);
      }));
    } else if(mode==='testing' && /vmware|skydive/i.test(agent.note)) {
      box(40,12,24,13,accent);
      box(42,14,20,9,'#0c1721');
      box(45+frame*5,16,8,5,accent);
      box(49,25,6,2,accent);
    } else if(mode==='testing' && /preview/i.test(agent.note)) {
      for (const x of [36,53]) {
        box(x,12,14,13,accent);
        box(x+1,15,12,9,'#102822');
        box(x+3,17,x===36?4:6+frame,5,accent);
      }
    } else if(mode==='testing') {
      for(let j=0;j<7;j++){
        const h=3+(j*7+frame*3)%13;
        box(36+j*5,26-h,3,h,accent);
      }
    } else if(mode==='idle') box(47,18,10,2,accent);
    else {
      for(let j=0;j<5;j++) box(36+(j%3)*3,12+j*3,6+(j*7+frame*4)%17,2,j%2?accent:'#aed3ff');
    }
    box(25,34,15,2,'#acbbc8');
    box(68,32,4,4,accent);
    box(13,30,12,6,'#426477');
    c.drawImage(bot,7,10+frame,24,24);
    box(21,31+frame,8,3,'#426477');
    box(27,31+frame,4,3,accent);
    box(11,39,5,5,'#426477');
    box(18,39,5,5,'#426477');
    frames.append(canvas);
  }
  return scene;
}
let reports=[];
function showHistory(name, expand=true) {
  selectedAgent=name;
  for (const b of $('agents').querySelectorAll('.station')) {
    b.setAttribute('aria-pressed',String(b.dataset.agent===name));
    b.lastChild.textContent=b.dataset.agent===name?'All logs':'View log';
  }
  const summary=$('history').querySelector('h2');
  summary.textContent=name ? 'Activity history · '+name : 'Activity history';
  const events=reports.filter(e=>!name || e.agent===name);
  $('events').replaceChildren(...events.map(e => node('p',
    new Date(e.at*1000).toLocaleString() + ' · ' + e.agent + ' · ' + e.state + '\n' + e.note)));
  if (!events.length) $('events').append(node('p','No recent reports.'));
  if (name) $('events').prepend(button('Show all agents',()=>showHistory('')));
  if (expand) {
    $('history').showPopover();
    $('history').querySelector('button').focus();
  }
}
// Older sessions have short CLI identifiers. Keep those intact for agents.
const legacyNames=new Map([
  ['layout-01','Single-screen board'], ['arcade-01','Agent graphics'],
  ['dispatch-01','Agent launch & VM tests'], ['review-01','Change previews'],
  ['cancel-01','Stop a running task'], ['shutdown-01','App shutdown'],
  ['desktop-036','Desktop 0.3.6 tests'], ['pass-01','Initial desktop tests']
]);
const sessionLabel = name => legacyNames.get(name) || name;
const positions=new Map();
function paginate(id, size) {
  const list=$(id);
  const items=[...list.children];
  const pages=Math.ceil(items.length/size);
  let page=Math.min(positions.get(id)||0,Math.max(0,pages-1));
  const pagerId=id+'Pages';
  const pager=$(pagerId)||node('div','','pager');
  pager.id=pagerId;
  if (!pager.isConnected) list.after(pager);
  pager.hidden=pages<=1;
  function display() {
    positions.set(id,page);
    items.forEach((el,i)=>el.hidden=Math.floor(i/size)!==page);
    const prev=button('Previous',()=>{page--;display();});
    const next=button('Next',()=>{page++;display();});
    prev.disabled=page===0;
    next.disabled=page>=pages-1;
    const focused=pager.contains(document.activeElement);
    pager.replaceChildren(prev,node('small',(page+1)+' / '+pages),next);
    if (focused) (next.disabled?prev:next).focus();
  }
  display();
}
function layoutLists() {
  const wide=matchMedia('(min-width: 960px)').matches;
  paginate('passes',wide?Math.max(3,Math.floor((innerHeight-268)/48)):4);
  paginate('agents',wide && innerHeight<600?1:2);
  paginate('ideas',1);
  paginate('proposals',1);
}
async function compare(review) {
  const session=current;
  const dialog=$('compareDesigns');
  const decided=review.choice!==null;
  $('decisionTitle').textContent=review.subject;
  $('decisionOwner').textContent=review.agent+' · '+(decided?'Decision saved':'Choose a design or ask for another round.');
  $('feedback').value=review.feedback || '';
  $('feedback').readOnly=decided;
  $('feedbackLabel').hidden=decided && !review.feedback;
  $('verdict').hidden=decided;
  $('decisionStatus').textContent='Loading examples…';
  $('approve').disabled=true;
  $('approve').textContent='Approve selection';
  $('options').replaceChildren();
  dialog.showModal();
  try {
    const result=await request('examples',{pass:session,review:review.id});
    if(!dialog.open) return;
    let selected=0;
    const cards=review.options.map((option,index)=>{
      const card=node('label','');
      const radio=node('input','');
      radio.type='radio';
      radio.name='design';
      radio.checked=review.choice===index+1;
      radio.disabled=decided;
      radio.onchange=()=>{
        selected=index+1;
        $('approve').disabled=false;
        $('approve').textContent='Approve '+option.title;
      };
      const image=new Image();
      image.alt=option.title+' preview';
      image.src='data:image/png;base64,'+result.images[index];
      card.append(image,radio,node('strong',option.title),node('p',option.detail));
      return card;
    });
    $('options').replaceChildren(...cards);
    $('decisionStatus').textContent=decided ? verdict(review) :
      'Your choice goes back to this Codex task. Approval alone does not change any files.';
    function decide(choice) {
      const feedback=$('feedback').value.trim();
      if(!choice && !feedback) {
        $('decisionStatus').textContent='Tell Codex what to change.';
        $('feedback').focus();
        return;
      }
      run('decide',{pass:session,review:review.id,choice,feedback});
    }
    $('approve').onclick=()=>decide(selected);
    $('revise').onclick=()=>decide(0);
  } catch (error) {
    $('verdict').hidden=true;
    $('decisionStatus').textContent=error.message;
  }
}
function verdict(review) {
  if(review.choice===null) return 'Waiting for your input';
  return review.choice ? 'Approved · '+review.options[review.choice-1].title : 'Changes requested';
}
function renderProposals(data,chat) {
  $('manual').hidden=chat;
  $('choices').hidden=!chat;
  const reviews=[...data.reviews].sort((a,b)=>Number(!!a.decided)-Number(!!b.decided));
  const pending=reviews.filter(r=>!r.decided).length;
  $('waiting').textContent=pending?pending+' awaiting input':'';
  $('proposals').replaceChildren(...reviews.map(review=>{
    const card=node('article','');
    card.append(node('small',review.agent),node('h3',review.subject),
      node('p',verdict(review),review.decided?'':'warning'));
    if(review.feedback) card.append(node('p',review.feedback));
    card.append(button(review.decided?'View decision':'Compare 3 designs',()=>compare(review),'primary'));
    return card;
  }));
  if (!reviews.length) {
    $('proposals').append(node('p','Keep working in Codex. When an agent submits designs, you can compare them here.'));
  }
}
function render(data) {
  const navFocus=document.activeElement?.dataset.session;
  const focused=document.activeElement?.dataset.agent;
  $('passes').replaceChildren(...data.passes.map(p=>{
    const b=button(p.chat?p.target:sessionLabel(p.name),async ()=>{
      if (busy) return;
      follow(false);
      selectedAgent='';
      positions.delete('agents');
      positions.delete('ideas');
      $('error').textContent='';
      await refresh(true,p.name);
    });
    b.dataset.session=p.name;
    if(p.pending) b.append(node('small','Review needed','warning'));
    b.title=p.target;
    if(p.name===data.name) b.setAttribute('aria-current','true');
    return b;
  }));
  $('add').disabled = !data.name;
  if (!data.name) {
    $('sessionTitle').textContent = 'Start with a prompt in Codex';
    $('manual').hidden=true;
    $('choices').hidden=false;
    $('proposals').textContent='Your agents and design choices will appear here.';
    return;
  }
  if(current!==data.name) {
    selectedAgent='';
    positions.delete('proposals');
    positions.delete('agents');
  }
  current = data.name;
  const work=data.passes.find(p=>p.name===current);
  renderProposals(data,Boolean(work.chat));
  $('sessionTitle').textContent=work.chat?work.target:sessionLabel(current);
  $('about').hidden=false;
  milestones(data);
  $('target').textContent = current+'\n'+data.passes.find(p => p.name === current).target;
  $('ideas').replaceChildren(...data.ideas.map(ideaCard));
  if (!data.ideas.length) {
    const empty = node('div', '', 'empty');
    empty.append(sprite('loot',true), node('h3','What should change?'), node('p','Add an idea, then launch an agent. You can compare the results before approving or rolling back a change.'));
    $('ideas').append(empty);
  }
  $('roster').textContent = data.agents.length + ' reporting';
  $('roster').title='Reports are marked stale after five minutes.';
  $('agents').replaceChildren(...data.agents.map(a => {
    const card = node('article', ''), row = node('div', '', 'row');
    const stale = a.state !== 'done' && Date.now()/1000 - a.at > 300;
    row.append(node('h3', a.agent), node('em', stale ? a.state + ' · stale' : a.state, stale ? 'stale' : a.state));
    const report=node('div','','report');
    const idea=data.ideas.find(item=>a.area==='idea-'+item.id);
    const pending=data.reviews.find(r=>r.agent===a.agent && r.choice===null);
    report.append(row);
    if (idea) report.append(node('strong',idea.title));
    if (pending) report.append(button('Review designs',()=>compare(pending)));
    report.append(node('p', a.note), node('small', a.area + ' · ' + new Date(a.at*1000).toLocaleString()));
    card.append(station(a,stale),report);
    return card;
  }));
  if (!data.agents.length) $('agents').append(node('p', work.chat?'Waiting for an agent report from Codex.':'Launch an agent from an idea to see its work here.'));
  reports=data.events;
  showHistory(selectedAgent,false);
  layoutLists();
  if(navFocus) [...$('passes').children].find(b=>b.dataset.session===navFocus)?.focus({preventScroll:true});
  if(focused) [...$('agents').querySelectorAll('.station')].find(b=>b.dataset.agent===focused)?.focus({preventScroll:true});
  $('quality').textContent = 'Compare apps · ' + (data.gaps.length ? 'Incomplete' : 'Parity reached');
  $('evidence').textContent = '';
  $('scores').replaceChildren(...data.tasks.map(([label,...cells]) => {
    const tr = node('tr','');
    tr.append(node('td',label));
    for (const cell of cells) {
      const td = node('td', cell ? '' : '—');
      if (cell) td.append(button(cell[0], () => $('evidence').textContent = label + ' · ' + cell[1]));
      tr.append(td);
    }
    return tr;
  }));
}
async function refresh(force = false, session = current) {
  if (!force && (paused || busy || document.hidden || $('compareDesigns').open)) return;
  const seq = ++generation;
  try {
    const data = await request('read',{pass:session,follow:following && !document.querySelector('dialog[open]')});
    if (seq !== generation) return;
    const signature = JSON.stringify(data) + Math.floor(Date.now()/30000);
    if (force || signature !== previous) {
      render(data);
      previous = signature;
    }
    $('live').textContent = paused ? 'Paused' : 'Live · ' + new Date().toLocaleTimeString();
  } catch {
    $('live').textContent = 'Offline · reopen the desktop shortcut';
  }
}
function form(action, title, fields, item = {}) {
  $('heading').textContent = title;
  $('fields').replaceChildren(...fields.map(([name, caption]) => {
    const label = node('label', caption);
    const input = node(name === 'goal' ? 'textarea' : 'input', '');
    input.name = name;
    input.value = item[name] || '';
    input.maxLength = 500;
    input.required = true;
    label.append(input);
    return label;
  }));
  document.querySelector('form').onsubmit = e => {
    e.preventDefault();
    run(action, {id:item.id, ...Object.fromEntries(new FormData(e.target))});
  };
  $('entry').showModal();
}
$('newPass').onclick = () => form('start','New work session',[['pass','Session name'],['target','What do you want to accomplish?']]);
function ideaForm(item) {
  form(item ? 'edit' : 'add', item ? 'Edit idea' : 'New idea',
    [['title','Idea'],['goal','What would make it worth keeping?'],['owner','Owner or team']], item);
}
$('add').onclick = () => ideaForm();
window.addEventListener('resize',layoutLists);
$('follow').onclick=()=>{
  follow(!following);
  positions.clear();
  refresh(true);
};
$('pause').onclick = () => {
  paused = !paused;
  document.body.classList.toggle('paused',paused);
  $('pause').textContent = paused ? 'Resume updates' : 'Pause updates';
  refresh(true);
};
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();
refresh();
setInterval(refresh, 3000);
setInterval(() => {
  if (paused || document.hidden || document.querySelector('dialog[open]')) request('ping').catch(() => {});
}, 60000);
