# EscapeMe — Handoff Brief (v6, 2026-11-12)

## What this is
A digital escape-room game for a bat-mitzvah (Hebrew, RTL). A creator ("במאי") builds a game: picks 5 of 11 puzzle types, fills content about the celebrant, places each stage in a room/object of a 3D house, shares by link. Players roam the house in first person, solve in-room puzzles + overlay mini-games, collect inventory items, and open a locked final target. Scoring, paid hints, answer-reveal, JSON export/import, and a full 2D fallback (when WebGL is blocked) are all implemented.

## Stack & layout
Vite + React + TypeScript + Three.js. `npm install`, `npm run dev`, `npm run build`; `vite.single.config.ts` produces the single-file build. Game types/config in `src/types.ts`; demo game content is fictional ("נועה (דוגמה)") — no real people's data anywhere.

## Product direction (owner's words, non-negotiable)
- The world must look like a REAL, lived-in family home in first person — reference: a gameplay video of free-roam through a photoreal house (living room with a full bookshelf wall, kitchen with openable pantry, doors that open, warm realistic light).
- Structure = "גורדי בהרפתקה מהסרטים" (Compedia, 1998): one overarching goal, clickable/collectible objects, puzzles BOTH embedded in rooms AND as mini-games — "גם וגם".
- Generic house (not a real home). Design quality is the TOP criterion; the owner has rejected v1–v5 rounds on visuals. Gameplay/scoring/creator flow are considered good — do not redesign them.

## Current state (v6)
House: entrance, living room, kitchen+dining, hallway, 2 kids/parents bedrooms, bathroom. 8 Poly Haven CC0 hero models + Kenney CC0 + procedural furniture; bookshelf wall of instanced books; fridge collage; architecture trim (baseboards, architraves, beams). Verified in a headless sandbox via Playwright: full demo playthrough 10/10, 0 console errors, 2D fallback OK. Credits in CREDITS.md (in the v6 package).

## ⚠️ Why the owner is handing this over — REAL-DEVICE failures (2026-11-12)
The owner played v6 on his Android phone and rejected it ("על הפנים"). His screenshots show problems the sandbox playthrough did NOT catch:
1. **Entrance:** the camera ends up INSIDE a giant white bathtub-like object — near-plane/collision failure; half the screen is the inside of one mesh, with stretched gold/pink geometry below. Player spawn/positioning and camera collision are broken on the real device.
2. **Hallway:** the view is swallowed by one huge photographic backdrop texture (vintage film-set photo), with a big flat 2D cartoon tree graphic pasted over it — does not read as a hallway at all. Texture scale/assignment and the flat stage graphics inside the 3D world look wrong.
3. Overall: on the phone it still reads as flat/stylized, far from the realistic reference — and the app renders in a narrow phone column.

## First jobs for whoever continues
- Reproduce on a real phone viewport (touch joystick path, not just desktop WASD + scripted Playwright): fix spawn points, camera collision/clipping, and per-room texture scales.
- Raise house modeling realism toward the reference video (hero rooms: living room bookshelf wall, kitchen).
- Keep: all 11 mini-games, creator flow, scoring/hints, 2D fallback, Hebrew RTL.

---

## v7 update (2026-11-12) — real-device failures diagnosed and fixed

**Root causes found (v6 passed its sandbox test only because the test teleported):**
- The living-room TV zone was sealed by sofa + armchair + bookshelf, the fridge by the dining set, and the bathtub sat directly behind the bathroom door. Collision had a "stuck => free movement" rule, so on a phone the player squeezed through furniture and ended up inside meshes (the "inside a white bathtub" screenshot).
- The house rendered in a small card inside the 480px `.app-shell` column with a fixed 68° vertical FOV: in portrait that is ~35° horizontal, so any object filled the view (the hallway picture, a 1 m film-set still, swallowed the screen; the stage emoji sprite floated over it).
- Touch: the joystick finger also drove camera look (shared pointer state).

**What changed**
- Layout made walkable; `window.__escapeHouse.unreachable()` flood-fills the floor from spawn and must return `[]` (run it after any furniture change). Overlaps are pushed out, never walked through.
- House is full-screen (`position: fixed`), HUD overlays (goal, room, chips, inventory, exit) live inside `House3D`; FOV adapts to aspect; landscape supported; `House3D` got optional `inventory` / `onExit` props.
- Look-drag bound to one pointer id; adaptive pixel ratio when fps < 26; no `backdrop-filter` over the canvas.
- Stage/pickup markers are small sparkles on the object (no emoji billboards / sign boards). Film-set stills removed from the house; hallway "family picture" is the family-at-sunset photo in a matted frame.
- Realism: 13 more Poly Haven CC0 models (TV cabinet, plants, drawers, desk, side table, shelves, mirror, clock, pillows, framed painting, desk lamp), procedural flat TV, daylight windows, shadow light follows the player's room.

