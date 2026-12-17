// Saving photos (fake downloads capability): viewer + SAVE PHOTO from the sheet, SAVE COVER on the magazine; no buttons without the capability.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
const errs = []; p.on('pageerror', e => errs.push(e.message));
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); }; const ok = (m) => console.log('ok', m);
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000});
await p.evaluate(() => { __game.store.speed = 1; __game.store.tutorialDone = true; });
await p.click('#startBtn');
const snap = () => p.evaluate(() => { const g = __game, G = g.G; g.ready(); g.step(1/30, Math.round((G.sim.mainPeak.t - G.t) * 30)); g.capture(); let n = 0; while (G.phase !== 'sheet' && n++ < 200) g.step(1/30, 10); });
await snap();
// no capability: viewer opens without a save button
await p.click('#screen img[data-save]');
let r = await p.evaluate(() => [!!document.querySelector('#viewer:not(.hidden)'), !!document.getElementById('vSave')]);
if (!r[0] || r[1]) await fail('viewer without capability ' + JSON.stringify(r)); ok('viewer opens; no save button without the capability');
await p.click('#vClose');
// with a (fake) capability
await p.evaluate(() => { window.__saved = []; __game.setSaver(async (url, name) => { window.__saved.push([name, url.length]); return 'saved'; }); });
await p.click('#screen img[data-save]'); await p.screenshot({ path: '/tmp/viewer.png' });
await p.click('#vSave'); r = await p.evaluate(() => window.__saved);
if (r.length !== 1 || !/^Sideline Snap - Snap 1 - \d+\.jpg$/.test(r[0][0]) || r[0][1] < 1000) await fail('save photo ' + JSON.stringify(r)); ok('SAVE PHOTO hands the frame over: ' + r[0][0]);
r = await p.evaluate(() => { const v = document.getElementById('viewer').getBoundingClientRect(), i = document.querySelector('#viewer .thumb').getBoundingClientRect(), s = document.getElementById('vSave').getBoundingClientRect(); return [v.height, i.bottom, s.bottom, s.height]; });
if (r[2] > r[0] || r[3] < 44) await fail('viewer layout ' + JSON.stringify(r)); ok('viewer fits, 44px buttons');
await p.click('#vClose'); await p.click('#nextBtn');
for (let i = 1; i < 12; i++) { await snap(); await p.click('#nextBtn'); }
await p.evaluate(() => [...document.querySelectorAll('#screen .thumb')].slice(0, 3).forEach((e) => e.click())); await p.click('#fileBtn');
await p.click('#revBtn'); await p.click('#revBtn'); await p.click('#revBtn');
await p.click('#coverBtn'); await new Promise((res) => setTimeout(res, 600));
r = await p.evaluate(() => window.__saved.slice(-1)[0]);
if (!r || !/The Spiral cover/.test(r[0])) await fail('save cover ' + JSON.stringify(r)); ok('SAVE COVER: ' + r[0]);
r = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight); if (r) await fail('magazine scrolls ' + r); ok('magazine still fits');
await p.screenshot({ path: '/tmp/magsave.png' });
if (errs.length) await fail('errors ' + errs); ok('no page errors');
await b.close();
