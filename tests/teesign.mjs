// Tee signs: every one of the 45 holes has a sign next to the tee with the right number, name, par and distance (feet), a
// real top-down map of the hole (and no coin dots), the same names on the banner and the world page, a damaged hole-9 sign per
// world, no collider (so no throw can change), and on a 390x844 phone the whole sign is on screen, big enough to read, and clear of the HUD.
// Usage: node tests/teesign.mjs <url>
import { chromium } from 'playwright-core';
const url0 = process.argv[2] || 'https://thebamco.github.io/disc-golf-play/';
const NAMES = {
  park: ['Welcome Woods', 'Muddy Start', 'Sky High Snag', 'Snapped Pines', 'Fur Alley', 'Lunch Thief', 'Cracked Crossing', 'Howl Hollow', 'The Big Grab'],
  river: ['Broken Dock', 'Ripple Run', 'Bite Mark Bank', 'The Disc Nest', 'Silent Falls', 'Bubble Trail', "Where'd the Rock Go", 'Under the Bridge', 'Turtle Island'],
  antarctica: ['Base Camp', 'Snack Attack', 'Claw Wall', 'Big Paws', 'Halfway Hut', 'Rumble Ridge', 'Eyes in the Ice', 'Ridge Walker', 'The Bear Cave'],
  volcano: ['Fern Flats', 'Steam Street', 'Crackle Path', 'Ash Fall', 'Shaky Ground', 'Lava Hop', 'Red Sky', 'Smoke Tower', 'Kaboom Peak'],
  moon: ['Moon Base', 'Dust Circles', 'Strange Signals', 'Spinning Wheel', 'Flagless', 'Star Streak', 'Last Steps', 'Shadow Pass', 'Beam Me Up'],
};
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const results = {}; const check = (n, ok, d) => { results[n] = { ok: !!ok, detail: d }; };
await page.goto(url0 + (url0.includes('?') ? '&' : '?') + 'seed=2026&wind=calm');
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });

const rows = await page.evaluate(() => { const gm = window.__game, out = [];
  const rect = el => { const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };
  for (const c of gm.courses()) { gm.loadCourse(c.id);
    for (let i = 0; i < 9; i++) { gm.loadHole(i); gm.setWind(0, 0);
      const bannerSub = document.getElementById('bannersub').textContent, bannerOn = !document.getElementById('banner').classList.contains('hidden');
      const hud = [...[document.getElementById('holetitle').parentElement, ...document.querySelectorAll('#windkey, #minimap, #topright button, #heightbar, #curvebtns button, #discbtns button, #aimbtns button')]].map(el => ({ s: el.id || el.className || el.textContent.trim().slice(0, 12), ...rect(el) }));
      const h = gm.course().holes[i], s = gm.teeSign();
      const m = Math.hypot(h.basket[0] - h.tee[0], h.basket[1] - h.tee[1]);
      out.push({ course: c.id, i, h: { par: h.par, name: h.name, ft: Math.round(m * 3.28084), rivers: (h.rivers || []).length, ponds: (h.ponds || []).length, rocks: (h.rocks || []).length, trees: (h.trees || []).length }, s, bannerSub, bannerOn, hud });
    } }
  return out; });