**Verified (Playwright, emulated Pixel 7 touch + landscape, software GL):** unreachable `[]`, joystick + second-finger look, pickup -> inventory, locked final target, in-room riddle, overlay stage opens, 2D fallback, 0 console errors. **NOT verified on a physical phone** — frame rate on real GPUs is unmeasured.

**Still stylized / next steps toward the reference video**
- Kenney low-poly pieces remain: kitchen cabinets, fridge, stove, wardrobes, beds, bathroom fixtures, doors, bookshelf units. Replace or rebuild procedurally with PBR materials (kitchen first).
- Lighting is unbaked: 7 point lights + 1 shadow spot. Baked lightmaps / AO would be the biggest remaining realism win.
- Windows are textured planes (no real openings / sun shafts). Hallway is only 1.6 m wide.
- Mini-games, creator flow, scoring were not touched.

---

## v8 (2026-11-12) — baked global illumination (branch `v8-baked-lighting`)

Owner's reference is an Unreal walkthrough of a real Israeli home (GI-lit, night, beige tile floor, white walls, flush ceiling lights). v8 moves toward it:

- **Bake pipeline** (`tools/bake/`): `run.sh` exports the live Three.js scene (`__escapeHouse.exportGLB()`), bakes diffuse direct+indirect light for walls/floors/ceiling in Blender Cycles (`bake.py`, needs `pip install bpy`), denoises with OIDN (`denoise.py`, `pip install oidn`, `apt install libtbb12`) and installs `src/assets/baked/{arch.glb,lightmap.jpg}`. ~6 min on 4 CPU cores at 2048px / 48 spp. **Re-run after any furniture/layout/light change** (furniture shadows are in the lightmap). Light fixtures are listed in `bake.py`.
- Runtime: if the baked files exist, the real-time shell is hidden and the baked mesh (MeshBasicMaterial + lightMap on UV1) is shown; real-time shadows are switched off (cheaper on phones). Without the files the house falls back to real-time lights.
- Art direction: beige ceramic tile everywhere, plain white walls/ceiling, flush ceiling fixtures, night windows; ceiling beams removed.

**Gap to the reference that remains:** furniture is still lit in real time (no GI on it), and Kenney low-poly pieces remain (kitchen, fridge, wardrobes, beds, bathroom, doors, bookshelf units). Next: replace those models, then bake furniture lighting too (per-object lightmaps or vertex AO).

---

## v9 (2026-11-14) — data safety, sharing and director hardening (branch `v9`)

- **Share links** are now `#g=z.<base64url(deflate(JSON))>` (fflate). v8 plain-base64 links still load. Photo uploads are resized to <= 600x450 and compressed to WebP q0.75 under 30 KB (`src/lib/image.ts`) before they reach state / localStorage / the link; a 2400x1800 photo yields a ~46k-char link (WhatsApp limit 65,536). Recordings stay out of links (`stripHeavy`), and the director says so.
- **No silent failures**: `loadConfig()` returns a `notice` (broken / invalid link, corrupt save, storage blocked) shown as a Hebrew banner; `saveConfig()` returns `SaveResult` and every caller surfaces quota errors with a JSON-export action.
- **Validation** (`store.ts`): unique `(room, hotspot)` across stages, hidden items and the final target (`findSpotConflicts`, auto-repair on load, `configProblems` blocks save/export/share/play in the director); duplicate mini-games rejected; riddle options drop empties (fewer than 2 => degrades to a search); codes 3–6 digits, lock UI follows the real length.
- **Director**: occupied objects are disabled + shown as chips; changing room picks the first free object; number inputs clamp on blur.
- Demo: `family-tree` is the full overlay board; photo colour is a true orange `#F28C28`. Timers: target-shooting / hobbies-runner 30 s -> 50 s rounds, par 35 -> 55.
- House3D rebuilds itself after `webglcontextlost` (player position and progress kept). Favicon is an inline data URI.
- **Tests**: `node tools/verify-v9.cjs <dev-url> <big-image.png>` (43 checks, needs the dev server) and `node tools/look-test.cjs <url>`.

