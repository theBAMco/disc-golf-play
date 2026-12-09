// Turn the view all the way round and throw backwards: every lie, phone touch + keyboard + mouse. Real input events (CDP touch, keyboard, mouse).
// Controls: one finger always pulls back to throw. TWO fingers turn the view (drag sideways = full circle across the screen), pinch zooms, up/down tilts.
// ◀ ▶ buttons and the arrow keys turn too (steady 0.9 rad/s). Right mouse button drags to turn, wheel zooms. Only the power arrow shows the aim.
// Usage: node tests/turnaround.mjs <url> [shotsDir]
import { chromium } from 'playwright-core';
const url0 = process.argv[2] || 'https://thebamco.github.io/disc-golf-play/';
const shots = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const open = async (course, extra = '') => { await page.goto(url0 + (url0.includes('?') ? '&' : '?') + `course=${course}&seed=2026&wind=calm${extra}`); await page.waitForFunction(() => window.__game, null, { timeout: 30000 }); await page.waitForTimeout(800); };
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
const g = (fn, arg) => page.evaluate(fn, arg);
const st = () => g(() => window.__game.state());
const results = {}; const check = (n, ok, d) => { results[n] = { ok: !!ok, detail: d }; };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const center = async sel => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
// along-the-hole component of (p - from): positive = toward the basket, negative = behind
const along = (p, from, hole) => { const fx = hole.basket.x - hole.tee.x, fz = hole.basket.z - hole.tee.z, l = Math.hypot(fx, fz); return ((p.x - from.x) * fx + (p.z - from.z) * fz) / l; };
const settle = () => page.waitForFunction(() => { const gm = window.__game, a = gm.state().yaw, v = gm.view().camYaw; return Math.abs(Math.atan2(Math.sin(a - v), Math.cos(a - v))) < 0.12; }, null, { timeout: 15000 }).then(() => true, () => false);

await open('park');
const hole0 = await g(() => window.__game.hole());
const yaw0 = (await st()).yaw;

// 1. Two fingers dragging sideways turn the view (390 px = a full circle): half a screen right = half a turn left. No throw, no pull.
const Y = 420; let ys = (await st());
await touch('touchStart', [[120, Y], [220, Y]]);
for (let i = 1; i <= 10; i++) { await touch('touchMove', [[120 + i * 19.5, Y], [220 + i * 19.5, Y]]); await page.waitForTimeout(30); }
await touch('touchEnd', []);
let s1 = await st();
const turned = wrap(s1.yaw - ys.yaw);
check('two_finger_drag_turns_180', Math.abs(Math.abs(turned) - Math.PI) < 0.15 && s1.throws === 0 && s1.phase === 'aim' && !s1.pull, `dragged 195 px: aim turned ${(turned * 57.2958).toFixed(0)}° (expect ±180°), throws ${s1.throws}, phase ${s1.phase}`);
check('drag_direction_grabs_world', await (async () => { await touch('touchStart', [[150, Y], [250, Y]]); const a = (await st()).yaw;
  for (let i = 1; i <= 5; i++) { await touch('touchMove', [[150 - i * 10, Y], [250 - i * 10, Y]]); await page.waitForTimeout(30); } await touch('touchEnd', []); const b = (await st()).yaw; return b > a + 0.2; })(), 'dragging left turns the aim right (grab-the-world, like a map)');

// 2. The camera swings round behind the disc and settles facing the new aim; the power arrow is the only aim cue and follows it
const settled = await settle(); const v1 = await g(() => window.__game.view()); const s2 = await st();
check('camera_swings_to_new_aim', settled && Math.abs(wrap(s2.yaw - v1.camYaw)) < 0.12, `aim yaw ${s2.yaw.toFixed(2)}, camera yaw ${v1.camYaw.toFixed(2)}`);
await shot('turnaround-tee-back');

// 3. Pull back with one finger while facing backwards: the disc flies backwards, lands behind the tee; the power arrow points the same way as the aim
await g(() => { const gm = window.__game; gm.selectDisc('driver'); gm.setCurve(0); });
const aimY = (await st()).yaw;
const pf = await g(() => window.__game.pullFor(0.7, 0)); const X0 = 195, Y0 = 380;
await touch('touchStart', [[X0, Y0]]); await touch('touchMove', [[X0 + pf.dx, Y0 + pf.dy * 0.6]]); await touch('touchMove', [[X0 + pf.dx, Y0 + pf.dy]]); await page.waitForTimeout(250);
const ch = await st(); await shot('turnaround-tee-pull');
await touch('touchEnd', []);
await page.waitForFunction(() => window.__game.landed() && window.__game.state().phase !== 'flying', null, { timeout: 60000 }).catch(() => {});
const land = await g(() => window.__game.landed()); const sb = await st();
const back = land ? along(land, hole0.tee, hole0) : null;
check('arrow_follows_turned_aim', ch.phase === 'charging' && ch.arrow && Math.abs(wrap(ch.arrow.yaw - aimY)) < 0.05, `charging with arrow yaw ${ch.arrow?.yaw.toFixed(2)} (aim ${aimY.toFixed(2)})`);
check('touch_throw_backwards_from_tee', land && back < -15 && sb.lastThrow, `real pull-back throw with the view turned round landed ${back?.toFixed(1)} m along the hole from the tee (negative = behind the tee), ${land?.ob ? 'out of bounds → +1 and back to the tee' : 'in play'}`);

