# ORCHESTRATION.md — แผนให้ Claude Code ทำงานแบบหลายหน้าต่างใน cmux

โปรเจกต์: **Barn to Bank** (repo `MANANDES`) · Phaser 3 + TypeScript + Vite · ทำคนเดียว · เส้นตายจริง 31 ม.ค. 2027 (เป้าส่ง 28 ม.ค.)
อัปเดต: 2026-12-04 · ไฟล์นี้วางที่ root ของ repo (หรือ `docs/ORCHESTRATION.md`) แล้วให้ Lead agent อ่านเป็นอย่างแรก

> ดีไซน์ สโคป และ roadmap ฉบับเต็มอยู่ในโน้ต Obsidian (`02 Game Design`, `03 Scope Tiers`, `06 Roadmap`) ให้คัดลอกสามไฟล์นี้ไว้ใน `docs/design/` ของ repo เพื่อให้ agent ทุกตัวอ่านได้

---

## 0. สรุป 30 วินาที

- ใช้ **หนึ่ง workspace ต่อหนึ่ง agent** ใน cmux ทุกตัวทำงานใน **git worktree แยก** คนละ branch ไม่แย่งไฟล์กัน
- **Lead (Orchestrator)** เป็นหน้าต่างเดียวที่คุยกับคุณ แตกงาน ดูแลบอร์ดงาน และ merge · ตัวอื่นเป็นผู้เชี่ยวชาญ (Engine, Client, Content, City, Art, QA)
- agent ต่างหน้าต่าง **คุยกันตรง ๆ ไม่ได้** สื่อสารผ่านไฟล์: `docs/TASKS.md` (บอร์ดงาน), `docs/CONTRACTS.md` (ข้อตกลงโครงสร้างข้อมูล), `docs/handoff/` (ส่งต่องาน) แล้วคุณเป็นคนกดข้ามหน้าต่าง cmux จะส่องไฟสีฟ้าที่ pane ที่รอคุณ (⌘⇧U = ข้ามไปอันที่ยังไม่อ่าน)
- **เปิดพร้อมกันไม่เกิน 4 หน้าต่าง** (RAM 16 GB + โควตา Claude) · งานสร้างภาพกินแรมหนัก ทำแยกช่วง
- เริ่มด้วย **Phase 0** (Lead ทำคนเดียว: scaffold + สัญญาข้อมูล) ก่อนค่อยเปิดตัวอื่น ไม่งั้นทุกตัวจะเดาโครงสร้างคนละแบบ

---

## 1. หลักการ (กฎของระบบ)

1. **Contracts first** — โครงสร้างข้อมูลกลาง (`src/core/types.ts`, schema ของ `src/content/`) ต้องเสร็จก่อนเปิด agent ที่พึ่งมัน แก้ได้เฉพาะ Lead
2. **เจ้าของโฟลเดอร์ชัดเจน** — agent แก้ได้เฉพาะโฟลเดอร์ของตัวเอง (ตาราง §3) อยากแก้ของคนอื่น = เขียนคำขอใน `docs/handoff/`
3. **ตรรกะเกมไม่พึ่ง Phaser** — `src/core`, `src/rules`, `src/combat`, `src/city`, `src/save` import Phaser ไม่ได้ (บอททดสอบได้โดยไม่เปิดเบราว์เซอร์)
4. **เนื้อหาเป็นข้อมูล** — ศัตรู อุปกรณ์ กฎปฏิกิริยา ข้อความ อยู่ใน `src/content/*.json` ไม่ฝังในโค้ด
5. **งานเล็ก ตรวจได้** — หนึ่งงานใน `TASKS.md` ≤ ~1–2 ชม. มี "เสร็จเมื่อ" ที่รันตรวจได้ (เทสต์ผ่าน/บอทผ่าน/build ผ่าน)
6. **ล็อกสโคป** — ห้ามเพิ่มฟีเจอร์นอก Tier ที่ Lead อนุญาต (ดู `docs/design/03 Scope Tiers.md`) ถ้าเห็นไอเดียดี เขียนลง `docs/IDEAS.md` เฉย ๆ
7. **ไม่พึ่งสถานะในหน้าต่าง** — cmux ไม่คืนสถานะโปรเซสของ agent หลังเปิดแอปใหม่ ทุกอย่างสำคัญต้องอยู่ในไฟล์/commit (ต่อเซสชันเดิมด้วย `claude --continue` หรือ `claude --resume`)
8. **ความลับ** — ห้าม commit key/secret/`.env` ห้ามเรียก API คิดเงินตอนเล่น เกมต้องเล่นฟรีและไม่มีแบ็กเอนด์
9. **ลิขสิทธิ์** — ห้ามอ้างอิง GTA/เกมอื่น/เกมทำฟาร์มที่มีอยู่ใน prompt หรือ asset · ทุก asset ลง `ASSETS.md`