## v9.1 (2026-11-14) — owner's phone feedback (branch `v9.1`)
- Movement snagging: body radius 0.32 -> 0.25; dining set and bathtub moved; `__escapeHouse.unreachable(0.38)` must stay `[]` (13 cm spare per side on every route). Coming back from a stage resumes at the same spot (`three/housePose.ts`) instead of the front door. Joystick resets on capture loss / blur.
- Items are re-readable: picking one up opens its note; tapping it in the bag (3D HUD, 2D list, and at in-room puzzles) opens it again.
- Decor that hung across doorways (living painting, entrance mirror/hooks/shelf) moved onto real wall; pendants raised above eye level; free-standing cartoon coat rack removed. Rebaked.
- Tests: `node tools/verify-v91.cjs <url>`.

---

## v10 (2026-11-14) — reliability pass from the QA report (branch `v10-reliability`)

QA report was written against v7 (`6a6205c`); each finding was re-checked on v9.1 before work.

| Finding | State on v9.1 | v10 |
|---|---|---|
| QA-01 partial draft lost | open | Draft (`escapeme.draft.v2`, any completeness + wizard step) is separate from the playable snapshot (`escapeme.lastgood.v2`). Legacy `escapeme.config.v1` is migrated, never deleted. Damaged data is parked under `escapeme.draft.corrupt` and offered as a download. |
| QA-02 collisions | fixed in v9 | plus: a newly selected stage gets a free object immediately |
| QA-03 per-type validation / white screen | open | `src/validation.ts` checks all 11 content shapes; `parseGame` refuses with field paths; `coerceDraft` repairs shapes for editing; `ErrorBoundary` |
| QA-04 unreachable win condition | partly (duplicates) | required item must have a source (stage reward or hidden item) |
| QA-05 refresh loses progress | open | per-game session (`escapeme.session.<gameId>`, id = content hash): results, bag, pickups, notes, carry, play time. Continue / Restart. |
| QA-06 preview ≠ game for in-room | open | preview renders `InRoomPuzzle` with the same sanitised puzzle; overlay editor moved under "מתקדם" |
| QA-07 no way back from a mini-game | open | "חזרה לבית" in every stage; exit to menu keeps the session |
| QA-08 hints / penalties reset | open | carried per unfinished stage (penalties, hints, seconds). Also fixed: wrong code could be charged twice (side effect inside a state updater). |
| QA-09 note unreadable | fixed in v9.1 | persisted in the session |
| QA-10 name personalisation | open | `{שם}` variable in system/template text; leftover template text is a warning with a jump link (no blind replace) |
| QA-11 editing load | open | quick path; one puzzle open at a time (content screen: 16 fields / ~1.9k px vs 89 / 8.8k) |
| QA-12 labels | open | `useId` + `htmlFor` in shared fields, named list rows, labelled dialog |
| QA-13 silent save failure | fixed in v9 | "נשמר" only after a successful write |
| QA-14 link overwrites draft / privacy | open | linked game is played from the URL, never stored as the draft; privacy note says the link is encoded, not encrypted |
| QA-15 total time | open | "זמן פתרון החידות" and "זמן משחק כולל" shown separately; background time not counted |
| QA-16 empty name | partly | trimmed everywhere, inline error, blocks publish only |

One readiness function for everything: `checkReadiness(config) -> { errors, warnings }` (each with path / step / stage). It gates play, share and import — never the saving of a draft.

**Tests**: `npm test` (Vitest, 32) · `npm run test:e2e` (Playwright, starts Vite; 58 checks) · `node tools/verify-v9.cjs`, `tools/verify-v91.cjs`, `tools/look-test.cjs`.

**Not covered** (stated, not assumed): full 3D play-through by normal navigation (only one doorway is walked by joystick under software GL); physical Android / iPhone; the overlay mini-games are not auto-played to completion (the full 2D run uses in-room puzzles for all five stages); screen-reader pass.

**Not done from the brief**: mini-game internal state is not preserved when leaving (the stage restarts from a checkpoint, keeping penalties / hints / time); no practice mode; share stays a self-contained link (a short-link service or cloud storage is a product decision).