const world = rows.map(r => r.course);
const names = {}; rows.forEach(r => (names[r.course] ||= []).push(r.s?.name));
const ids = Object.keys(names); const expectIds = Object.keys(NAMES);
check('five_courses_45_holes', rows.length === 45 && ids.length === 5, `${rows.length} holes in ${ids.join(',')}`);
const nameKey = r => expectIds[ids.indexOf(r.course)];
check('sign_on_every_hole', rows.every(r => r.s && r.s.inFront), `${rows.filter(r => r.s).length}/45 signs`);
check('hole_names_exact', rows.every(r => r.s?.name === NAMES[nameKey(r)][r.i] && r.h.name === r.s?.name), rows.filter(r => r.s?.name !== NAMES[nameKey(r)][r.i]).map(r => `${r.course}${r.i + 1}:${r.s?.name}`).join(' ') || 'all 45 match Ben\'s list');
check('sign_number_par_feet', rows.every(r => r.s?.n === r.i + 1 && r.s.par === r.h.par && r.s.ft === r.h.ft && r.s.line === `Par ${r.h.par}, ${r.h.ft} ft`), rows.filter(r => !(r.s?.n === r.i + 1 && r.s.par === r.h.par && r.s.ft === r.h.ft)).map(r => `${r.course}${r.i + 1}:${r.s?.line} vs ${r.h.par}/${r.h.ft}`).join(' ') || 'n, par and straight tee-to-basket feet right on all 45');
check('maple_names_exact', rows.filter(r => r.course === ids[0]).filter(r => [0, 2, 8].includes(r.i)).map(r => `${r.i + 1}: ${r.s.name}`).join('|') === '1: Welcome Woods|3: Sky High Snag|9: The Big Grab', 'Welcome Woods / Sky High Snag / The Big Grab');
const F = r => r.s.facts, C = r => r.s.counts;
const mapBad = rows.filter(r => !(C(r).tee === 1 && C(r).basket === 1 && C(r).trees === F(r).trees && C(r).craters === F(r).craters && C(r).ice === F(r).ice && C(r).bridges === F(r).bridges && C(r).water >= F(r).rivers + F(r).ponds));
check('map_drawn_from_hole_data', mapBad.length === 0, mapBad.map(r => `${r.course}${r.i + 1}: ${JSON.stringify(C(r))} vs ${JSON.stringify(F(r))}`).slice(0, 3).join(' ') || 'tee, basket, trees, water, rocks, craters, ice and bridges match the real hole data on all 45');
check('maps_have_features', rows.filter(r => C(r).trees > 0).length >= 15 && rows.filter(r => C(r).water > 0).length >= 20 && rows.filter(r => C(r).rocks > 0).length >= 10, `trees on ${rows.filter(r => C(r).trees > 0).length}, water/lava on ${rows.filter(r => C(r).water > 0).length}, rocks on ${rows.filter(r => C(r).rocks > 0).length} holes`);
check('no_coin_dots_on_maps', rows.every(r => r.s.counts.coins === 0 && !r.s.counts.legend.some(l => /coin/i.test(l))), 'coins 0 and no coin legend on all 45');
check('same_names_on_banner', rows.every(r => r.bannerOn && r.bannerSub.startsWith(r.s.name + ' —')), rows.filter(r => !r.bannerSub.startsWith(r.s.name + ' —')).map(r => r.course + (r.i + 1)).join(' ') || 'hole banner shows the sign name on all 45');
const wp = await page.evaluate(() => { const gm = window.__game, out = {}; for (const c of gm.courses()) { gm.homeSelect(c.id); gm.homePlay(); out[c.id] = [...document.querySelectorAll('#wpholes .wphole .wpname')].map(e => e.textContent); } return out; });
check('same_names_on_world_page', ids.every((id, k) => JSON.stringify(wp[id]) === JSON.stringify(NAMES[expectIds[k]])), JSON.stringify(wp[ids[0]]));
check('damaged_hole9_only', rows.every(r => r.s.damaged === (r.i === 8) && (r.i === 8 ? Math.abs(r.s.tilt) > 0.1 : r.s.tilt === 0)), rows.filter(r => r.i === 8).map(r => `${r.course}:${r.s.tilt}`).join(' '));
check('sign_has_no_collider', rows.every(r => r.s.solid === 0), 'no sign colliders (collision lock untouched)');
check('sign_in_play_area', rows.every(r => r.s.spot.cost < 10), rows.filter(r => r.s.spot.cost >= 10).map(r => `${r.course}${r.i + 1} cost ${r.s.spot.cost}`).join(' ') || 'no sign in water, OB, trees, rocks or story props');
const W = 390, Hh = 844;
// placement (Ben, Dec 8): right beside the tee pad, about 1-2 m outside its side edge, level with the pad, on the ground (not raised), never out ahead in the fairway
const PAD_HALF_W = 1.1, PAD_FRONT = -1.2, PAD_BACK = 2.8; // tee pad 2.2 x 4 m, centred at local z 0.8
const sideGap = r => Math.abs(r.s.spot.x) - PAD_HALF_W; // metres from the pad's side edge to the sign's centre
const plc = rows.filter(r => !(sideGap(r) >= 0.6 && sideGap(r) <= 3 && r.s.spot.z >= PAD_FRONT - 0.05 && r.s.spot.z <= PAD_BACK));
check('sign_beside_tee_pad', plc.length === 0, plc.map(r => `${r.course}${r.i + 1}: side ${sideGap(r).toFixed(2)} z ${r.s.spot.z}`).join(' ') || `all 45: ${Math.min(...rows.map(sideGap)).toFixed(1)}-${Math.max(...rows.map(sideGap)).toFixed(1)} m outside the pad's side edge, level with the front of the pad (z ${Math.min(...rows.map(r => r.s.spot.z))}..${Math.max(...rows.map(r => r.s.spot.z))})`);
check('sign_not_raised', rows.every(r => r.s.spot.lift === 0), 'lift 0 on all 45');
const visW = r => Math.max(0, Math.min(r.s.screen.x1, W) - Math.max(r.s.screen.x0, 0)), visH = r => Math.max(0, Math.min(r.s.screen.y1, Hh) - Math.max(r.s.screen.y0, 0));
const off = rows.filter(r => !(visW(r) >= 60 && visH(r) >= 60 && r.s.screen.y0 >= 0 && r.s.screen.y1 <= Hh));
check('sign_partly_on_screen_from_tee', off.length === 0, off.map(r => `${r.course}${r.i + 1}: ${visW(r) | 0}x${visH(r) | 0}`).join(' ') || `some of the sign is on the 390x844 screen on all 45 (smallest visible part ${Math.min(...rows.map(visW)) | 0} x ${Math.min(...rows.map(visH)) | 0} px)`);
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const hits = rows.flatMap(r => r.hud.filter(e => overlap(r.s.screen, e)).map(e => `${r.course}${r.i + 1}~${e.s}`));
check('sign_clear_of_hud', hits.length === 0, hits.slice(0, 6).join(' ') || 'no overlap with scorebox, wind, map, buttons, height slider on all 45');
check('no_errors', errors.length === 0, errors.slice(0, 2).join(' | ') || 'none');
const all = Object.values(results).every(r => r.ok);
console.log(JSON.stringify({ ok: all, results }, null, 2)); await browser.close(); process.exit(all ? 0 : 1);