---

## 2. การตั้งค่าครั้งแรก (ทำโดยคุณ ~20 นาที)

```bash
# 1) clone repo ที่สร้างบน GitHub
git clone https://github.com/Chankuz/MANANDES.git && cd MANANDES

# 2) วางไฟล์: CLAUDE.md, ORCHESTRATION.md, docs/design/*.md (คัดลอกจาก Obsidian)
mkdir -p docs/design docs/handoff .claude/skills .claude/agents

# 3) worktree ต่อ agent (วางไว้ข้าง repo ไม่ใช่ข้างใน)
mkdir -p ../MANANDES-wt
for r in engine client content city art qa; do
  git worktree add ../MANANDES-wt/$r -b agent/$r
done
git worktree list
```

**cmux:** กด ⌘N เปิด workspace ใหม่ต่อ agent แล้ว `cd` ไปที่ worktree ของมัน เปลี่ยนชื่อ workspace ให้ตรงบทบาท (เช่น `LEAD`, `ENGINE`, `CLIENT`) แล้วรัน `claude` · ⌘D / ⌘⇧D แบ่ง pane ขวา/ล่าง (เช่น ฝั่งขวาเปิด dev server หรือ browser pane ของ cmux ไว้ดูเกม)

| Workspace | โฟลเดอร์ที่ `cd` | คำสั่ง |
|---|---|---|
| LEAD | `MANANDES/` (main) | `claude` |
| ENGINE | `MANANDES-wt/engine` | `claude` |
| CLIENT | `MANANDES-wt/client` | `claude` + pane ขวา `npm run dev` |
| CONTENT | `MANANDES-wt/content` | `claude` |
| CITY | `MANANDES-wt/city` | `claude` |
| ART | `MANANDES-wt/art` | `claude` (เปิดตัวนี้ทีละอย่าง ดู §9) |
| QA | `MANANDES-wt/qa` | `claude` |

ติดตั้งการแจ้งเตือน: `cmux hooks setup` (ติดตั้ง hook ให้ agent ที่ cmux หาเจอ) ให้ pane ส่องไฟเมื่อ agent รอคุณ

**ทางเลือก (ทดลอง): โหมด teammate ของ cmux** — `cmux claude-teams` รันโหมด teammate ของ Claude Code teammate จะเกิดเป็น split พร้อมแจ้งเตือนอัตโนมัติ ใช้เมื่ออยากให้ Lead สั่งงานสั้น ๆ แบบขนาน (เช่น "สร้าง 3 teammate เขียนเทสต์ให้ 3 โมดูล") **แต่** ยังต้องใช้กฎเจ้าของโฟลเดอร์ใน §1 และควรให้แต่ละ teammate ทำใน worktree ของตัวเอง · แนะนำให้เริ่มด้วยวิธี worktree ด้านบน (คาดเดาได้) แล้วค่อยลอง teams ตอนมีงานที่แยกขาดชัดเจน

---

## 3. ทีม agent และเจ้าของโฟลเดอร์

