// Tests for the Toy Code Builder. Run them on your computer:
//
//     cd tools/toy_builder/test
//     npm install          (once, to download Blockly for the tests)
//     npm test
//
// The tests:
//   1. generate code.py from each example project and run it on fake
//      hardware (tests/desktop/run_with_fake_hardware.py), so a change to the
//      library that breaks the builder's code is caught
//   2. check that reopening a generated code.py gives back the same toy
//   3. check that common mistakes are reported with a clear message
//   4. check the workspace behaviour: unique names, free pins, renaming

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

globalThis.Blockly = require("blockly");
const Blockly = globalThis.Blockly;
// The on-screen workspace knows whether a block is being dragged; the
// headless one used in these tests doesn't. Nothing is ever dragged here.
if (!Blockly.Workspace.prototype.isDragging) Blockly.Workspace.prototype.isDragging = () => false;
for (const file of ["catalog.js", "blocks.js", "generator.js", "samples.js"]) {
  require(path.join(__dirname, "..", file));
}
const ToyBuilder = globalThis.ToyBuilder;

const repo = path.join(__dirname, "..", "..", "..");
const runner = path.join(repo, "tests", "desktop", "run_with_fake_hardware.py");
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "toy-builder-"));
const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log("  ok   " + name);
  } catch (e) {
    failures += 1;
    console.log("  FAIL " + name + "\n       " + String(e.message).split("\n").join("\n       "));
  }
}

function newWorkspace() {
  const ws = new Blockly.Workspace();
  ToyBuilder.setMainWorkspace(ws);
  ToyBuilder.attachWorkspaceBehaviour(ws);
  return ws;
}
const waitForEvents = () => new Promise((resolve) => setTimeout(resolve, 20));
const errors = (result) => result.problems.filter((p) => p.level === "error").map((p) => p.text);
const allProblems = (result) => result.problems.map((p) => p.text).join("\n");

function runOnFakeHardware(code, name) {
  const file = path.join(outDir, name.replace(/[^a-z0-9]+/gi, "_") + ".py");
  fs.writeFileSync(file, code);
  const run = spawnSync(python, [runner, path.join(repo, "lib"), file, "2000", "3"], { encoding: "utf8" });
  assert.strictEqual(run.status, 0, `code.py failed on fake hardware:\n${run.stderr || run.stdout}\n(the code is in ${file})`);
  assert.match(run.stdout, /^OK /);
  return run.stdout.trim();
}