// 4. Turn buttons: hold ◀ on the phone and the aim goes all the way round (steady 0.9 rad/s)
await open('park'); const hole1 = await g(() => window.__game.hole()); const b0 = (await st()).yaw;
const [lx, ly] = await center('#aimleft'); await touch('touchStart', [[lx, ly]]); const t0 = Date.now();
await page.waitForFunction(b0 => Math.abs(window.__game.state().yaw - b0) >= Math.PI, b0, { timeout: 20000, polling: 30 }).catch(() => {}); const held = Date.now() - t0;
await touch('touchEnd', []); const b1 = (await st()).yaw;
check('turn_button_goes_round', b0 - b1 >= Math.PI - 0.05, `◀ held ${held} ms: turned ${((b0 - b1) * 57.2958).toFixed(0)}°`);
// ...and a short hold turns at the old 0.9 rad/s (fine aim unchanged)
await open('park'); const q0 = (await st()).yaw; const [rx, ry] = await center('#aimright'); await touch('touchStart', [[rx, ry]]); const tq = Date.now(); await page.waitForTimeout(300); await touch('touchEnd', []); const q1 = (await st()).yaw;
check('short_hold_stays_fine', q1 - q0 > 0.05 && q1 - q0 < 0.9 * ((Date.now() - tq) / 1000) + 0.1, `▶ held ~300 ms: ${((q1 - q0) * 57.2958).toFixed(0)}°`);

// 5. A fairway lie: place the disc on the fairway, turn two-finger and throw backwards (away from the basket and past the tee)
await open('park'); await g(() => { const gm = window.__game; gm.loadHole(0); }); const hole = await g(() => window.__game.hole());
const lieAt = { x: hole.tee.x + (hole.basket.x - hole.tee.x) * 0.55, z: hole.tee.z + (hole.basket.z - hole.tee.z) * 0.55 };
await g(l => { const gm = window.__game; gm.placeDisc(l.x, l.z); gm.selectDisc('driver'); gm.setCurve(0); gm.aimAtBasket(); }, lieAt);
const f0 = await st();
await touch('touchStart', [[100, Y], [200, Y]]);
for (let i = 1; i <= 10; i++) { await touch('touchMove', [[100 + i * 19.5, Y], [200 + i * 19.5, Y]]); await page.waitForTimeout(30); }
await touch('touchEnd', []); const f1 = await st(); const fTurn = Math.abs(wrap(f1.yaw - f0.yaw));
await settle(); await shot('turnaround-fairway-back');
await g(() => window.__game.selectDisc('driver'));
const pf2 = await g(() => window.__game.pullFor(0.6, 0));
await touch('touchStart', [[X0, Y0]]); await touch('touchMove', [[X0 + pf2.dx, Y0 + pf2.dy]]); await page.waitForTimeout(150); await touch('touchEnd', []);
await page.waitForFunction(() => window.__game.landed() && window.__game.state().phase !== 'flying', null, { timeout: 60000 }).catch(() => {});
const land2 = await g(() => window.__game.landed());
const away = land2 ? along(land2, lieAt, hole) : 0;
check('fairway_lie_turns_and_throws_back', fTurn > 3.0 && away < -10, `fairway lie 55% down the hole: turned ${(fTurn * 57.2958).toFixed(0)}°, landed ${away.toFixed(1)} m along the hole from the lie (negative = back toward the tee)`);

// 6. Pinch zooms, two fingers up/down tilt, and the next hole puts the view back (and height back to Normal)
await open('park'); const z0 = await g(() => window.__game.view());
await touch('touchStart', [[150, Y], [250, Y]]);
for (let i = 1; i <= 6; i++) { await touch('touchMove', [[150 - i * 12, Y], [250 + i * 12, Y]]); await page.waitForTimeout(30); }
await touch('touchEnd', []); const z1 = await g(() => window.__game.view());
await touch('touchStart', [[150, Y], [250, Y]]);
for (let i = 1; i <= 6; i++) { await touch('touchMove', [[150, Y - i * 15], [250, Y - i * 15]]); await page.waitForTimeout(30); } await touch('touchEnd', []); const z2 = await g(() => window.__game.view());
check('pinch_zoom_and_tilt', z1.zoom < z0.zoom - 0.1 && z2.tilt > z1.tilt + 0.5, `pinch out: zoom ${z0.zoom.toFixed(2)} → ${z1.zoom.toFixed(2)} (camera closer); two fingers up: tilt ${z1.tilt.toFixed(2)} → ${z2.tilt.toFixed(2)} m higher`);
await g(() => { const gm = window.__game; gm.setHeight('high'); }); const hh = (await st());
await g(() => window.__game.loadHole(1)); const z3 = await g(() => window.__game.view()); const h3 = await g(() => document.getElementById('heightname')?.textContent || null);
const s3 = await st();
check('next_hole_resets_view', z3.zoom === 1 && z3.tilt === 0, `view reset (zoom ${z3.zoom}, tilt ${z3.tilt}); height label now ${h3}`);
await page.waitForTimeout(300); const h4 = await g(() => document.getElementById('heightname')?.textContent);
check('height_back_to_normal', h4 === 'Normal' && (await st()).height === undefined, `height label was High, after the next hole: ${h4}`);