| รหัส | บทบาท | Branch | แก้ได้เฉพาะ | ห้ามแตะ | ช่วงที่เปิด |
|---|---|---|---|---|---|
| **L** | Lead / Orchestrator | `main` | `docs/`, `CLAUDE.md`, `src/core/types.ts`, `src/content/schema.ts`, config, merge | โค้ดฟีเจอร์ (ยกเว้น scaffold) | ตลอด |
| **E** | Engine | `agent/engine` | `src/core/` (ยกเว้น types), `src/rules/`, `src/combat/`, `tests/engine/` | `src/scenes`, `src/ui`, `public/` | สัปดาห์ 1 → |
| **C** | Client (Phaser) | `agent/client` | `src/scenes/`, `src/ui/`, `src/render/`, `src/audio/`, `index.html`, `vite.config.ts`, `tests/client/` (since 2026-12-05) | `src/core`, `src/rules`, `src/content` | สัปดาห์ 1 → |
| **K** | Content | `agent/content` | `src/content/*.json`, `tools/validate-content.ts`, `docs/content-notes.md` | โค้ดเกม | สัปดาห์ 1 (เบา) → 4 |
| **Y** | City & Save | `agent/city` | `src/city/`, `src/save/`, `tests/city/` | `src/scenes`, `src/rules` | สัปดาห์ 2 → |
| **A** | Art pipeline | `agent/art` | `tools/art/`, `public/assets/`, `palette.json`, `ASSETS.md` | `src/` | สัปดาห์ 1 (ทดสอบโมเดล), 4–7 |
| **Q** | QA / Bots | `agent/qa` | `tests/e2e/`, `tools/bot/`, `docs/qa-reports/` | โค้ดฟีเจอร์ (รายงานบั๊กลง TASKS) | สัปดาห์ 1 → |

> ไฟล์ที่หลายตัวต้องใช้ร่วมกัน (เช่น `package.json`) แก้ผ่าน Lead เท่านั้น เพื่อไม่ให้ merge ชน

---

## 4. โปรโตคอลสื่อสารผ่านไฟล์

### 4.1 `docs/TASKS.md` — บอร์ดงาน (Lead เป็นคนดูแล)

```
| ID | งาน | เจ้าของ | สถานะ | ต้องรอ | เสร็จเมื่อ (ตรวจได้) |
```
สถานะ: `todo` → `doing` → `review` → `done` · agent เปลี่ยนเป็น `doing`/`review` ได้เฉพาะงานของตัวเอง · Lead เป็นคนเปลี่ยนเป็น `done` หลัง merge

### 4.2 `docs/CONTRACTS.md` + `src/core/types.ts`
ข้อตกลง: `Tag`, `Entity`, `Intent`, `Action`, `GameState`, `RuleDef` (กฎปฏิกิริยา), `ContentPack` (ย่าน/ศัตรู/อุปกรณ์/แม่แบบห้อง), `PlayerProfile`, `SaveFile` (มี `schemaVersion`) · เวอร์ชันเลขไว้ที่หัวไฟล์ ถ้าเปลี่ยน ต้องบอกใน `docs/handoff/`

### 4.3 `docs/handoff/<จาก>-to-<ถึง>-<เรื่อง>.md`
ใช้ทุกครั้งที่ต้องการอะไรจากเจ้าของโฟลเดอร์อื่น หรือส่งงานต่อ:
```
# จาก E ถึง C — ต้องการ event การเปลี่ยนสถานะศัตรู
- สิ่งที่ต้องการ: ...
- สัญญา/ฟังก์ชันที่ใช้: ... (ลิงก์ไฟล์:บรรทัด)
- วิธีทดสอบ: ...
- เร่งด่วน: ปกติ/บล็อกงาน
```

### 4.4 `docs/LOG.md`
agent เติม 1–3 บรรทัดเมื่อจบงาน: วันที่ · ID · อะไรเปลี่ยน · ข้อควรระวัง (ใช้ตอนเขียน README และบันทึกการใช้ AI)

---

## 5. Git workflow

- agent ทำใน branch ของตัวเอง **commit เล็ก ๆ บ่อย ๆ** ข้อความสั้นชัด `[E-02] guard patrol + intent`
- **เริ่มทุกงาน:** `git fetch && git merge main` (ดึงของใหม่จาก main) · ถ้ามี conflict → หยุดและเขียน handoff ถึง L
- **จบงาน:** รันเช็ก (§8) ผ่านแล้ว commit, สถานะ `review`, พิมพ์สรุป 3 บรรทัดแล้วหยุดรอ
- **Lead merge:** ใน `MANANDES/` → `git merge --no-ff agent/<role>` → รัน `npm test && npm run build` → ผ่านแล้วค่อยตั้ง `done` · ติด tag ที่หมุดเวลา (`tier0-submittable`, `tier1-freeze`)
- ห้าม force-push main · ห้ามแก้ประวัติที่ merge แล้ว

