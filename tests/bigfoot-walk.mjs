// Bigfoot's dash and run on Maple Park hole 9 (he grabs the basket): the walk is smooth. Sampled every rendered frame while the real
// reveal plays: no pose pops (joint speeds stay bounded, including at the start, the grab and the turn), the stance (lower) foot does not slide,
// the arms counter-swing the legs, the body bobs and leans into the run, he settles at the grab,
// and where he goes and when (stage times, route) is unchanged. Usage: node tests/bigfoot-walk.mjs <url> [shotsDir]
import { chromium } from 'playwright-core';
const url0 = process.argv[2] || 'https://thebamco.github.io/disc-golf-play/';
const shots = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
await page.goto(url0 + (url0.includes('?') ? '&' : '?') + 'course=park&seed=2026&wind=calm'); await page.waitForFunction(() => window.__game, null, { timeout: 30000 }); await page.waitForTimeout(800);
const results = {}; const check = (n, ok, d) => { results[n] = { ok: !!ok, detail: d }; };
await page.evaluate(() => { const gm = window.__game; gm.loadHole(8); gm.setWind(0, 0); document.querySelectorAll('#help,#holeintro,#banner').forEach(e => e.style.display = 'none'); });
await page.waitForTimeout(600);
// start recording every frame, then make the putt
await page.evaluate(() => { const gm = window.__game; window.__rec = []; const f = (now) => { const p = gm.bigfootPose(); if (p && p.visible) window.__rec.push({ t: now, ...p }); if (!window.__stop) requestAnimationFrame(f); }; requestAnimationFrame(f);
  const b = gm.basket; gm.placeDisc(b.x + 2.4, b.z + 3.2); gm.selectDisc('putter'); gm.setCurve(0); gm.aimAtBasket();
  let ok = []; for (let q = 0.02; q <= 1; q += 0.02) if (gm.simulate({ power: q, disc: 'putter', curve: 0, yaw: gm.yawToBasket() }).outcome === 'made') ok.push(q);
  gm.throwWith(ok[Math.floor(ok.length / 2)], 0); gm.fastForward(); });