// 7. A single finger still pulls (never turns): one-finger sideways nudge does not change the aim without a throw, and a second finger mid-pull cancels (no throw)
await open('park'); const p0 = await st();
await touch('touchStart', [[X0, Y0]]); await touch('touchMove', [[X0, Y0 + 90]]); await page.waitForTimeout(120);
await touch('touchStart', [[X0, Y0 + 90], [300, 500]]); await touch('touchMove', [[X0, Y0 + 90], [310, 500]]); await touch('touchEnd', []); await page.waitForTimeout(300);
const p1 = await st();
check('second_finger_cancels_pull', p1.throws === 0 && p1.phase === 'aim' && !p1.pull, `second finger mid-pull: throws ${p1.throws}, phase ${p1.phase}`);

// 8. Desktop: arrow keys go all the way round; right-mouse drag turns; wheel zooms; backwards throw lands behind the tee
await ctx.close();
const dctx = await browser.newContext({ viewport: { width: 1100, height: 700 } }); const dp = await dctx.newPage();
dp.on('pageerror', e => errors.push(String(e)));
await dp.goto(url0 + (url0.includes('?') ? '&' : '?') + 'course=river&seed=2026&wind=calm'); await dp.waitForFunction(() => window.__game, null, { timeout: 30000 }); await dp.waitForTimeout(800);
const dg = (fn, a) => dp.evaluate(fn, a);
const d0 = (await dg(() => window.__game.state())).yaw;
await dp.keyboard.down('ArrowRight'); const dt0 = Date.now();
await dp.waitForFunction(d0 => window.__game.state().yaw - d0 >= Math.PI, d0, { timeout: 20000, polling: 30 }).catch(() => {}); const dHeld = Date.now() - dt0; await dp.keyboard.up('ArrowRight');
const d1 = (await dg(() => window.__game.state())).yaw;
check('keys_go_round', d1 - d0 >= Math.PI - 0.05, `ArrowRight held ${dHeld} ms: turned ${((d1 - d0) * 57.2958).toFixed(0)}°`);
await dp.mouse.move(550, 300); await dp.mouse.down({ button: 'right' }); await dp.mouse.move(650, 300, { steps: 6 }); await dp.mouse.up({ button: 'right' });
const d2 = (await dg(() => window.__game.state())); check('right_mouse_drag_turns', Math.abs(d2.yaw - d1) > 0.3 && d2.throws === 0 && d2.phase === 'aim', `right-drag 100 px: ${(((d2.yaw - d1)) * 57.2958).toFixed(0)}°, phase ${d2.phase}`);
const w0 = (await dg(() => window.__game.view())).zoom; await dp.mouse.move(550, 300); await dp.mouse.wheel(0, -300); await dp.waitForTimeout(100); const w1 = (await dg(() => window.__game.view())).zoom;
check('wheel_zoom', w1 < w0 - 0.1, `wheel up: zoom ${w0.toFixed(2)} → ${w1.toFixed(2)}`);
// a keyboard throw straight back from the tee on river hole 1 and on a later hole
const kb = await dg(async () => { const gm = window.__game, out = []; for (const h of [0, 3, 6]) { gm.loadHole(h); const hl = gm.hole(); gm.selectDisc('driver'); gm.setCurve(0); gm.aimAtBasket(); gm.setAim(gm.state().yaw + Math.PI); gm.throwWith(0.8, 0); gm.fastForward(); const l = gm.landed(), fx = hl.basket.x - hl.tee.x, fz = hl.basket.z - hl.tee.z, L = Math.hypot(fx, fz);
  out.push({ h: h + 1, back: ((l.x - hl.tee.x) * fx + (l.z - hl.tee.z) * fz) / L, ob: l.ob, throws: gm.state().throws }); } return out; });
check('throw_back_from_tee_on_holes', kb.every(k => k.back < -15), kb.map(k => `river ${k.h}: ${k.back.toFixed(0)} m behind the tee${k.ob ? ' (OB)' : ''}`).join('; '));
await dctx.close();
check('no_page_errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
console.log(JSON.stringify(results, null, 1)); await browser.close();
process.exit(Object.values(results).every(r => r.ok) ? 0 : 1);
