// Run from the repository root with node tests/reviewDesk.mjs.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { chromium } from 'playwright';

const root = mkdtempSync(join(tmpdir(), 'rasputin-desk-'));
const git = (cwd, ...args) => execFileSync('git', args, {cwd, stdio:'pipe'});
function commit(cwd, value) {
  writeFileSync(join(cwd, 'sample'), value);
  git(cwd, 'add', 'sample');
  git(cwd, 'commit', '-m', 'fixture');
}
let service, browser;
try {
  git(root, 'init');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'commit.gpgsign', 'false');
  commit(root, 'base');
  service = spawn(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python',
    ['-u', '-c', String.raw`
from scripts.review_desk import *
import sys
root = Path(sys.argv[1])
board.board_dir = lambda: root / ".cache" / "project-board"
webbrowser.open = print
def implement(root, source, idea):
    (source / "sample.md").write_text("candidate")
    return ["sample.md"]
def pair(root, revision, screen, folder):
    for side in ("before","after"):
        (folder / (side+".png")).write_bytes(base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="))
class Offline:
    def ready(self):
        raise jobs.Blocked("Fixture guest offline")
jobs.implement, jobs.browser_pair, jobs.VMware = implement, pair, Offline
serve()
`, root], {stdio:['ignore','pipe','inherit']});
  const [line] = await Promise.race([once(service.stdout, 'data'), once(service, 'exit')]);
  const url = new URL(line.toString().trim());
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const click = name => page.getByRole('button', {name, exact:true}).click();
  const fill = (label, value) => page.getByRole('textbox', {name:label}).fill(value);
  await page.goto(url.href);
  assert.equal((await page.request.post(url.origin + '/desk', {data:{action:'read'}})).status(), 403);
  await click('New session');
  await fill('Session name', 'review');
  await fill('What do you want to accomplish?', 'Test candidate');
  await click('Save');
  await click('New idea');
  execFileSync(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python',
    ['-c', `
import sys
from pathlib import Path
from scripts import project_board as board
board.run(Path(sys.argv[1]) / ".cache" / "project-board",
          board.parser().parse_args(["update","review","qa","tests","testing","Live fixture report"]))
`, root]);
  await page.locator('#agents').getByText('Live fixture report').waitFor({state:'attached'});
  await fill('Idea', 'Try <img> as text');
  await fill('worth keeping', 'Measurable improvement');
  await fill('Owner', 'dev');
  await click('Save');
  await click('Park');
  await click('Restore');
  await click('Edit');
  await fill('Owner', 'qa');
  await click('Save');
  await page.getByText('#1 · qa', {exact:true}).waitFor();
  await page.locator('#quests').click();
  await page.locator('#progress').getByRole('button',{name:'Close'}).click();
  assert.equal(await page.locator('#earned').textContent(), '1 / 5');
  assert.equal(await page.locator('.station.active canvas').count(), 2);
  await page.getByRole('button', {name:'Activity for qa'}).press('Enter');
  await page.locator('#events').getByText(/Live fixture report/).waitFor();
  await click('Show all agents');
  await page.keyboard.press('Escape');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('.active canvas').last().evaluate(el=>getComputedStyle(el).animationName), 'none');
  await click('Pause updates');
  await click('Resume updates');
  await click('Create workspace');
  await page.getByText('Workspace ready').waitFor();
  assert.equal(await page.locator('img').count(), 0);
  await click('Launch agent');
  await page.locator('#ideas').getByText(/Fixture guest offline/).waitFor();
  assert.equal(await page.locator('.station:not(.active) canvas').count(), 1);
  await click('Before & after');
  await page.locator('#pair img').last().waitFor();
  assert.equal(await page.locator('#pair img').count(), 2);
  await click('Cancel');
  await click('Review changes');
  await page.locator('#pair img').last().waitFor();
  await page.getByText('+candidate', {exact:true}).waitFor();
  await click('Apply to preview');
  await page.getByText('Applied', {exact:true}).waitFor();
  assert.equal(await page.locator('#earned').textContent(), '2 / 5');
  const preview = join(root, '.worktrees', 'preview-1', 'sample.md');
  assert.equal(readFileSync(preview, 'utf8'), 'candidate');
  await click('Review rollback');
  await click('Roll back preview');
  await page.getByText('Workspace ready').waitFor();
  assert.throws(() => readFileSync(preview), {code:'ENOENT'});
  assert.equal(await page.locator('#earned').textContent(), '1 / 5');
  assert.equal(readFileSync(join(root, '.worktrees', 'preview-1', 'sample'), 'utf8'), 'base');
  await click('New session');
  await fill('Session name', 'Other work');
  await fill('What do you want to accomplish?', 'Switch sessions');
  await click('Save');
  await page.getByRole('button',{name:'review',exact:true}).press('Enter');
  await page.getByText('Workspace ready').waitFor();
  for (const [width,height] of [[1366,650],[1280,720],[1440,900],[1920,1080]]) {
    await page.setViewportSize({width,height});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight),height);
    assert.equal(await page.locator('#passes [aria-current]').innerText(),'review');
  }
  await page.locator('#quality').click();
  for (const width of [1280, 768, 375]) {
    await page.setViewportSize({width, height:850});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1366,height:720});
  const bridge=(thread, ...args)=>execFileSync(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python',
    ['-c', `
from scripts import chat_board as cb
from pathlib import Path
import sys
root=Path(sys.argv.pop(1))
cb.board.board_dir=lambda: root / ".cache" / "project-board"
if sys.argv[1]=="report":
    cb.board.run(cb.board.board_dir(), cb.board.parser().parse_args(["update",sys.argv[2],"design","composer","working","Drafting alternatives"]))
else:
    cb.main()
`,root,...args],{env:{...process.env,CODEX_THREAD_ID:thread},encoding:'utf8'}).trim();
  const task=bridge('chat-one','start','Composer designs');
  bridge('chat-one','report',task);
  const pic=join(root,'.cache','project-board','captures','1','before.png');
  const submit=()=>bridge('chat-one','propose',task,'design','Pick a composer',
    ...['Compact','Expanded','Tools'].flatMap(n=>['--option',n,'Test '+n,pic]));
  submit();
  await click('Follow Codex');
  await click('Compare 3 designs');
  await page.locator('#options label').nth(1).click();
  await page.locator('#feedback').fill('Keep keyboard support');
  await click('Approve Expanded');
  await page.getByText('Approved · Expanded',{exact:true}).waitFor();
  assert.deepEqual(JSON.parse(bridge('chat-two','decisions')),[]);
  const [decision]=JSON.parse(bridge('chat-one','decisions'));
  assert.equal(decision.choice,2);
  assert.equal(decision.feedback,'Keep keyboard support');
  submit();
  await click('Review designs');
  await click('Request changes');
  await page.getByText('Tell Codex what to change.').waitFor();
  await page.locator('#feedback').fill('Make it narrower');
  await click('Request changes');
  await page.getByText('Changes requested',{exact:true}).waitFor();
  assert.equal(JSON.parse(bridge('chat-one','decisions'))[0].choice,0);
  console.log('PASS: review, rollback, desktop layout, chat handoff, approval, revisions and thread isolation');
} finally {
  await browser?.close();
  if (service && service.exitCode === null) {
    const exit = once(service, 'exit');
    service.kill();
    await exit;
  }
  rmSync(root, {recursive:true, force:true, maxRetries:3});
}