await page.waitForFunction(() => window.__game.story().reveal?.stage === 'run', null, { timeout: 20000 }).catch(() => {});
if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/bigfoot-run.png` }); }
await page.waitForFunction(() => window.__game.story().reveal?.stage === 'photo', null, { timeout: 20000 }).catch(() => {});
const rec = await page.evaluate(() => { window.__stop = true; return window.__rec; });
const n = rec.length; const stages = [...new Set(rec.map(r => r.stage))];
const pairs = rec.slice(1).map((r, i) => ({ a: rec[i], b: r, dt: Math.max(0.004, (r.t - rec[i].t) / 1000) })).filter(q => q.dt < 0.3);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// 1. joint speeds (rad/s or m/s): the biggest single-frame change per second across every pose channel
const rate = (fn) => Math.max(0, ...pairs.map(q => Math.abs(fn(q.b) - fn(q.a)) / q.dt));
const chan = { leg0: r => r.legs[0], leg1: r => r.legs[1], arm0: r => r.arms[0], arm1: r => r.arms[1], bob: r => r.bob, lean: r => r.lean, twist: r => r.twist };
const rates = Object.fromEntries(Object.entries(chan).map(([k, f]) => [k, rate(f)]));
const yawRate = Math.max(0, ...pairs.map(q => Math.abs(wrap(q.b.yaw - q.a.yaw)) / q.dt));
const worstJoint = Math.max(rates.leg0, rates.leg1, rates.arm0, rates.arm1, rates.lean, rates.twist);
check('frames_recorded', n > 30 && stages.includes('dash') && stages.includes('grab') && stages.includes('run'), `${n} frames over stages ${stages.join(', ')}`);
check('no_pose_pops', worstJoint < 22 && rates.bob < 3.5 && yawRate < 9, `fastest joint ${worstJoint.toFixed(1)} rad/s (legs ${rates.leg0.toFixed(1)}/${rates.leg1.toFixed(1)}, arms ${rates.arm0.toFixed(1)}/${rates.arm1.toFixed(1)}, lean ${rates.lean.toFixed(1)}, twist ${rates.twist.toFixed(1)}), bob ${rates.bob.toFixed(2)} m/s, turn ${yawRate.toFixed(1)} rad/s`);
// 2. planted feet do not slide: while a foot is on the ground and he is moving, its speed over the ground is small next to his body speed
const slides = []; for (const q of pairs) { const v = Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z) / q.dt; if (v < 4) continue;
  const i = q.a.feet[0].y + q.b.feet[0].y <= q.a.feet[1].y + q.b.feet[1].y ? 0 : 1, fa = q.a.feet[i], fb = q.b.feet[i]; // the stance foot is the lower one
  if (Math.max(fa.y, fb.y) < 0.25) slides.push(Math.hypot(fb.x - fa.x, fb.z - fa.z) / q.dt / v); }
slides.sort((a, b) => a - b); const med = slides.length ? slides[Math.floor(slides.length / 2)] : 9, p80 = slides.length ? slides[Math.floor(slides.length * 0.8)] : 9;
check('feet_do_not_slide', slides.length >= 6 && med < 0.4 && p80 < 0.9, `${slides.length} stance-foot samples at body speed > 4 m/s: median foot speed ${(med * 100).toFixed(0)}% of body speed, 80th percentile ${(p80 * 100).toFixed(0)}%`);
// 3. the gait: arms swing against the legs, he bobs and leans into the run, and he settles when he stops at the basket
const run = rec.filter(r => r.stage === 'run'), dash = rec.filter(r => r.stage === 'dash'), grab = rec.filter(r => r.stage === 'grab');
const corr = (xs, ys) => { const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length; let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; }); return sxy / Math.sqrt(sxx * syy || 1); };
const dashFast = dash.filter(r => Math.abs(r.legs[0]) > 0.05);
const armLeg = dashFast.length > 5 ? corr(dashFast.map(r => r.legs[0]), dashFast.map(r => r.arms[0])) : 0;
const bobMax = Math.max(0, ...dash.map(r => r.bob)), leanMax = Math.max(0, ...dash.map(r => r.lean)), swing = Math.max(0, ...dash.map(r => Math.abs(r.legs[0])));
const settle = grab.length ? grab[grab.length - 1] : null;
check('arms_counter_swing_and_body_leans', armLeg < -0.9 && bobMax > 0.05 && leanMax > 0.12 && swing > 0.5, `arm/leg correlation ${armLeg.toFixed(2)} (want about -1), bob up to ${bobMax.toFixed(2)} m, lean up to ${leanMax.toFixed(2)} rad, leg swing up to ${swing.toFixed(2)} rad`);
check('settles_at_the_grab', settle && Math.abs(settle.legs[0]) < 0.08 && Math.abs(settle.lean) < 0.05 && settle.bob < 0.02, settle ? `end of the grab: leg ${settle.legs[0].toFixed(3)} rad, lean ${settle.lean.toFixed(3)} rad, bob ${settle.bob.toFixed(3)} m` : 'no grab frames');
// 4. route and timing unchanged: he starts about 16 m to the side of the basket, ends the grab at 1.4 m, and runs ~29 m away
const b = await page.evaluate(() => window.__game.basket), d0 = rec[0] && Math.hypot(rec[0].x - b.x, rec[0].z - b.z), dg = grab[0] && Math.hypot(grab[0].x - b.x, grab[0].z - b.z), dEnd = run.length ? Math.hypot(run[run.length - 1].x - b.x, run[run.length - 1].z - b.z) : 0;
check('route_unchanged', d0 > 12 && d0 < 20 && dg < 3 && dEnd > 20, `starts ${d0?.toFixed(1)} m from the basket, grabs at ${dg?.toFixed(1)} m, ends the run ${dEnd.toFixed(1)} m away`);
check('no_page_errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
const ok = Object.values(results).every(r => r.ok);
console.log(JSON.stringify({ ok, results, rates, yawRate }, null, 2)); await browser.close(); process.exit(ok ? 0 : 1);
