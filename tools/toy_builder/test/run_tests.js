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
//   4. check the workspace behaviour: unique names, free pins, renaming,
//      the (+) buttons, and what the blocks show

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
function load(project) { const ws = newWorkspace(); ToyBuilder.loadProject(ws, project); return ws; }

function runOnFakeHardware(code, name) {
  const file = path.join(outDir, name.replace(/[^a-z0-9]+/gi, "_") + ".py");
  fs.writeFileSync(file, code);
  const run = spawnSync(python, [runner, path.join(repo, "lib"), file, "2000", "3"], { encoding: "utf8" });
  assert.strictEqual(run.status, 0, `code.py failed on fake hardware:\n${run.stderr || run.stdout}\n(the code is in ${file})`);
  assert.match(run.stdout, /^OK /);
}

// ---- Helpers for building small test projects ----
// A test project. It gets a Toy block unless it has a "how it runs" block already.
const project = (blocks, { noRunBlock = false } = {}) => {
  const hasRun = blocks.some((b) => b.type === "toy_run" || b.type === "game_run");
  const all = hasRun || noRunBlock ? blocks : [...blocks, { type: "toy_run" }];
  return { format: "toy-builder", version: 4, board: "pico", workspace: { blocks: { languageVersion: 0, blocks: all } } };
};
const chain = (list) => list.reduceRight((next, b) => Object.assign({}, b, next ? { next: { block: next } } : {}), null);
const use = (family, name) => ({ type: `use_${family}`, fields: { ACTION: name } });
const useGroup = (name) => ({ type: "use_group", fields: { GROUP: name } });
let groupNumber = 0;
const group = (uses, target, seconds = 2, name) => ({ type: "group",
  fields: Object.assign({ NAME: name || `g${++groupNumber}`, SECONDS: seconds }, target ? { TARGET: target } : {}),
  extraState: { actions: uses.length + 1 },
  inputs: Object.fromEntries(uses.map((u, i) => ["ACTION" + i, { block: u }])) });
const button = (name, pin, groups, extra = {}) => ({ type: "trigger_button",
  fields: Object.assign({ NAME: name, PIN: pin }, extra),
  inputs: groups.length ? { GROUPS: { block: chain(groups) } } : {} });
const mp3 = (name = "mp3_player", uart = "GP8,GP9") => ({ type: "hw_mp3", fields: { NAME: name, UART: uart } });
const strip = (name, pin) => ({ type: "hw_strip", fields: { NAME: name, PIN: pin, COUNT: 9, BRIGHTNESS: 0.2 } });
const servo = (name, pin) => ({ type: "hw_servo", fields: { NAME: name, PIN: pin } });
const sound = (name, track, player = "mp3_player") => ({ type: "act_sound", fields: { NAME: name, DEVICE: player, TRACK: track, DURATION: 0 } });
const sequence = (name, rows) => ({ type: "act_sequence", extraState: { tracks: rows.length },
  fields: Object.assign({ NAME: name, DEVICE: "mp3_player" }, ...rows.map(([t, s], i) => ({ ["TRACK" + i]: t, ["SECONDS" + i]: s }))) });
const anim = (name, device, pattern = "Chase") => ({ type: "act_animation", fields: { NAME: name, DEVICE: device, PATTERN: pattern, COLOUR: "RED", SPEED: 0.1 } });
const motion = (name, device) => ({ type: "act_servo", fields: { NAME: name, DEVICE: device, START: 20, END: 160, PERIOD: 2 } });
const led = (name, pin) => ({ type: "act_led", fields: { NAME: name, PIN: pin } });
const generateFrom = (blocks) => { const ws = load(project(blocks)); return { ws, result: ToyBuilder.generate(ws) }; };
const named = (ws, type, name) => ws.getBlocksByType(type, false).find((b) => b.getFieldValue("NAME") === name);

