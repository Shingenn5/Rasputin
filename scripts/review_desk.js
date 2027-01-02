const $ = id => document.getElementById(id);
if (location.hash) {
  sessionStorage.setItem('desk', location.hash.slice(1));
  history.replaceState(null, '', '/');
}
let current = '', paused = false, busy = false, previous = '', generation = 0;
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
    const result = await request(action, {...fields, screen:$('screen').value});
    if (action === 'start') current = fields.pass;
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
function render(data) {
  $('passes').replaceChildren(...data.passes.map(p => new Option(p.name, p.name)));
  $('add').disabled = !data.name;
  if (!data.name) {
    $('target').textContent = 'Create your first pass to collect ideas and agent reports.';
    return;
  }
  current = $('passes').value = data.name;
  $('target').textContent = data.passes.find(p => p.name === current).target;
  $('ideas').replaceChildren(...data.ideas.map(ideaCard));
  if (!data.ideas.length) {
    const empty = node('div', '', 'empty');
    empty.append(node('h3','What should change?'), node('p','Add an idea, an owner and a way to judge the result.'),
      button('Add first idea', () => $('add').click()));
    $('ideas').append(empty);
  }
  $('agents').replaceChildren(...data.agents.map(a => {
    const card = node('article', ''), row = node('div', '', 'row');
    const stale = a.state !== 'done' && Date.now()/1000 - a.at > 300;
    row.append(node('h3', a.agent), node('em', stale ? a.state + ' · stale' : a.state, stale ? 'stale' : a.state));
    card.append(row, node('p', a.note), node('small', a.area + ' · ' + new Date(a.at*1000).toLocaleString()));
    return card;
  }));
  if (!data.agents.length) $('agents').append(node('p', 'Waiting for the first agent report.'));
  $('events').replaceChildren(...data.events.map(e => node('p',
    new Date(e.at*1000).toLocaleString() + ' · ' + e.agent + ' · ' + e.state + '\n' + e.note)));
  $('quality').textContent = 'Comparative QA · ' + (data.gaps.length ? 'Open' : 'Parity reached');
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
async function refresh(force = false) {
  if (!force && (paused || busy || document.hidden)) return;
  const seq = ++generation;
  try {
    const data = await request('read');
    if (seq !== generation) return;
    const signature = JSON.stringify(data) + Math.floor(Date.now()/30000);
    if (force || signature !== previous) {
      render(data);
      previous = signature;
    }
    $('live').textContent = paused ? 'Paused' : '● Live · ' + new Date().toLocaleTimeString();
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
$('newPass').onclick = () => form('start','New project pass',[['pass','Pass name'],['target','Build or objective']]);
function ideaForm(item) {
  form(item ? 'edit' : 'add', item ? 'Edit idea' : 'New idea',
    [['title','Idea'],['goal','What would make it worth keeping?'],['owner','Owner or team']], item);
}
$('add').onclick = () => ideaForm();
$('passes').onchange = e => {
  current = e.target.value;
  $('error').textContent = '';
  refresh(true);
};
$('pause').onclick = () => {
  paused = !paused;
  $('pause').textContent = paused ? 'Resume updates' : 'Pause updates';
  refresh(true);
};
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();
refresh();
setInterval(refresh, 3000);
setInterval(() => {
  if (paused || document.hidden) request('ping').catch(() => {});
}, 60000);