**Pilot script (5 new creators, no coaching)**: (1) build a room for a real person from the quick path — time to a playable room; (2) personalise two puzzles — where they stall; (3) hand the link to a player on a phone — time to first success, stuck points, finished without help?; (4) enjoyment 1–5 with the reason. Suggested (unverified) targets: 4/5 creators playable in 5 min; 80% of players finish unaided; median enjoyment 4.

---

## v10.1 — fixes after the independent QA of v10 (branch `v10.1-fixes`, 2026-11-15)

Scope: only the three findings of the independent report (V10-01/02/03), one real bug found while
automating the 3D walk, and tests. No new features.

| Finding | Cause | Fix | Files |
|---|---|---|---|
| V10-01 hints / −15 / time lost on a direct refresh inside a puzzle | The open stage's snapshot was put in React state on `pagehide`; the save effect never ran before unload, so `carry` stayed `{}` | `flushSession()` writes the session synchronously from refs; `persistNow()` is called on hint, penalty, stage enter, back-to-house, exit, every 5 s, `pagehide` and tab hidden. Storage failure changes the on-screen wording (no "saved" claim) | `src/components/Player.tsx`, `src/App.tsx` |
| V10-02 two relatives with the same name → unsolvable tree | Chips were identified by name text, so placing one "דוד" removed both | Chips have their own identity (`s<i>` / `d<i>`); same names are supported and either chip fits either same-name place. Duplicate slot ids block readiness | `src/stages/FamilyTree.tsx`, `family-tree.css`, `src/validation.ts` |
| V10-03 a place with an empty name was accepted | Readiness only required "at least two names" | Every place needs a non-blank name (trim); draft still saves; play/share blocked with a message that names the place and jumps to step 3. Nothing is deleted automatically | `src/validation.ts`, `src/stages/FamilyTree.tsx` |
| New: presses ignored while another finger is on the screen (3D) | Phone browsers send no `click` for a tap made while a second finger is down (thumb on the joystick) | `src/lib/tap.ts` `tapProps()` — press = finger down+up on the control; the follow-up click is swallowed. Used by the 3D action button and the note's close button | `src/lib/tap.ts`, `src/three/House3D.tsx`, `src/components/Player.tsx` |
| Wording | "עוד 1 שלבים", safe label printed twice in the 2D list | "עוד שלב אחד"; label once | `Player.tsx`, `HouseList2D.tsx` |

Behaviour notes: a penalty can no longer be cancelled by a later bonus in the same stage; merely
opening a stage makes the game resumable ("הושלמו 0 מתוך 5"). A mini-game's internal arrangement
still restarts when the stage is left — the screen says so; hints, penalties and time are kept.

### Tests (all run on 2026-11-15, Node 22.23.4, Vite dev server, results as observed)
| Command | Result |
|---|---|
| `npm run build` | OK. Warning kept: `canvasTextures` chunk 617 kB (> 500 kB). Not hidden, limit not raised |
| `npm run lint` | 0 errors, 0 warnings |
| `npm test` | 40 / 40 |
| `npm run test:e2e` | 58 PASS |
| `node tests/session-refresh.e2e.cjs <url>` | 35 PASS (6 scenarios incl. blocked storage, tab hidden) |
| `node tests/family-tree.e2e.cjs <url>` | all PASS |
| `node tests/demo2d.e2e.cjs <url>` — the REAL mixed demo on the 2D route to the open safe | 51 PASS (mouse input) |
| `node tests/nav3d.e2e.cjs <url>` — 3D, real touch events, no teleport/interact hooks | 7 / 7 legs by normal walking, 41.9 m, no stuck events |
| `node tests/independent/independent-regression.cjs <url>` (as received) | the two refresh assertions PASS; duplicate-names FAIL and empty-name crashes — see below |
| `node tests/independent/independent-regression.v10.1.cjs <url>` | 5 / 5 PASS |
| `node tools/verify-v9.cjs <url> <big image>` / `tools/verify-v91.cjs <url>` | 45 PASS / all PASS |

The received script cannot go fully green against any fixed build: for duplicate names it places
one of the two chips and then expects no empty place; for the empty name the game is now refused,
so there is no play button and its `start()` times out. The `.v10.1` copy keeps the scenarios and
pass conditions, places both chips, and checks a refused game on its refusal screen.