(async function main() {
  console.log("Example projects:");
  for (const [name, project] of Object.entries(ToyBuilder.samples)) {
    await test(`"${name}" generates code.py with no errors, and it runs`, async () => {
      const ws = newWorkspace();
      ToyBuilder.loadProject(ws, project);
      const result = ToyBuilder.generate(ws);
      assert.deepStrictEqual(errors(result), []);
      runOnFakeHardware(result.code, name);
    });
  }

  await test("the action groups contain the actions the project names", async () => {
    const ws = newWorkspace();
    ToyBuilder.loadProject(ws, ToyBuilder.samples["Sounds and lights"]);
    const code = ToyBuilder.generate(ws).code;
    assert.match(code, /ActionGroup\(5, song_1, blue_chase\)/);
    assert.match(code, /ActionGroup\(8, song_2, rainbow\)/);
    assert.match(code, /ActionGroup\(3, light, rainbow\)\], allow_restart=False\)/);
    assert.match(code, /rainbow\s+= ActionAnimation\(Rainbow\(pixels, speed=0.05\)\)/);
    assert.match(code, /light\s+= ActionLED\(LIGHT_PIN\)/);
  });

  console.log("Reopening a generated code.py:");
  for (const [name, project] of Object.entries(ToyBuilder.samples)) {
    await test(`"${name}" reopens as the same toy`, async () => {
      const ws1 = newWorkspace();
      ToyBuilder.loadProject(ws1, project);
      const code1 = ToyBuilder.generate(ws1).code;
      const ws2 = newWorkspace();
      ToyBuilder.loadProject(ws2, ToyBuilder.projectFromFileText(code1));
      assert.strictEqual(ToyBuilder.generate(ws2).code, code1);
    });
  }
  await test("a file that wasn't made by the builder is refused with a clear message", async () => {
    assert.throws(() => ToyBuilder.projectFromFileText("import board\nprint('hi')\n"), /wasn't made by the Toy Code Builder/);
  });

  console.log("Mistakes are reported:");
  const base = (extra) => ({ format: "toy-builder", version: 1, workspace: { blocks: { languageVersion: 0, blocks: extra } } });
  const btn = (name, pin, refs) => ({
    type: "trigger_button", fields: { NAME: name, PIN: pin, ORDER: "in_order", RESTART: "next" },
    inputs: refs ? { GROUPS: { block: { type: "group", fields: { SECONDS: 2 },
      inputs: { ACTIONS: { block: { type: "action_ref", fields: { ACTION: refs } } } } } } } : undefined,
  });
  const generateFrom = (blocks) => { const ws = newWorkspace(); ToyBuilder.loadProject(ws, base(blocks)); return { ws, result: ToyBuilder.generate(ws) }; };

  await test("a sound with no MP3 player", async () => {
    const { result } = generateFrom([{ type: "act_sound", fields: { NAME: "song 1", TRACK: 1, STOP: 0 } }, btn("A", "GP16", "song 1")]);
    assert.match(allProblems(result), /Add an MP3 player block .*"song 1" needs one/);
  });
  await test("an animation with no LED strip", async () => {
    const { result } = generateFrom([{ type: "act_animation", fields: { NAME: "glow", PATTERN: "Solid", COLOUR: "red", SPEED: 0.1 } }, btn("A", "GP16", "glow")]);
    assert.match(allProblems(result), /Add an LED strip block .*"glow" needs one/);
  });
  await test("two things on the same pin", async () => {
    const { result } = generateFrom([{ type: "act_led", fields: { NAME: "light", PIN: "LED" } }, btn("A", "GP16", "light"), btn("B", "GP16", "light")]);
    assert.match(allProblems(result), /pin GP16 is used by Button A and Button B/);
  });
  await test("the MP3 player's pins clash with a button", async () => {
    const { result } = generateFrom([{ type: "hw_mp3", fields: { UART: "GP16,GP17" } }, { type: "act_sound", fields: { NAME: "s", TRACK: 1, STOP: 0 } }, btn("A", "GP16", "s")]);
    assert.match(allProblems(result), /pin GP16 is used by the MP3 player and Button A/);
  });
  await test("a button with no groups", async () => {
    const { result } = generateFrom([btn("A", "GP16")]);
    assert.match(allProblems(result), /Button A has no groups/);
  });
  await test("no buttons at all", async () => {
    const { result } = generateFrom([{ type: "act_led", fields: { NAME: "light", PIN: "LED" } }]);
    assert.match(allProblems(result), /Add a button/);
    assert.match(allProblems(result), /"light" isn't used by any button/);
  });
  await test("two actions with the same name (also after turning names into Python)", async () => {
    const { result } = generateFrom([
      { type: "act_led", fields: { NAME: "Blue Light", PIN: "GP2" } },
      { type: "act_led", fields: { NAME: "blue light", PIN: "GP3" } },
      btn("A", "GP16", "Blue Light")]);
    assert.match(allProblems(result), /Two actions are named "blue light" \(or "Blue Light", which becomes the same name in Python\)/);
  });
  await test("a button plays an action that was deleted", async () => {
    const { ws } = generateFrom([{ type: "act_led", fields: { NAME: "light", PIN: "LED" } }, btn("A", "GP16", "light")]);
    ws.getBlocksByType("act_led", false)[0].dispose();
    assert.match(allProblems(ToyBuilder.generate(ws)), /Button A plays "light", but there's no action with that name/);
  });
  const groupOf = (name, pin, actionNames) => ({
    type: "trigger_button", fields: { NAME: name, PIN: pin, ORDER: "in_order", RESTART: "next" },
    inputs: { GROUPS: { block: { type: "group", fields: { SECONDS: 2 }, inputs: { ACTIONS: { block:
      actionNames.reduceRight((next, n) => ({ type: "action_ref", fields: { ACTION: n }, ...(next ? { next: { block: next } } : {}) }), null) } } } } },
  });
  const strip = { type: "hw_strip", fields: { PIN: "GP27", COUNT: 9, BRIGHTNESS: 0.2 } };
  const mp3 = { type: "hw_mp3", fields: { UART: "GP8,GP9" } };
  const anim = (name, pattern) => ({ type: "act_animation", fields: { NAME: name, PATTERN: pattern, COLOUR: "red", SPEED: 0.1 } });
  const sound = (name, track) => ({ type: "act_sound", fields: { NAME: name, TRACK: track, STOP: 0 } });

  await test("two animations in one group (they'd share the LED strip)", async () => {
    const { result } = generateFrom([strip, anim("chase", "Chase"), anim("glow", "Solid"), groupOf("A", "GP16", ["chase", "glow"])]);
    assert.match(allProblems(result), /A group in Button A plays "chase" and "glow" at the same time, but they both use the LED strip, and only one animation can run on it at a time/);
  });
  await test("three sounds in one group (they'd share the MP3 player)", async () => {
    const { result } = generateFrom([mp3, sound("a", 1), sound("b", 2), sound("c", 3), groupOf("A", "GP16", ["a", "b", "c"])]);
    assert.match(allProblems(result), /plays "a", "b" and "c" at the same time, but they all use the MP3 player, and it can only play one track at a time/);
  });
  await test("a sound, an animation and an LED in one group is fine", async () => {
    const { result } = generateFrom([mp3, strip, sound("song", 1), anim("chase", "Chase"),
      { type: "act_led", fields: { NAME: "light", PIN: "LED" } }, groupOf("A", "GP16", ["song", "chase", "light"])]);
    assert.deepStrictEqual(errors(result), []);
  });

  await test("an action named like a Python keyword still gives working code", async () => {
    const { result } = generateFrom([{ type: "act_led", fields: { NAME: "for", PIN: "LED" } }, btn("A", "GP16", "for")]);
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /for_action = ActionLED\(FOR_ACTION_PIN\)/);
    runOnFakeHardware(result.code, "keyword_name");
  });

  console.log("Workspace behaviour:");
  await test("a second sound from the toolbox gets a new name", async () => {
    const ws = newWorkspace();
    ws.newBlock("act_sound");
    await waitForEvents();
    ws.newBlock("act_sound");
    await waitForEvents();
    const names = ws.getBlocksByType("act_sound", false).map((b) => b.getFieldValue("NAME")).sort();
    assert.deepStrictEqual(names, ["song 1", "song 2"]);
  });
  await test("a second button gets the next letter and a free pin", async () => {
    const ws = newWorkspace();
    ws.newBlock("trigger_button");
    await waitForEvents();
    ws.newBlock("trigger_button");
    await waitForEvents();
    const buttons = ws.getBlocksByType("trigger_button", true).map((b) => [b.getFieldValue("NAME"), b.getFieldValue("PIN")]);
    assert.deepStrictEqual(buttons, [["A", "GP16"], ["B", "GP17"]]);
  });
  await test("renaming an action updates the buttons that use it", async () => {
    const ws = newWorkspace();
    ToyBuilder.loadProject(ws, ToyBuilder.samples["Sounds and lights"]);
    await waitForEvents();
    const chase = ws.getBlocksByType("act_animation", false).find((b) => b.getFieldValue("NAME") === "blue chase");
    chase.setFieldValue("sky", "NAME");
    await waitForEvents();
    const result = ToyBuilder.generate(ws);
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /ActionGroup\(5, song_1, sky\)/);
  });
  await test("actions inside groups take the colour of their kind, and the list says what each one is", async () => {
    const ws = newWorkspace();
    ToyBuilder.loadProject(ws, ToyBuilder.samples["Sounds and lights"]);
    await waitForEvents();
    const kinds = ToyBuilder.catalog.actionKinds;
    const colourOf = (name) => ws.getBlocksByType("action_ref", false).find((b) => b.getFieldValue("ACTION") === name).getColour().toLowerCase();
    assert.strictEqual(colourOf("song 1"), kinds.act_sound.colour.toLowerCase());
    assert.strictEqual(colourOf("blue chase"), kinds.act_animation.colour.toLowerCase());
    assert.strictEqual(colourOf("light"), kinds.act_led.colour.toLowerCase());
    const menu = ws.getBlocksByType("action_ref", false)[0].getField("ACTION").getOptions(false).map((o) => o[0]);
    assert.ok(menu.includes("song 1 (sound)") && menu.includes("blue chase (animation)") && menu.includes("light (LED)"), menu.join(", "));
  });
  await test("a group left outside a button is ignored (greyed out)", async () => {
    const ws = newWorkspace();
    ToyBuilder.loadProject(ws, ToyBuilder.samples["Two buttons, LED only"]);
    const loose = ws.newBlock("group");
    await waitForEvents();
    assert.strictEqual(loose.isEnabled(), false);
  });

  console.log(failures === 0 ? "\nAll tests passed." : `\n${failures} test(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
})();