---

## 6. Prompt เริ่มต้น (วางตอนเปิดแต่ละหน้าต่าง)

### L — Lead
```
You are the LEAD/ORCHESTRATOR for the game "Barn to Bank" (repo MANANDES): a turn-based 2D roguelite heist in the browser (Phaser 3 + TypeScript + Vite), solo hackathon entry due 28 Jan 2027.
Read first: CLAUDE.md, ORCHESTRATION.md, docs/design/*.md.
Your job: (1) Phase 0 scaffold and contracts (see ORCHESTRATION.md §10), (2) keep docs/TASKS.md accurate, (3) write small tasks with checkable "done when", (4) review and merge agent branches, (5) enforce scope tiers and folder ownership.
You do NOT write feature code. Never add features outside the current Tier. Ask me (the human) only for decisions that are irreversible or change scope. Start with Phase 0 and report when contracts v0 are ready.
```

### E — Engine
```
You are the ENGINE agent for Barn to Bank. Worktree: MANANDES-wt/engine, branch agent/engine.
Read: CLAUDE.md, docs/CONTRACTS.md, docs/TASKS.md, docs/design/02 Game Design.md.
You own: src/core (except types.ts), src/rules, src/combat, tests/engine. Pure TypeScript, NO Phaser imports, deterministic with a seeded RNG.
Rules from the design: player moves up to 3 tiles + 1 action per turn; every enemy shows its intent before moving; tag/reaction rules are DATA (src/content/rules.json), not hard-coded.
Workflow: take only tasks tagged E in docs/TASKS.md -> write the test first -> implement -> run `npm test` -> commit small ([E-xx] message) -> set status review -> write a 3-line summary and stop.
Need something from another folder? Write docs/handoff/E-to-<X>-<topic>.md. Do not edit other agents' folders or src/core/types.ts.
```

### C — Client (Phaser)
```
You are the CLIENT agent for Barn to Bank. Worktree: MANANDES-wt/client, branch agent/client.
You own: src/scenes, src/ui, src/render, src/audio, index.html, vite.config.ts.
Rules: Phaser config pixelArt:true, 640x360 internal canvas, integer scaling, desktop keyboard+mouse only. Rendering only: call engine functions, never re-implement game rules. Placeholder art (colored rectangles) is fine until assets exist. UI is drawn in code.
Juice (screen shake, flash, squash/stretch, floating numbers) is welcome but only after the core loop is playable. Audio: Web Audio synthesized SFX, no external audio files without an ASSETS.md row.
Workflow: take tasks tagged C -> run `npm run dev` and look at the result (browser pane) -> commit small ([C-xx]) -> status review -> short summary and stop. Cross-folder needs go to docs/handoff/.
```

### K — Content
```
You are the CONTENT agent for Barn to Bank. Worktree: MANANDES-wt/content, branch agent/content.
You own: src/content/*.json, tools/validate-content.ts, docs/content-notes.md.
Create data only, validated against src/content/schema.ts: enemy defs, tool defs, reaction rules, ASCII room templates (10-12), city countermeasures, headlines/dossier lines (~30), farmer barks (~40), bank letters.
Tone: light comedy, farmer vs big bank, no real bank/brand names, no references to GTA or other games, no real people. Write Thai UI text only if the design says so; default English strings with a key per line so they can be translated.
Always run `npm run validate:content` before committing. Commit small ([K-xx]).
```

### Y — City & Save
```
You are the CITY & SAVE agent for Barn to Bank. Worktree: MANANDES-wt/city, branch agent/city.
You own: src/city, src/save, tests/city. Pure TypeScript, no Phaser.
Implement: player profile (favorite route, tool/tag usage ratio, noise, pace, greed), a multi-armed bandit (Thompson sampling, Beta distributions) choosing 2 of 6 city countermeasures per heist with a seeded RNG, reward update after each heist, dossier data model, judge-mode sample profiles (sneaky / chaotic-animals / greedy), and localStorage saving with try/catch + in-memory fallback + schemaVersion.
Tests must show that the three sample profiles lead to different countermeasures. No backend, no network calls. Commit small ([Y-xx]).
```