### Not tested / open
- Physical Android / iPhone, screen reader: NOT done. No FPS conclusion from software GL (3 fps here).
- The two-finger press fix was reproduced and verified with emulated touch only.
- demo2d uses mouse input; camera path of the photo puzzle, wrong answers inside overlay games not covered.
- 3D walk opens each stage and returns; it does not solve the overlay mini-games in 3D, and the safe is only checked locked.
- Flashlight in 2D: objects can be tapped without lighting them first (observation, unchanged).
- Bookshelf code lock is titled "ערכים שחשובים לי" in the demo (observation, unchanged).
- Node: `engines` now says `^22.12.0 || ^24 || >=26` (Vitest 5 needs it). Node 20 users would need Vitest pinned to ^4 — owner's call.
- Realism gap vs the Unreal reference video remains (low-poly kitchen/beds/doors, furniture not light-baked).
- Passing tests do not show the game is fun; that needs people playing it.

---

## v11 — look of the house + director page (branch `v11-look-and-director`, 2026-11-22)

**House (src/three/houseFurniture.ts new, House3D.tsx, houseDecor.ts, canvasTextures.ts).** About 30 low-poly
Kenney models are no longer used; furniture is now procedural: panelled wardrobes and 7 oak doors with
levers, bunk bed and double bed with bedding, full kitchen run (oven, hob, hood, marble top, light strips),
bathroom fixtures, curtains, rugs, wall art, lamps, plants. Procedural wood/fabric/rug textures with normal
maps. Cheap grounding: merged contact-shadow decals and skirting AO (marked `noExport`, so they never reach
the bake). No walls/doors/lights/hotspots moved; colliders identical except one bean bag in a dead-end corner.
Draw calls ~323 → ~249 (avg), triangles ~169k → ~200k (software-GL counting, not phone data).

**Known gaps:** `tools/bake` NOT re-run — the lightmap still holds shadows of the old furniture (decals hide
part of it); furniture is not in the bake; no real reflections (mirror/glass/TV); bedding folds are simple;
hallway/entrance/living room were touched less (living room still uses the Poly Haven sofa/armchair).

**Director page (src/components/Creator.tsx rewritten, creator/{art,HouseMap}.tsx, creator.css).** Step rail
with 5 tappable dots, sticky bottom dock, step 2 game rows with SVG vignettes and a pick counter, step 3 with a
top-view floor plan (tap piece → room → object), step 4 status pills, step 5 finish screen. Save/validation/share
logic unchanged; existing test ids kept; new ids `creator-dock`, `pick-counter`, `piece-<id>`,
`map-room-<room>`, `map-spot-<room>-<hotspot>`, `room-panel`, `place-final`.
Not done: drag-to-reorder, QR code, `viewport-fit=cover` (safe-area inset has no effect until set in index.html).

**Tests (2026-11-22, final tree):** tsc clean; lint 0; `npm test` 40/40; build OK (canvasTextures chunk 623 kB
warning kept); `npm run test:e2e` 58 PASS; session-refresh, family-tree, demo2d (51) PASS; verify-v9, verify-v91
PASS; look-test PASS; independent-regression.v10.1 5/5; nav3d 7/7 legs, 42.5 m, no stuck events.
**Not tested:** physical phones, screen reader, desktop width, texture memory / FPS on low-end phones.

---

## v11.1 — fixes after three independent QA reports on v11 (branch `v11.1-qa-fixes`, 2026-11-22)

Four engineers worked on disjoint files; the lead then ran everything on a quiet machine.

| Area | Fix | Main files |
|---|---|---|
| Code keypad | LTR layout 1 2 3 / 4 5 6 / 7 8 9 / ⌫ 0; wrong code → shake, red, message, vibration, −15 once | `InRoomPuzzle.tsx` |
| Family tree | visible feedback for wrong/occupied slot; neutral wording | `FamilyTree.tsx` |
| Flashlight | beam ~27 % of width, pick only inside the beam, decoy / dark-tap penalties, a wrong object locks after its first penalty (2D + 3D) | `FlashlightObjects.tsx`, `FlashlightRoom3D.tsx` |
| Scores | signed numbers in `<bdi dir=ltr>`; stage score floored at 0 in the HUD; header "הושלמו X/5"; intro scoring text made accurate; in-room titles by puzzle kind; "(דוגמה)" hidden during play; neutral final wording; 44 px chips, one-line hint button | `Player.tsx`, `ui.tsx`, `HouseList2D.tsx` |
| Director | empty name blocked (inline error); demo name → visible warning + share confirm; one shared status function for steps 4 and 5; file:// warning + JSON export primary; link recipients no longer see the big director button; `hashchange` reloads a `#g=` link | `Creator.tsx`, `validation.ts`, `Home.tsx`, `App.tsx` |
| Race | signs no longer overlap (lanes ±3.55, signs 3.2 wide, 3-line labels, narrower FOV in portrait); car waits for the first input; "מצב פשוט" button → tap version | `LifeOrderRace.tsx`, `LifeOrder.tsx` |
| Size | single file 19.8 → 9.84 MB: meshopt+webp GLBs (props simplified, car at 50 % triangles), WebP for large JPEGs, repeated CSS images hoisted to custom properties, tiles to WebP, self-hosted Heebo/Frank Ruhl woff2 (no external requests). Tools: `tools/optimize-*.{mjs,sh}` (run only on ORIGINAL GLBs). Headroom under 10 MB is only ~160 KB | `vite.single.config.ts`, `src/assets/**` |
| Three.js | `Clock` → `Timer`/performance.now, `PCFSoftShadowMap` → `PCFShadowMap` everywhere; no deprecation warnings | `three/*` |