(async function main() {
  console.log("Example projects:");
  for (const [name, sample] of Object.entries(ToyBuilder.samples)) {
    await test(`"${name}" has no problems, and its code.py runs`, async () => {
      const ws = load(sample);
      const result = ToyBuilder.generate(ws);
      assert.deepStrictEqual(result.problems, []);
      // Examples show every step, including how the toy runs
      assert.strictEqual(ws.getBlocksByType("toy_run", false).length + ws.getBlocksByType("game_run", false).length, 1, "the example has no Toy or InstructionGame block");
      runOnFakeHardware(result.code, name);
    });
  }

  // The code with long calls joined back onto one line, so tests don't depend on line breaks
  const codeOf = (name) => ToyBuilder.generate(load(ToyBuilder.samples[name])).code.replace(/([,[(])\n\s+/g, (m, c) => (c === "," ? ", " : c));
  await test("\"Sounds and lights\" writes the expected code, with keyword arguments", async () => {
    const code = codeOf("Sounds and lights");
    assert.match(code, /\neyes = neopixel\.NeoPixel\(pin=EYES_PIN, n=EYES_NUM_PIXELS, brightness=0\.2, auto_write=False\)/);
    assert.match(code, /\nmp3_player = DYPlayer\(uart=busio\.UART\(MP3_PLAYER_TX_PIN, MP3_PLAYER_RX_PIN, baudrate=9600\)\)/);
    assert.match(code, /\nsong_1 = ActionSound\(player=mp3_player, track_num=1\)/);
    assert.match(code, /\nblue_chase = ActionAnimation\(animation=Chase\(pixel_object=eyes, speed=0\.1, color=BLUE\)\)/);
    assert.match(code, /\nrainbow = ActionAnimation\(animation=Rainbow\(pixel_object=eyes, speed=0\.05\)\)/);
    assert.match(code, /from adafruit_led_animation\.color import BLUE\n/);
    assert.match(code, /\nlight = ActionLED\(pin=LIGHT_PIN\)/);
    assert.match(code, /\ncelebrate = ActionGroup\(8, song_2, rainbow\)/);
    assert.match(code, /\nbutton_a = ButtonTrigger\("button_a", pin=BUTTON_A_PIN, action_groups=\[chase_song, celebrate\]\)/);
    assert.match(code, /\nbutton_b = ButtonTrigger\("button_b", pin=BUTTON_B_PIN, action_groups=\[glow, celebrate\], allow_restart=False\)/);
    assert.match(code, /\ntoy = Toy\(triggers=\[button_a, button_b\]\)/);
    assert.ok(code.indexOf("celebrate = ActionGroup") < code.indexOf("button_a = ButtonTrigger"), "groups are made before the triggers");
  });
  await test("the game example writes the targets and InstructionGame", async () => {
    const code = codeOf("Press the right button (game)");
    assert.match(code, /\nask_red = ActionGroup\(4, press_red\)/);
    assert.match(code, /action_groups=\[ask_red, ask_blue\], random_actions=True\)/);
    assert.match(code, /\nask_red\.set_data\("target", button_red\)/);
    assert.match(code, /\nask_blue\.set_data\("target", button_blue\)/);
    assert.match(code, /\nwrong_answer = ActionGroup\(3, try_again, rainbow\)/);
    assert.match(code, /\ngame = InstructionGame\(instruction_trigger=button_a, triggers=\[button_a, button_red, button_blue\], wrong_answer_group=wrong_answer\)/);
    assert.match(code, /from toy import InstructionGame/);
  });
  await test("the servo/joystick example writes servos, sequences, and each direction's groups", async () => {
    const code = codeOf("Two strips, a servo and a joystick");
    assert.match(code, /\narm = servo\.Servo\(pwmio\.PWMOut\(ARM_PIN, duty_cycle=2 \*\* 15, frequency=50\)\)/);
    assert.match(code, /\nwave = ActionServo\("wave", servo_obj=arm, start_angle=20, end_angle=160, period=3\)/);
    assert.match(code, /\ntune = ActionSoundSequence\(player=mp3_player, track_list=\[1, 2, 3\], duration_list=\[2, 2, 2\]\)/);
    assert.match(code, /up_pin=JOYSTICK_UP_PIN, down_pin=JOYSTICK_DOWN_PIN/);
    assert.match(code, /up_action_groups=\[wave_hello\]/);
    assert.match(code, /right_action_groups=\[nod_only\]/);
    assert.match(code, /on_action_groups=\[light_show\], off_action_groups=\[nod_only\]\)/);
  });
  await test("the every-trigger example writes each trigger's options, and two MP3 players", async () => {
    const code = codeOf("Every kind of trigger");
    assert.match(code, /\nir_sensor = IrTrigger\("ir_sensor", pin=IR_SENSOR_PIN, action_groups=\[beep_red\]\)/);
    assert.match(code, /\ntoggle_c = ToggleTrigger\("toggle_c", pin=TOGGLE_C_PIN, action_groups=\[boop_only\], toggle_both=False\)/);
    assert.match(code, /\nping_sensor = PingTrigger\("ping_sensor", trigger_pin=PING_SENSOR_TRIG_PIN, echo_pin=PING_SENSOR_ECHO_PIN, cutoff_distance=10, action_groups=\[beep_only, boop_hello\], random_actions=True\)/);
    assert.match(code, /\nbeep = ActionSound\(player=mp3_player, track_num=7, track_duration=1\.5\)/);
    assert.match(code, /\nvoice = DYPlayer\(uart=busio\.UART\(VOICE_TX_PIN, VOICE_RX_PIN, baudrate=9600\)\)/);
    assert.match(code, /\nhello = ActionSound\(player=voice, track_num=1\)/);
  });

  console.log("Reopening a generated code.py:");
  for (const [name, sample] of Object.entries(ToyBuilder.samples)) {
    await test(`"${name}" reopens as the same toy`, async () => {
      const code1 = ToyBuilder.generate(load(sample)).code;
      const code2 = ToyBuilder.generate(load(ToyBuilder.projectFromFileText(code1))).code;
      assert.strictEqual(code2, code1);
    });
  }
  await test("a toy saved by a test version of the builder is refused with a clear message", async () => {
    const old = { format: "toy-builder", version: 3, workspace: { blocks: { languageVersion: 0, blocks: [] } } };
    assert.throws(() => load(old), /test version of the builder/);
  });
  await test("a file that wasn't made by the builder is refused with a clear message", async () => {
    assert.throws(() => ToyBuilder.projectFromFileText("import board\nprint('hi')\n"), /wasn't made by the Toy Code Builder/);
  });

  console.log("Mistakes are reported:");
  const expectProblem = (blocks, pattern) => assert.match(allProblems(generateFrom(blocks).result), pattern);

  await test("a sound with no MP3 player", async () => {
    expectProblem([sound("song_1", 1, "__none__"), button("button_a", "GP16", [group([use("sound", "song_1")])])], /The sound song_1 needs an MP3 player/);
  });
  await test("an animation with no LED strip", async () => {
    expectProblem([anim("glow", "__none__"), button("button_a", "GP16", [group([use("animation", "glow")])])], /The animation glow needs an LED strip/);
  });
  await test("an animation on a strip that doesn't exist", async () => {
    const { ws } = generateFrom([strip("eyes", "GP27"), anim("glow", "eyes"), button("button_a", "GP16", [group([use("animation", "glow")])])]);
    ws.getBlocksByType("hw_strip", false)[0].dispose();
    assert.match(allProblems(ToyBuilder.generate(ws)), /The animation glow uses the LED strip eyes, but there's no LED strip with that name/);
  });
  await test("two animations on the same strip in one group", async () => {
    expectProblem([strip("eyes", "GP27"), anim("chase", "eyes"), anim("glow", "eyes", "Solid"),
      button("button_a", "GP16", [group([use("animation", "chase"), use("animation", "glow")], null, 2, "show")])],
      /The group show plays chase and glow at the same time, but they both use the LED strip eyes, and only one animation can run on it at a time/);
  });
  await test("animations on two different strips in one group are fine", async () => {
    const { result } = generateFrom([strip("eyes", "GP27"), strip("base", "GP26"), anim("chase", "eyes"), anim("glow", "base", "Solid"),
      button("button_a", "GP16", [group([use("animation", "chase"), use("animation", "glow")])])]);
    assert.deepStrictEqual(errors(result), []);
    runOnFakeHardware(result.code, "two_strips_one_group");
  });
  await test("two motions on the same servo in one group", async () => {
    expectProblem([servo("arm", "GP12"), motion("wave", "arm"), motion("nod", "arm"),
      button("button_a", "GP16", [group([use("servo", "wave"), use("servo", "nod")])])],
      /both use the servo arm, and it can only follow one motion at a time/);
  });
  await test("three sounds on one MP3 player in one group; sounds on two players are fine", async () => {
    expectProblem([mp3(), sound("a", 1), sound("b", 2), sound("c", 3), button("button_a", "GP16", [group([use("sound", "a"), use("sound", "b"), use("sound", "c")])])],
      /plays a, b and c at the same time, but they all use the MP3 player mp3_player/);
    const { result } = generateFrom([mp3(), mp3("voice", "GP0,GP1"), sound("a", 1), sound("b", 2, "voice"),
      button("button_a", "GP16", [group([use("sound", "a"), use("sound", "b")])])]);
    assert.deepStrictEqual(errors(result), []);
    runOnFakeHardware(result.code, "two_players");
  });
  await test("two MP3 players on the same UART", async () => {
    expectProblem([mp3(), mp3("voice", "GP4,GP5"), sound("a", 1), sound("b", 2, "voice"), button("button_a", "GP16", [group([use("sound", "a")]), group([use("sound", "b")])])],
      /The MP3 players mp3_player and voice both use UART1/);
  });
  await test("a group that ends before its sound sequence does", async () => {
    expectProblem([mp3(), sequence("tune", [[1, 3], [2, 3]]), button("button_a", "GP16", [group([use("sound", "tune")], null, 4, "short")])],
      /The group short lasts 4 seconds, but tune takes 6 seconds/);
  });
  await test("two things on the same pin (including a ping sensor's pins)", async () => {
    expectProblem([led("light", "LED"), button("button_a", "GP4", [group([use("led", "light")])]),
      { type: "trigger_ping", fields: { NAME: "ping", TRIG: "GP4", ECHO: "GP5", CUTOFF: 8 },
        inputs: { GROUPS: { block: group([use("led", "light")]) } } }],
      /Pin GP4 is used by button_a and ping \(trig\)/);
  });
  await test("a trigger with no groups, and a toy with no triggers", async () => {
    expectProblem([button("button_a", "GP16", [])], /button_a has no action groups/);
    expectProblem([led("light", "LED")], /Add a trigger/);
  });
  await test("two blocks with the same name, even of different kinds", async () => {
    expectProblem([strip("eyes", "GP27"), anim("eyes", "eyes"), button("button_a", "GP16", [group([use("animation", "eyes")])])],
      /Two blocks are named "eyes": an LED strip and an animation/);
    expectProblem([led("light", "LED"), button("button_a", "GP16", [group([use("led", "light")], null, 2, "button_a")])],
      /Two blocks are named "button_a"/);
  });
  await test("names that are Python words or already used in code.py", async () => {
    expectProblem([servo("servo", "GP12"), motion("wave", "servo"), button("button_a", "GP16", [group([use("servo", "wave")])])],
      /A servo is named "servo", but code.py already uses that name for the servo library/);
    expectProblem([led("for", "LED"), button("button_a", "GP16", [group([use("led", "for")])])], /is named "for", which is a Python word/);
  });
  await test("names that make the same pin setting", async () => {
    expectProblem([led("light", "LED"), button("stick_up", "GP16", [group([use("led", "light")])]),
      { type: "trigger_joystick", fields: { NAME: "stick", UP_PIN: "GP21", DOWN_PIN: "GP20", LEFT_PIN: "GP26", RIGHT_PIN: "GP27" },
        inputs: { UP: { block: group([use("led", "light")]) } } }],
      /both make the pin setting STICK_UP_PIN/);
  });
  await test("a group uses an action that was deleted", async () => {
    const { ws } = generateFrom([led("light", "LED"), button("button_a", "GP16", [group([use("led", "light")], null, 2, "flash")])]);
    ws.getBlocksByType("act_led", false)[0].dispose();
    assert.match(allProblems(ToyBuilder.generate(ws)), /The group flash uses light, but there's no action with that name/);
  });
  await test("a group on its own that no trigger uses, and an empty \"use group\"", async () => {
    expectProblem([led("light", "LED"), group([use("led", "light")], null, 2, "spare"), button("button_a", "GP16", [group([use("led", "light")])])],
      /The group spare isn't used by any trigger/);
    expectProblem([led("light", "LED"), button("button_a", "GP16", [useGroup("__none__")])], /button_a has an empty "use group" block/);
  });

  const gameBlocks = (instructionGroups, extra = []) => [led("light", "LED"), led("red", "GP2"),
    button("button_a", "GP16", instructionGroups),
    button("button_b", "GP17", [group([use("led", "red")])]),
    ...extra,
    { type: "game_run", fields: { INSTRUCTIONS: "button_a" } }];
  await test("a game instruction with no target", async () => {
    expectProblem(gameBlocks([group([use("led", "light")], null, 2, "ask")]), /The instruction ask doesn't have a target/);
  });
  await test("a game instruction whose target is the instructions trigger itself", async () => {
    expectProblem(gameBlocks([group([use("led", "light")], "button_a")]), /target is button_a itself/);
  });
  await test("a game instruction whose target is a joystick direction with no groups", async () => {
    const stick = { type: "trigger_joystick", fields: { NAME: "stick", UP_PIN: "GP21", DOWN_PIN: "GP20", LEFT_PIN: "GP26", RIGHT_PIN: "GP27" },
      inputs: { UP: { block: group([use("led", "red")]) } } };
    expectProblem(gameBlocks([group([use("led", "light")], "stick|left")], [stick]), /target is stick\.left, but stick\.left has no action groups/);
    const { result } = generateFrom(gameBlocks([group([use("led", "light")], "stick|up", 2, "ask_up")], [stick]));
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /ask_up\.set_data\("target", stick\.up\)/);
    runOnFakeHardware(result.code, "game_joystick_target");
  });
  await test("a group used by name as an instruction gets its target", async () => {
    const { result } = generateFrom([led("light", "LED"), led("red", "GP2"), led("blue", "GP3"),
      group([use("led", "light")], "button_b", 2, "ask_b"),
      button("button_a", "GP16", [useGroup("ask_b")]),
      button("button_b", "GP17", [group([use("led", "red")])]),
      { type: "game_run", fields: { INSTRUCTIONS: "button_a" }, inputs: { WRONG: { block: group([use("led", "blue")], null, 2, "oops") } } }]);
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /ask_b\.set_data\("target", button_b\)/);
    assert.match(result.code, /wrong_answer_group=oops\)/);
    runOnFakeHardware(result.code, "game_named_instruction");
  });
  await test("a game with no instruction_trigger chosen, and two 'how it runs' blocks", async () => {
    // (A new game block picks the first trigger by itself, so this only happens when there are no triggers)
    expectProblem([led("light", "LED"), { type: "game_run", fields: {} }], /Choose the instruction_trigger/);
    expectProblem([led("light", "LED"), button("button_a", "GP16", [group([use("led", "light")])]), { type: "toy_run" }, { type: "toy_run" }],
      /Use only one "how it runs" block/);
  });

  console.log("Workspace behaviour:");
  await test("new blocks from the toolbox get new names and free pins", async () => {
    const ws = newWorkspace();
    for (const type of ["act_sound", "act_sound", "trigger_button", "trigger_button", "hw_strip", "hw_strip", "group", "group", "hw_mp3", "hw_mp3"]) {
      ws.newBlock(type);
      await waitForEvents();
    }
    const names = (type) => ws.getBlocksByType(type, true).map((b) => b.getFieldValue("NAME"));
    const field = (type, f) => ws.getBlocksByType(type, true).map((b) => b.getFieldValue(f));
    assert.deepStrictEqual(names("act_sound").sort(), ["song_1", "song_2"]);
    assert.deepStrictEqual(names("trigger_button"), ["button_a", "button_b"]);
    assert.deepStrictEqual(field("trigger_button", "PIN"), ["GP16", "GP17"]);
    assert.deepStrictEqual(names("hw_strip"), ["strip_1", "strip_2"]);
    assert.deepStrictEqual(field("hw_strip", "PIN"), ["GP27", "GP26"]);
    assert.deepStrictEqual(names("group"), ["group_1", "group_2"]);
    assert.deepStrictEqual(names("hw_mp3"), ["mp3_player", "mp3_player_2"]);
    assert.deepStrictEqual(field("hw_mp3", "UART"), ["GP8,GP9", "GP0,GP1"]);      // the second player is on the other UART
  });
  await test("names are turned into Python names as they're typed", async () => {
    const ws = newWorkspace();
    const b = ws.newBlock("act_sound");
    b.setFieldValue("Blue Chase-2!", "NAME");
    assert.strictEqual(b.getFieldValue("NAME"), "blue_chase_2");
    b.setFieldValue("2fast", "NAME");                 // can't start with a digit: the old name stays
    assert.strictEqual(b.getFieldValue("NAME"), "blue_chase_2");
  });
  await test("renaming an action, a strip, a group or a trigger updates the blocks that name it", async () => {
    const ws = load(ToyBuilder.samples["Press the right button (game)"]);
    await waitForEvents();
    named(ws, "act_animation", "red_chase").setFieldValue("ruby", "NAME");
    named(ws, "hw_strip", "lights").setFieldValue("halo", "NAME");
    named(ws, "trigger_button", "button_red").setFieldValue("big_red", "NAME");
    named(ws, "trigger_button", "button_a").setFieldValue("teacher", "NAME");
    await waitForEvents();
    let result = ToyBuilder.generate(ws);
    assert.deepStrictEqual(result.problems, []);
    assert.match(result.code, /red_correct = ActionGroup\(4, you_pressed_red, ruby\)/);
    assert.match(result.code, /ruby = ActionAnimation\(animation=Chase\(pixel_object=halo,/);
    assert.match(result.code, /ask_red\.set_data\("target", big_red\)/);
    assert.match(result.code, /game = InstructionGame\(instruction_trigger=teacher,/);

    const ws2 = load(ToyBuilder.samples["Two strips, a servo and a joystick"]);
    await waitForEvents();
    named(ws2, "group", "nod_only").setFieldValue("little_nod", "NAME");
    await waitForEvents();
    result = ToyBuilder.generate(ws2);
    assert.deepStrictEqual(result.problems, []);
    assert.match(result.code, /right_action_groups=\[little_nod\]/);
    assert.match(result.code, /off_action_groups=\[little_nod\]/);
  });
  await test("the target row only shows on groups that are instructions", async () => {
    const ws = load(ToyBuilder.samples["Press the right button (game)"]);
    await waitForEvents();
    const shown = (name) => named(ws, "group", name).getInput("TARGET_ROW").isVisible();
    assert.strictEqual(shown("ask_red"), true);
    assert.strictEqual(shown("red_correct"), false);
    assert.strictEqual(shown("wrong_answer"), false);
  });
  await test("each \"use\" block lists only its own kind of action", async () => {
    const ws = load(ToyBuilder.samples["Two strips, a servo and a joystick"]);
    const menu = (type, field = "ACTION") => ws.getBlocksByType(type, false)[0].getField(field).getOptions(false).map((o) => o[1]);
    assert.deepStrictEqual(menu("use_servo"), ["wave", "nod"]);
    assert.deepStrictEqual(menu("use_sound"), ["tune"]);
    assert.deepStrictEqual(menu("use_animation"), ["red_comet", "base_rainbow", "green_pulse"]);
    assert.deepStrictEqual(menu("use_group", "GROUP").sort(), ["light_show", "nod_only", "nod_rainbow", "sing", "wave_hello"]);
  });
  await test("blocks start with the Python class and the variable name", async () => {
    const ws = newWorkspace();
    const firstRow = (type) => ws.newBlock(type).getInput("HEADER").fieldRow.filter((f) => !(f instanceof Blockly.FieldImage)).map((f) => f.getText());
    assert.deepStrictEqual(firstRow("group"), ["ActionGroup", "group_1"]);
    assert.deepStrictEqual(firstRow("act_sound"), ["ActionSound", "song_1"]);
    assert.deepStrictEqual(firstRow("hw_strip"), ["neopixel.NeoPixel", "strip_1"]);
    assert.deepStrictEqual(firstRow("trigger_joystick"), ["Joystick", "joystick"]);
    assert.deepStrictEqual(firstRow("game_run"), ["InstructionGame", "game"]);
    // Parameters are labelled with their names in the library
    const labels = ws.newBlock("act_servo").inputList[1].fieldRow.map((f) => f.getText()).filter((t) => t.endsWith(":"));
    assert.deepStrictEqual(labels, ["servo_obj:", "start_angle:", "end_angle:", "period:"]);
  });
  await test("optional parameters are hidden until (+) is clicked, unless they've been changed", async () => {
    const ws = load(ToyBuilder.samples["Press the right button (game)"]);
    await waitForEvents();
    const visible = (b, f) => b.getField(f).isVisible();
    const red = named(ws, "trigger_button", "button_red");
    assert.strictEqual(visible(red, "RANDOM"), false);
    assert.strictEqual(visible(red, "ALLOW_RESTART"), false);
    assert.strictEqual(red.getInput("OPTIONAL").isVisible(), false);
    const a = named(ws, "trigger_button", "button_a");          // random_actions=True: shown
    assert.strictEqual(visible(a, "RANDOM"), true);
    assert.strictEqual(visible(a, "ALLOW_RESTART"), false);
    red.toggleOptional();
    assert.strictEqual(visible(red, "RANDOM"), true);
    assert.strictEqual(visible(red, "ALLOW_RESTART"), true);
    // The open (+) is saved with the toy
    const reopened = load(ToyBuilder.saveProject(ws));
    assert.strictEqual(named(reopened, "trigger_button", "button_red").getField("ALLOW_RESTART").isVisible(), true);
    red.toggleOptional();
    assert.strictEqual(visible(red, "RANDOM"), false);
  });
  await test("a sound sequence's (+) adds a track row and (-) removes one", async () => {
    const ws = load(project([mp3(), sequence("tune", [[1, 2], [5, 3], [9, 4]]), button("button_a", "GP16", [group([use("sound", "tune")], null, 10)])]));
    const tune = ws.getBlocksByType("act_sequence", false)[0];
    tune.changeTracks(1);
    assert.match(ToyBuilder.generate(ws).code, /track_list=\[1, 9\], duration_list=\[2, 4\]/);
    tune.changeTracks(null);
    assert.match(ToyBuilder.generate(ws).code, /track_list=\[1, 9, 10\], duration_list=\[2, 4, 4\]/);
    const reopened = load(ToyBuilder.saveProject(ws));
    assert.match(ToyBuilder.generate(reopened).code, /track_list=\[1, 9, 10\]/);
  });
  await test("an animation only shows the settings its pattern uses", async () => {
    const ws = newWorkspace();
    const b = ws.newBlock("act_animation");
    b.setFieldValue("Rainbow", "PATTERN"); b.refreshShape();
    assert.strictEqual(b.getField("COLOUR").isVisible(), false);
    assert.strictEqual(b.getField("SPEED").isVisible(), true);
    b.setFieldValue("Solid", "PATTERN"); b.refreshShape();
    assert.strictEqual(b.getField("COLOUR").isVisible(), true);
    assert.strictEqual(b.getField("SPEED").isVisible(), false);
  });
  await test("hovering shows only the code; More info is in the right-click menu", async () => {
    const ws = load(ToyBuilder.samples["Sounds and lights"]);
    const chase = named(ws, "act_animation", "blue_chase");
    assert.strictEqual(chase.getTooltip(), "blue_chase = ActionAnimation(animation=Chase(pixel_object=eyes, speed=0.1, color=BLUE))");
    const options = [];
    chase.customContextMenu(options);
    assert.strictEqual(options[0].text, "More info");
    let shown = null;
    const before = ToyBuilder.showInfo;
    ToyBuilder.showInfo = (title, text) => { shown = [title, text]; };
    options[0].callback();
    ToyBuilder.showInfo = before;
    assert.strictEqual(shown[0], "LED animation blue_chase");
    assert.match(shown[1], /pixel_object: the LED strip it runs on/);
  });
  await test("\"use\" blocks left on their own are greyed out, but groups on their own aren't", async () => {
    const ws = load(ToyBuilder.samples["Sounds and lights"]);
    const looseUse = ws.newBlock("use_sound");
    const looseGroup = ws.newBlock("group");
    await waitForEvents();
    assert.strictEqual(looseUse.isEnabled(), false);
    assert.strictEqual(looseGroup.isEnabled(), true);
  });

  await test("without a Toy or InstructionGame block, there's an error and no run code", async () => {
    const ws = load(project([mp3(), sound("song_1", 1), button("button_a", "GP16", [group([use("sound", "song_1")])])], { noRunBlock: true }));
    const result = ToyBuilder.generate(ws);
    assert.deepStrictEqual(errors(result), ['Add a "how it runs" block (in How it runs): Toy for a toy, or InstructionGame for a game.']);
    assert.doesNotMatch(result.code, /from toy import|Toy\(|\.run\(\)/);
  });
  await test("a new ActionSound gets the lowest track number its player's sounds don't use", async () => {
    const ws = load(project([mp3(), mp3("voice", "GP0,GP1"), sound("song_1", 1), sound("song_2", 2), sound("song_4", 4),
      sound("hello", 3, "voice"), sequence("tune", [[3, 2]])]));
    await waitForEvents();
    const b = ws.newBlock("act_sound");
    await waitForEvents();
    assert.strictEqual(b.getFieldValue("DEVICE"), "mp3_player");
    assert.strictEqual(b.getFieldValue("TRACK"), 3);       // track 3 is only used by the other player and a sequence
  });
  await test("a group's oval slots grow and shrink, with one empty slot at the end", async () => {
    const ws = load(project([mp3(), sound("song_1", 1), sound("song_2", 2), sound("song_3", 3), group([], null, 5, "show")]));
    const show = named(ws, "group", "show");
    const slots = () => Array.from({ length: show.actionSlots }, (_, i) => {
      const b = show.getInputTargetBlock("ACTION" + i);
      return b ? b.getFieldValue("ACTION") : "-";
    });
    assert.deepStrictEqual(slots(), ["-"]);
    const pill = (name) => { const b = ws.newBlock("use_sound"); b.setFieldValue(name, "ACTION"); return b; };
    const drop = async (b) => { show.getInput("ACTION" + (show.actionSlots - 1)).connection.connect(b.outputConnection); await waitForEvents(); };
    const one = pill("song_1"), two = pill("song_2"), three = pill("song_3");
    await drop(one); await drop(two); await drop(three);
    assert.deepStrictEqual(slots(), ["song_1", "song_2", "song_3", "-"]);
    assert.match(ToyBuilder.generate(ws).code, /show = ActionGroup\(5, song_1, song_2, song_3\)/);
    two.unplug(); await waitForEvents();                     // taken out of the middle: the gap closes
    assert.deepStrictEqual(slots(), ["song_1", "song_3", "-"]);
    ws.undo(false); await waitForEvents();                   // undo puts it back where it was
    assert.deepStrictEqual(slots(), ["song_1", "song_2", "song_3", "-"]);
    three.dispose(); await waitForEvents();                  // deleted
    assert.deepStrictEqual(slots(), ["song_1", "song_2", "-"]);
    const reopened = load(ToyBuilder.saveProject(ws));      // saved and reopened
    assert.match(ToyBuilder.generate(reopened).code, /show = ActionGroup\(5, song_1, song_2\)/);
    assert.strictEqual(named(reopened, "group", "show").actionSlots, 3);
  });
  await test("\"use\" blocks are ovals that only fit a group's slots", async () => {
    const ws = newWorkspace();
    const u = ws.newBlock("use_sound"), g = ws.newBlock("group"), t = ws.newBlock("trigger_button");
    assert.strictEqual(u.previousConnection, null);
    assert.strictEqual(u.getOutputShape(), 2);
    const checker = ws.connectionChecker;
    assert.strictEqual(checker.canConnect(u.outputConnection, g.getInput("ACTION0").connection, false), true);
    assert.strictEqual(checker.canConnect(g.previousConnection, t.getInput("GROUPS").connection, false), true);
    assert.strictEqual(checker.canConnect(u.outputConnection, t.getInput("GROUPS").connection, false), false);
  });

  console.log(failures === 0 ? "\nAll tests passed." : `\n${failures} test(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
})();