### A — Art
```
You are the ART PIPELINE agent for Barn to Bank. Worktree: MANANDES-wt/art, branch agent/art.
You own: tools/art, public/assets, palette.json, ASSETS.md.
Hardware: MacBook Pro M4, 16 GB RAM. Use mflux (4-bit) with FLUX.2 klein 4B; Z-Image Turbo is the comparison model. Generate at 512-768 px, then pipeline: remove background -> nearest-neighbour downscale to 32 px (bosses 64 px) -> force the 28-colour palette in palette.json -> outline -> sprite sheet + JSON -> palette swaps per district.
Check CLI flags with --help before using them. Never put a game, artist or brand name in a prompt. Every asset gets a row in ASSETS.md (tool, version, licence, date, prompt, seed) - use the hackathon-asset-log skill if available. Do not download anything not named in the task; tell me the filename, source and size before downloading.
```

### Q — QA / Bots
```
You are the QA agent for Barn to Bank. Worktree: MANANDES-wt/qa, branch agent/qa.
You own: tests/e2e, tools/bot, docs/qa-reports. You do not fix feature code - you report bugs as rows in docs/TASKS.md (tag the owner) with repro steps and seed.
Build: (1) a headless runner that plays the pure engine with a seed, (2) three bots (sneaky / chaotic / greedy), (3) Playwright smoke test that loads the built game, plays a few turns and fails on console errors, (4) balance reports (run length target 8-10 min, win/lose rates). Use the web-game-playtest skill for browser checks if available. Commit small ([Q-xx]).
```

---

## 7. Skills, subagents และ hooks

### 7.1 Skills ที่ใช้อยู่แล้ว (บัญชี Claude ของคุณ)
| Skill | ใช้กับ | ใช้เมื่อ |
|---|---|---|
| `hackathon-asset-log` | A, L | ทุกครั้งที่เพิ่ม asset และก่อนเขียนหัวข้อ AI ใน README |
| `web-game-playtest` | Q, L | ก่อน merge เข้า main ทุกหมุดเวลา |
| `grill-me` / `grilling` | L (กับคุณ) | ตัดสินใจดีไซน์ที่ยังกำกวม |
| `engineering:testing-strategy`, `engineering:code-review`, `engineering:debug`, `engineering:documentation` | Q / L | วางเทสต์ รีวิวก่อน merge ดีบั๊ก เขียน README |
| `video-making`, `pdf` / `pptx` | L | สัปดาห์ 8: เทรลเลอร์และ PDF |

> **ตรวจก่อน:** ใน Claude Code พิมพ์ `/skills` ดูว่ามองเห็นครบไหม ถ้าไม่ครบ ให้คัดลอกโฟลเดอร์ skill ไปไว้ที่ `.claude/skills/<ชื่อ>/SKILL.md` ใน repo

### 7.2 Skills ประจำโปรเจกต์ (ให้ Lead สร้างใน `.claude/skills/` ตอน Phase 0)

**`add-reaction-rule/SKILL.md`**
```
---
name: add-reaction-rule
description: Use when adding or changing a tag/reaction rule for the Barn to Bank engine.
---
1. Add or edit the rule in src/content/rules.json (data only; follow RuleDef in src/core/types.ts).
2. Add a test in tests/engine/rules/ covering: the rule firing, the rule NOT firing, and one interaction with an existing rule.
3. Run `npm test` and `npm run bot -- --seeds 50`; no crashes, no infinite loops.
4. Update the rules table in docs/design/02 Game Design.md only if the Lead approved a scope change.
```

**`add-content-pack/SKILL.md`**
```
---
name: add-content-pack
description: Use when adding an enemy, tool, room template, district or text pool.
---
1. Copy the nearest existing entry in src/content/; keep keys stable.
2. Run `npm run validate:content` until it passes.
3. If it needs a new sprite, add an A-task to docs/TASKS.md instead of inventing a file name.
4. Add the entry to docs/content-notes.md (one line: what it counters).
```