**Share-link claim (third QA, "D1: link plays default stage content"):** NOT reproduced — with an uploaded
image + edited caption/hint/instructions copied via the real share button and opened in a fresh context,
dev server and single file via file://, the player showed the creator's content. New `tests/sharelink.e2e.cjs`
guards it. Likely cause of their observation (unconfirmed): pasting a link into an already-open tab; now handled.

**Tests (final tree, 2026-11-22):** tsc clean; lint 0 errors; `npm test` 45/45; `npm run test:e2e` 60 PASS;
demo2d 51; playux 34; race 14; director2 all; sharelink all; family-tree all; session-refresh 35;
verify-v9 45 / verify-v91 all; independent-regression.v10.1 5/5; look-test pass; nav3d 7/7 (41.9 m, no stuck).
Test lines changed along the way: demo2d intro/final texts, nav3d bookshelf title + HUD-chip check,
e2e [2]/[13]/getByRole('חיפוש יסודי'), verify-v9 (share confirm dialog, demo name now stripped on home).

**Not tested / open:** physical phones (touch feel, FPS, memory — the 3 fps figures are software GL), screen
reader, desktop width, file:// warning path (tests run over http), car look after 50 % simplification
(seen in race screenshots, no obvious issue), tilt steering. Not done (owner decisions): service worker /
offline, QR code, re-bake of the lightmap for the new furniture, penalty sizes differ per stage (−15/−20/−10),
compass shows "מוכן ✓" without a sensor, a finished game cannot re-open its end screen. About 63 unused
Kenney GLBs and 3 textures remain in `src/assets` (never bundled; safe to delete).

### v11.2 — two bugs from phone screenshots (2026-11-22, same branch)
- **Bathroom doorway covered by tiles:** the lower-wall tile panel (houseDecor in House3D.tsx, `wainscot`) ran straight across the
  entrance-door opening (x 5.12..6.08), so tiles hung in the doorway when the door opened. The north wall is now two panels with the
  opening left free (UVs scaled so the tile size is unchanged). Checked by screenshot.
- **Object from the next room offered through a wall:** in the kitchen at the hallway door the prompt offered "עץ משפחתי" (the picture is in
  the hallway). Prompts for stages, pickups and the final target now require the player to be in that object's room, or inside a doorway
  (< 0.6 m from a door centre). New test `tests/prompt-rooms.e2e.cjs` (kitchen side: not offered; hallway: offered). nav3d 7/7, e2e 60 PASS, unit 45/45.

### v11.3 — fixes from the fourth QA review (2026-11-22, same branch)
- **F01 runner:** the start button said "30 שניות" while the timer ran 50; the label now uses `DURATION_S`.
- **F02 target shooting:** a round with zero correct hits no longer completes the stage; it shows "עוד ניסיון" (retry); penalties stay.
- **Suggestion taken:** the permissions/start screen now has "📋 התחל בתצוגת רשימה" so weak devices can skip the 3D load.
- New test `tests/optional-stages.e2e.cjs` (imports a game with both optional stages via the app's own parser: duration label = timer, idle
  round not solved, retry offered, start-in-list-mode).
