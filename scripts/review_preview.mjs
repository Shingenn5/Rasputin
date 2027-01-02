import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { chromium } from 'playwright';
import { join, resolve, sep } from 'node:path';

const [scratch, screen, destination] = process.argv.slice(2);
const root = join(scratch, 'frontend-src');
const outDir = join(scratch, 'render');
await build({
  root, configFile:false, envFile:false, base:'/static/', worker:{format:'es'},
  plugins:[react(), tailwind()], resolve:{alias:{'@':join(root,'src')}},
  build:{outDir, minify:false}, logLevel:'error',
});
const baseURL = 'http://127.0.0.1:' + process.env.PORT;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({baseURL, viewport:{width:1440, height:960}, serviceWorkers:'block'});
  const login = await context.request.post('/api/auth/login', {
    data:{username:'admin',password:process.env.RASPUTIN_ADMIN_PASSWORD}
  });
  if (!login.ok()) throw Error('Login failed');
  const prefs = await context.request.post('/api/preferences', {data:{onboarded:true}});
  if (!prefs.ok()) throw Error('Preferences failed');
  const page = await context.newPage();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      return ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort();
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice('/static/'.length);
    const path = resolve(outDir, file);
    return path.startsWith(outDir + sep) ? route.fulfill({path}) : route.abort();
  });
  await page.goto('/#' + screen, {waitUntil:'domcontentloaded'});
  await page.locator('body[data-ready="true"]').waitFor({timeout:30000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  if (new URL(page.url()).hash !== '#' + screen) throw Error('Unexpected screen');
  await page.screenshot({path:destination, animations:'disabled'});
} finally {
  await browser.close();
}