**`run-art-pipeline/SKILL.md`**
```
---
name: run-art-pipeline
description: Use when generating or converting sprites with the local image model.
---
1. Check free RAM first (close other apps); generate 5-10 candidates at 512-768 px with the fixed prompt template.
2. Ask the human to pick; run tools/art/pipeline on the pick (bg removal -> 32 px nearest -> 28-colour palette -> outline -> sheet).
3. Verify with tools/art/check-palette (fails if any pixel is outside palette.json).
4. Log tool, version, licence, date, prompt, seed in ASSETS.md (hackathon-asset-log).
```

**`integrate-and-verify/SKILL.md`** (Lead ใช้ก่อน merge)
```
---
name: integrate-and-verify
description: Use before merging an agent branch into main.
---
1. git merge --no-ff agent/<role>
2. npm test && npm run validate:content && npm run build
3. npm run bot -- --seeds 100 (all three bots finish without error)
4. Run the web-game-playtest skill on the built game; read console errors and FPS.
5. Only then mark the task done in docs/TASKS.md and add a line to docs/LOG.md.
```

### 7.3 Subagent (ใน session เดียว) — `.claude/agents/reviewer.md`
```
---
name: reviewer
description: Read-only reviewer. Use after a feature is finished, before merge.
tools: Read, Grep, Glob, Bash
---
Review the diff against main for: Phaser imports in pure-logic folders, hard-coded content that should be data, missing tests, secrets, scope creep beyond the current Tier, and assets missing from ASSETS.md. Report findings ranked by severity. Do not edit files.
```

### 7.4 สิทธิ์ความปลอดภัย — `.claude/settings.json`
```json
{
  "permissions": {
    "deny": ["Read(./.env)", "Read(./.env.*)", "Read(./secrets/**)"]
  }
}
```
(และ `.gitignore` กัน `.env`, `node_modules`, `dist`, น้ำหนักโมเดล, `*.safetensors`) · ตรวจรูปแบบการตั้งค่าจากเอกสาร Claude Code เวอร์ชันที่ติดตั้ง

---