- **F03/F04/F05:** no code change — sample-content warnings + share confirmation already exist; file:// vs hosted link and emoji
  rendering (QA's Linux Chrome has no emoji font) need a real-phone / hosted check.
- The QA reviewer did NOT reproduce the earlier "share link loses custom content" claim either.
- Tests: unit 45/45, e2e 60 PASS, demo2d 51, playux 34, director2 / sharelink / family-tree / session-refresh pass, optional-stages pass.

## v12 — "the show" (branch `v12-game-show`, from v11.3)
- `src/show/engine.ts` is pure logic (coins, streaks, stars, boxes, medals, tiers, result codes, league storage); `parts.tsx` UI, `art.tsx` SVG, `certificate.ts` PNG, `show.css` (`sh-*`), `src/lib/sfx.ts` synth. Unit tests `tests/show.test.ts`, E2E `tests/show.e2e.cjs <url> [shots] [2d|3d]`.
- Stage score formula is unchanged; bonuses are added only in `tally()`. The 2D life-order now pays +30 per station like the 3D race.
- Streak / bonus points of an open stage are pending until `finish()`; leaving, refresh or `api.restart()` drops them.
- All penalties reported in one tap are ONE mistake (`burstRef`). A result is frozen in `show.outcome` when the final target opens.
- `leagueId()` hashes the normalised game: any edit starts a new table. League = localStorage + result codes `EM1.…` + challenge links `#g=…&r=…`. No server, codes are not cheat-proof.
- `GameConfig.show` (prizes) is optional; absent keeps old ids and links.
- House: corner assist in the movement step. Before it, walking straight from the front door stopped on the hallway closet (also in v11.3).
- Known, not fixed: a removed league row returns if the same challenge link is reloaded.

## v13 — premium transformation (branch `v13-premium`, from v12)
**Look:** "night cinema". Tokens and components in `src/theme.css` (loaded last): dark chrome, ONE brass accent, paper/wood/cork only for things that exist in the story. Interface icons are `src/ui/icons.tsx`; emoji only as game content. `.wide` on a screen root widens the shell to 1080px, `.bleed` = full width.
**Lobby:** `src/components/Home.tsx` + `home.css`. The personal game stays the main feature; below it the daily card and four room posters.
**Escape rooms:** `src/rooms/`
- `puzzles.ts` pure seeded generators for 8 kinds x 4 levels, proven solvable in `tests/rooms.test.ts`; `hintsFor` = 3 graded hints.
- `rooms.ts` room definitions, difficulties, daily set. `scenes.tsx` drawn rooms (400x520). **The order of the final code is drawn in the scene** (library: height; cinema: 1–4 bulbs; lab: liquid level; observatory: constellation from the brightest star). Moving an object means checking `finalOrder` and the hot-spot boxes.
- `run.ts` stored run `escapeme.run.<room|daily>`; `RoomPlay`, `DailyPlay`, `PuzzleScreen`, `boards.tsx`.
**Progress:** `src/meta/profile.ts`, key `escapeme.profile.v1`. `finishRun()` is the only way to pay XP and is idempotent by run id. Personal games pay through `runId: game-<league entry id>`.
**Settings:** `src/lib/settings.ts` (`escapeme.settings`): music, haptics, calm, big text; sound keeps its old key.
**App:** screens are lazy chunks; the browser back button returns to the lobby (`history.state.esc`).
**Do not edit `src/demo.ts` content:** the game id is a hash of the config, so an edit orphans saved demo sessions and the demo league.

### Regression checklist
`npx tsc -b`, `npx oxlint`, `npx vitest run`, then with a dev server (the e2e files import `/src`, a built preview is not enough): `rooms`, `e2e`, `demo2d`, `playux`, `family-tree`, `optional-stages`, `session-refresh`, `sharelink`, `director2`, `prompt-rooms`, `show … 2d`, `show … 3d`, `race`, `nav3d` (~3 min). `rooms.e2e.cjs <url> <out> <WxH>` also takes the screenshots; run it at 360x740, 740x360 and 1440x900. Real phones, iOS Safari, sound, real FPS and screen readers cannot be checked here.

### v13 QA round (independent) — fixed, with checks in `rooms.e2e.cjs … qa`
Circuit board was mirrored by RTL (`dir="ltr"` on `.bd-grid`; test boards by what is SEEN, not by index) · final lock could open over a new run · director lost the last 600 ms (`flushDraft`) · fast hint taps · misleading vault/scales/order hints · big text on small phones (`--z`: divide viewport units by it) · two tabs (`onRunElsewhere`) · free reset of vault tries / circuit moves (`PuzzleRun.board`) · streak with the clock moved back · damaged dates and stars in storage.