## 8. คำสั่งมาตรฐานที่ทุก agent ต้องมี (Lead สร้างใน Phase 0)

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run dev` | เปิดเกม (Vite) |
| `npm run build` | build สำหรับโฮสต์สแตติก |
| `npm test` | เทสต์หน่วยของตรรกะ (Vitest) |
| `npm run validate:content` | ตรวจ JSON เนื้อหากับ schema |
| `npm run bot -- --seeds N` | บอทเล่นอัตโนมัติ N seed แล้วสรุปผล |
| `npm run e2e` | Playwright smoke test |
| `npm run check` | รวม test + validate + build (ใช้ก่อนส่งงานทุกครั้ง) |

> เครื่องมือที่พึ่งเบราว์เซอร์/โมเดล (Playwright, mflux) ติดตั้งแยกตามเอเจนต์ที่ใช้ อย่าใส่ในขั้นตอนที่ทุกคนต้องรัน

---

## 9. ทรัพยากรเครื่อง (MacBook M4, 16 GB)

- ช่วงปกติ: LEAD + 2–3 ตัว (ENGINE, CLIENT, QA) พอ · CONTENT/CITY เปิดเมื่อมีงานจริง ปิด workspace ที่ไม่ใช้
- **ART ทำทีละงานและแยกช่วง:** ปิด agent/เบราว์เซอร์อื่นก่อนสร้างภาพ (mflux 4-bit กินแรมมาก) หรือรันตอนที่เหลือแค่ LEAD
- โควตา Claude: งานหนักอ่านเยอะ (Lead รีวิว) เก็บไว้ทำเป็นรอบ ไม่ต้องให้ทุกตัวอ่านทั้ง repo ทุกครั้ง (CLAUDE.md ให้ชี้เฉพาะไฟล์ที่ต้องอ่าน)
- cmux ไม่คืนโปรเซสหลังปิดแอป → ก่อนปิดเครื่องให้ทุกตัว commit และเขียน `docs/LOG.md`

---

## 10. ลำดับการทำงาน (ตาม Roadmap สัปดาห์ 1 → 2)

### Phase 0 — Lead ทำคนเดียว (ครึ่งวันแรก)
- [ ] scaffold Vite + TS + Phaser, `.gitignore`, `CLAUDE.md`, โฟลเดอร์ตาม §3, สคริปต์ตาม §8 (ของที่ยังไม่มีให้เป็น stub ที่ผ่าน)
- [ ] `src/core/types.ts` + `docs/CONTRACTS.md` v0 (Tag, Entity, Intent, Action, GameState, RuleDef, ContentPack, PlayerProfile, SaveFile)
- [ ] `src/content/schema.ts` + ไฟล์ตัวอย่างอย่างละ 1 รายการ
- [ ] skills §7.2, subagent §7.3, settings §7.4
- [ ] seed `docs/TASKS.md` (ด้านล่าง) · commit บน main · สร้าง worktree ตาม §2

### Phase 1 — สัปดาห์ 1 (เปิด E, C, Q + K เบา ๆ; A ทำทดสอบสั้น ๆ ตอนเครื่องว่าง)
| ID | งาน | เจ้าของ | ต้องรอ | เสร็จเมื่อ |
|---|---|---|---|---|
| L-01 | scaffold + สคริปต์ + CLAUDE.md | L | — | `npm run check` ผ่านบนโปรเจกต์ว่าง |
| L-02 | contracts v0 + schema | L | L-01 | typecheck ผ่าน, CONTRACTS.md เขียนครบ |
| E-01 | กริด + เทิร์น (เดิน ≤3 + 1 การกระทำ) | E | L-02 | เทสต์ผ่าน: เดิน 4 ช่องถูกปฏิเสธ, 1 action/turn |
| E-02 | ยาม 1 ตัว: ลาดตระเวน + แสดงเจตนา (intent) | E | E-01 | เทสต์: intent ตรงกับการเดินจริง 100 seed |
| C-01 | config Phaser 640×360 pixelArt + integer scaling | C | L-01 | เห็นกริดบนจอ ไม่เบลอ ปรับขนาดหน้าต่างแล้วยังคม |
| C-02 | วาดกริด คลิกเดิน แสดงลูกศร intent (placeholder) | C | E-02, C-01 | เล่นได้: เดิน 1 ตา ยามขยับตามลูกศร |
| K-01 | ข้อมูลตัวอย่าง: ยามห้าง, หุ่นไล่กา, ไก่ + ห้อง ASCII 3 แบบ | K | L-02 | `validate:content` ผ่าน |
| Q-01 | headless runner + บอทตัวแรก + Playwright smoke | Q | E-02 | บอทเล่นจบรอบเล็ก 50 seed, smoke test ไม่มี console error |
| A-01 | สคริปต์ทดสอบ klein 4B vs Z-Image ด้วย prompt ชุดเดียวกัน | A | — (เครื่องว่าง) | ภาพตัวอย่าง 5 ใบต่อโมเดล + บันทึกใน ASSETS.md |
| **H-01** | **คุณ:** ดาวน์โหลดน้ำหนักโมเดลสำรอง + จดแหล่งที่มา | คุณ | — | ไฟล์อยู่ในเครื่อง + ลิงก์ใน ASSETS.md |
| **H-02** | **คุณ:** ถาม Discord (AI ต้องอยู่ในเกมไหม · ใช้โค้ดเก่าได้ไหม · น้ำหนักคะแนน) | คุณ | — | มีคำตอบหรือบันทึกว่ายังไม่ตอบ |
| **H-03** | **คุณ:** โปรไฟล์ Event Hub + สร้างทีมเดี่ยว | คุณ | — | ติ๊กถูกในเช็กลิสต์ |

**ประตูสิ้นสัปดาห์ 1:** เล่นได้บนกริด (เดิน + ยาม + ลูกศร) และบอทผ่านบน seed เดิมซ้ำได้ → ค่อยเปิด Y (City) และ K เต็มกำลัง

### Phase 2 — สัปดาห์ 2–3 (หมุนตามกลไกเต็ม)
- E: เอนจินแท็ก/ปฏิกิริยา 8 ข้อ → อุปกรณ์ 7 ชิ้น → กรวยสายตา/เสียง/heat → ศัตรู 8 แบบ → ใจ/ความโลภ/ฉากหนี
- K: ศัตรูและอุปกรณ์ครบ + แม่แบบห้อง 10–12 + ตัวสร้างห้องด้วย seed (ร่วมกับ E)
- C: HUD, เมนู, ฉากสรุป, placeholder → เตรียมรับ asset จริง
- Y: save (localStorage) → โปรไฟล์ → bandit (ทดสอบ 3 โปรไฟล์ต่างกัน)
- Q: บอทปรับสมดุล รายงานความยาวรอบ (เป้า 8–10 นาที)

### Phase 3 → ตาม Roadmap
สัปดาห์ 4–5 (Tier 0 เสร็จ 8 ม.ค.), 6–7 (Tier 1, ฟรีซ 22 ม.ค.), 8 (ส่งงาน) ใช้ตารางเดิมใน `docs/design/06 Roadmap.md` — Lead แตกเป็นงานใน TASKS.md ต่อสัปดาห์ (แตกล่วงหน้าไม่เกิน 1 สัปดาห์)

---

## 11. กิจวัตรประจำวัน

**เริ่มวัน (5 นาที):** เปิด LEAD → ให้สรุปจาก `TASKS.md` + `LOG.md` ว่าเมื่อวานเสร็จอะไร วันนี้ใครทำอะไร มีอะไรบล็อก → เปิดเฉพาะหน้าต่างที่มีงาน
**ระหว่างวัน:** เห็นไฟสีฟ้า (⌘⇧U) → ตอบ agent → ถ้างานเสร็จ ส่งต่อให้ LEAD merge
**จบวัน (5 นาที):** ทุก agent commit + เขียนบรรทัดใน `LOG.md` → LEAD merge ที่ผ่าน `integrate-and-verify` → อัปเดต TASKS.md → ปิดหน้าต่างที่ไม่ใช้
**ทุกวันศุกร์:** ให้ LEAD สรุปเทียบ Roadmap (ตรงตามประตูวันที่ไหม ต้องตัดสโคปตามกฎการตัดไหม) แล้วอัปเดตโน้ต Obsidian

---

## 12. ธงแดง — ให้ Lead หยุดและถามคุณ

- ต้องการเพิ่มฟีเจอร์นอก Tier ปัจจุบัน / ต้องเปลี่ยน contracts ที่ agent อื่นใช้อยู่
- ต้องดาวน์โหลดไฟล์ใหญ่/ติดตั้งแพ็กเกจที่ไม่อยู่ในแผน (บอกชื่อไฟล์ แหล่ง ขนาดก่อน)
- ต้องใช้บริการภายนอกที่คิดเงินหรือต้องใช้ key
- พบใบอนุญาตที่ไม่ชัดของเครื่องมือ/โมเดล/asset
- ภาพหรือข้อความที่ AI สร้างดูคล้ายตัวละคร/แบรนด์/เกมที่มีอยู่
- เกินกำหนดประตูวันที่ใน Roadmap เกิน 2 วัน

---

## 13. สิ่งที่ต้องตรวจเอง (ไม่ยืนยัน)

- `cmux claude-teams`: README ของ cmux ระบุว่ามีคำสั่งนี้ แต่ไม่ได้ระบุเงื่อนไขเพิ่ม · โหมด teammate ของ Claude Code อาจเป็นฟีเจอร์ทดลอง → ตรวจเอกสาร Claude Code เวอร์ชันของคุณก่อน
- คำสั่ง cmux สำหรับสร้าง workspace/split/ส่งคีย์จากสคริปต์: README บอกว่ามี CLI/socket API แต่ไม่ได้แสดงไวยากรณ์ → ดู `cmux --help` หรือ cmux.com/docs ก่อนจะเขียนสคริปต์เปิดทุกหน้าต่างอัตโนมัติ
- ชื่อ skill/subagent/รูปแบบ `.claude/settings.json` ตรวจกับ Claude Code ที่ติดตั้งจริง
- flag ของ mflux เปลี่ยนตามเวอร์ชัน → ให้ ART agent เช็ก `--help` ก่อนใช้
- ใบอนุญาตโมเดลภาพ/เสียง ตรวจ model card ซ้ำก่อนใช้จริง (ดู `08 Copyright and Assets`)
- cmux ใช้ใบอนุญาตโอเพนซอร์สตามที่ repo ระบุ (ตรวจไฟล์ LICENSE) — เป็นแค่เครื่องมือ ไม่เกี่ยวกับเกมที่ส่งงาน

แหล่งข้อมูล cmux: github.com/manaflow-ai/cmux (README)
