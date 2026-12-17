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
for (const file of ["catalog.js", "blocks.js", "code_edits.js", "generator.js", "samples.js"]) {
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
  return { format: "toy-builder", version: 5, board: "pico", workspace: { blocks: { languageVersion: 0, blocks: all } } };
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
const anim = (name, device, pattern = "Chase", extra = {}) => ({ type: "act_animation",
  fields: Object.assign({ NAME: name, DEVICE: device, PATTERN: pattern, COLOUR_R: 255, COLOUR_G: 0, COLOUR_B: 0, SPEED: 0.1 }, extra) });
const section = (name, stripName, start, end) => ({ type: "hw_subset", fields: { NAME: name, DEVICE: stripName, START: start, END: end } });
const custom = (name, device, cls, args, module) => ({ type: "act_custom_animation",
  fields: { NAME: name, DEVICE: device, CLASS: cls, ARGS: args, MODULE: module || "adafruit_led_animation.animation." + cls.toLowerCase() } });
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
    assert.match(code, /\nblue_chase = ActionAnimation\(animation=Chase\(pixel_object=eyes, speed=0\.1, color=\(0, 0, 255\)\)\)/);
    assert.match(code, /\nrainbow = ActionAnimation\(animation=Rainbow\(pixel_object=eyes, speed=0\.05\)\)/);
    assert.doesNotMatch(code, /adafruit_led_animation\.color/);
    assert.strictEqual(code.match(/import ActionAnimation/g).length, 1);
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
  await test("the servo/joystick example writes strip sections, pattern settings and a custom animation", async () => {
    const code = codeOf("Two strips, a servo and a joystick");
    assert.match(code, /\nfrom adafruit_led_animation\.helper import PixelSubset\n/);
    assert.match(code, /\nbase_left = PixelSubset\(pixel_object=base, start=0, end=15\)/);
    assert.ok(code.indexOf("base = neopixel") < code.indexOf("base_left = PixelSubset"), "strips are made before their sections");
    // Only the settings that aren't the library's default
    assert.match(code, /\nred_comet = ActionAnimation\(animation=Comet\(pixel_object=eyes, speed=0\.05, color=\(255, 0, 0\), tail_length=5, bounce=True\)\)/);
    assert.match(code, /\nright_sparkle = ActionAnimation\(animation=Sparkle\(pixel_object=base_right, speed=0\.1, color=\(255, 150, 0\)\)\)/);
    assert.match(code, /\nleft_chase = ActionAnimation\(animation=CustomColorChase\(base_left, speed=0\.1, colors=\[\(255, 0, 0\), \(0, 255, 0\)\], size=3\)\)/);
    assert.match(code, /\nfrom adafruit_led_animation\.animation\.customcolorchase import CustomColorChase\n/);
    assert.match(code, /\nfrom adafruit_led_animation\.animation\.sparkle import Sparkle\n/);
    assert.strictEqual(code.match(/import ActionAnimation/g).length, 1);
  });
  await test("a pattern's settings are only written for that pattern, and only when changed", async () => {
    const { result } = generateFrom([strip("eyes", "GP27"),
      anim("a", "eyes", "Chase", { OPT_Comet_bounce: "True", OPT_Chase_size: 2, OPT_Chase_reverse: "True" }),
      anim("b", "eyes", "Pulse", { OPT_Pulse_period: 2.5 }),
      button("button_a", "GP16", [group([use("animation", "a")]), group([use("animation", "b")])])]);
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /\na = ActionAnimation\(animation=Chase\(pixel_object=eyes, speed=0\.1, color=\(255, 0, 0\), reverse=True\)\)/);
    assert.match(result.code, /\nb = ActionAnimation\(animation=Pulse\(pixel_object=eyes, speed=0\.1, color=\(255, 0, 0\), period=2\.5\)\)/);
    runOnFakeHardware(result.code, "pattern_settings");
  });
  await test("every pattern in the list runs, with every setting changed", async () => {
    const blocks = [strip("eyes", "GP27")];
    const groups = [];
    for (const [pattern, info] of Object.entries(ToyBuilder.catalog.animations)) {
      const extra = {};
      for (const o of info.options) extra[ToyBuilder.animationOptionField(pattern, o)] = o.type === "bool" ? (o.def ? "False" : "True") : o.def + 1;
      blocks.push(anim("a_" + pattern.toLowerCase(), "eyes", pattern, extra));
      groups.push(group([use("animation", "a_" + pattern.toLowerCase())]));
    }
    blocks.push(button("button_a", "GP16", groups));
    const { result } = generateFrom(blocks);
    assert.deepStrictEqual(errors(result), []);
    runOnFakeHardware(result.code, "every_pattern");
  });
  await test("the every-trigger example writes each trigger's options, and two MP3 players", async () => {
    const code = codeOf("Every kind of trigger");
    assert.match(code, /\nir_sensor = IrTrigger\("ir_sensor", pin=IR_SENSOR_PIN, action_groups=\[beep_red\]\)/);
    assert.match(code, /\ntoggle_c = ToggleTrigger\("toggle_c", pin=TOGGLE_C_PIN, action_groups=\[boop_only\], toggle_both=False\)/);
    assert.match(code, /\nping_sensor = PingTrigger\("ping_sensor", trigger_pin=PING_SENSOR_TRIG_PIN, echo_pin=PING_SENSOR_ECHO_PIN, cutoff_distance=10, action_groups=\[beep_only, boop_hello\], random_actions=True\)/);
    assert.match(code, /\nbeep = ActionSound\(player=mp3_player, track_num=7, track_duration=1\.5\)/);
    assert.match(code, /\nvoice = DYPlayer\(uart=busio\.UART\(VOICE_TX_PIN, VOICE_RX_PIN, baudrate=9600\)\)/);
    assert.match(code, /\nhello = ActionSound\(player=voice, track_num=1\)/);
    assert.match(code, /\nspi = busio\.SPI\(clock=SPI_SCK_PIN, MOSI=SPI_MOSI_PIN, MISO=SPI_MISO_PIN\)/);
    assert.match(code, /\nSPI_SCK_PIN +=  ?board\.GP18 /);
    assert.match(code, /\nrfid_reader = RfidTrigger\("rfid_reader", spi=spi, rst_pin=RFID_READER_RST_PIN, cs_pin=RFID_READER_CS_PIN, tags=\{"star": \["92F88AEE", "81DFA7A4"\]\}, tag_action_groups=\{"star": \[star_beep\]\}, action_groups=\[tag_hello\], gain=38\)/);
    assert.match(code, /\nfrom trigger_object\.rfid_trigger import RfidTrigger\n/);
    assert.ok(ToyBuilder.generate(load(ToyBuilder.samples["Every kind of trigger"])).files.includes("rc522.py"));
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
    const old = { format: "toy-builder", version: 4, workspace: { blocks: { languageVersion: 0, blocks: [] } } };
    assert.throws(() => load(old), /test version of the builder/);
  });
  await test("a file that wasn't made by the builder is refused with a clear message", async () => {
    assert.throws(() => ToyBuilder.projectFromFileText("import board\nprint('hi')\n"), /wasn't made by the Toy Code Builder/);
  });

  console.log("Values changed in code.py come back into the blocks:");
  // Open a file as the page does: blocks from the project line, then the code's changes
  const openFile = (text) => {
    const ws = newWorkspace();
    ToyBuilder.loadProject(ws, ToyBuilder.projectFromFileText(text));
    return { ws, report: ToyBuilder.readCodeEdits(ws, text) };
  };
  const sampleCode = (name) => ToyBuilder.generate(load(ToyBuilder.samples[name])).code;
  const edit = (code, pairs) => pairs.reduce((c, [a, b]) => { assert.ok(c.includes(a), "test edit not found: " + a); return c.replace(a, b); }, code);
  // The blocks are just as they were saved: their code has the saved fingerprint
  const unchanged = (ws, text) => assert.strictEqual(ToyBuilder.codeFingerprint(ToyBuilder.generate(ws).code), ToyBuilder.projectFromFileText(text).code);
  // After the changes come back, reading the file again finds nothing more to change
  const settled = (ws, text) => {
    const again = ToyBuilder.readCodeEdits(ws, text);
    assert.deepStrictEqual([again.applied, again.skipped], [[], []], "the blocks don't match the file yet");
  };
  const every = sampleCode("Every kind of trigger");
  const two = sampleCode("Two strips, a servo and a joystick");
  const gameCode = sampleCode("Press the right button (game)");

  await test("an unchanged file, or one with only spacing, comments and quotes changed, changes nothing", async () => {
    for (const name of Object.keys(ToyBuilder.samples)) {
      const { report } = openFile(sampleCode(name));
      assert.deepStrictEqual(report, { edited: false, applied: [], skipped: [], olderBuilder: false }, name);
    }
    const tidied = edit(two, [
      ["brightness=0.3, auto_write=False)", "brightness = 0.30,   auto_write = False)  # brighter later"],
      ["base_left = PixelSubset(pixel_object=base, start=0, end=15)", "base_left = PixelSubset(\n    pixel_object=base,\n    start=0, end=15,\n)"],
      ['wave = ActionServo("wave",', "wave = ActionServo('wave',"],
      ["speed=0.05, color=(255, 0, 0), tail_length=5, bounce=True", "bounce=True, tail_length=5, color=(255,0,0), speed=0.05"],
      ["### --- Actions", "### --- Actions\n# Students' notes go here"],
    ]);
    const { ws, report } = openFile(tidied);
    assert.deepStrictEqual(report.applied, []);
    assert.deepStrictEqual(report.skipped, []);
    unchanged(ws, tidied);
  });

  await test("pins, numbers, track settings, optional settings and tag IDs come back", async () => {
    const text = edit(every, [
      ["BUTTON_A_PIN         = board.GP2", "BUTTON_A_PIN = board.GP3"],
      ["beep = ActionSound(player=mp3_player, track_num=7, track_duration=1.5)", "beep = ActionSound(player=voice, track_num=9)"],
      ["boop = ActionSound(player=mp3_player, track_num=8)", "boop = ActionSound(player=mp3_player, track_num=8, track_duration=2)"],
      ["blink = ActionGroup(2, light)", "blink = ActionGroup(2.5, light)"],
      ["cutoff_distance=10", "cutoff_distance=25"],
      ["random_actions=True)", "random_actions=False)"],
      ['tags={"star": ["92F88AEE", "81DFA7A4"]}', "tags={'star': ['92f88aee']}"],
      ["gain=38", "gain=43"],
      ["toggle_both=False", "toggle_both=False, allow_restart=True"],
      ["VOICE_TX_PIN         = board.GP8", "VOICE_TX_PIN = board.GP20"],
      ["VOICE_RX_PIN         = board.GP9", "VOICE_RX_PIN = board.GP21"],
    ]);
    const { ws, report } = openFile(text);
    assert.deepStrictEqual(report.skipped, []);
    assert.strictEqual(report.applied.length, 13);
    const f = (type, name, field) => named(ws, type, name).getFieldValue(field);
    assert.strictEqual(f("trigger_button", "button_a", "PIN"), "GP3");
    assert.deepStrictEqual([f("act_sound", "beep", "DEVICE"), f("act_sound", "beep", "TRACK"), f("act_sound", "beep", "DURATION")], ["voice", 9, 0]);
    assert.strictEqual(f("act_sound", "boop", "DURATION"), 2);
    assert.strictEqual(f("group", "blink", "SECONDS"), 2.5);
    assert.deepStrictEqual([f("trigger_ping", "ping_sensor", "CUTOFF"), f("trigger_ping", "ping_sensor", "RANDOM")], [25, "False"]);
    assert.deepStrictEqual([f("trigger_rfid", "rfid_reader", "TAGIDS0"), f("trigger_rfid", "rfid_reader", "GAIN")], ["92F88AEE", "43"]);
    assert.strictEqual(f("trigger_toggle", "toggle_c", "ALLOW_RESTART"), "True");
    assert.strictEqual(f("hw_mp3", "voice", "UART"), "GP20,GP21");
    assert.ok(named(ws, "trigger_toggle", "toggle_c").getField("ALLOW_RESTART").isVisible(), "a changed optional setting is shown");
    settled(ws, text);
    const result = ToyBuilder.generate(ws);
    assert.deepStrictEqual(errors(result), []);
    runOnFakeHardware(result.code, "edited_every_kind");
  });

  await test("brightness, LED counts, sections, animation settings, servo angles and sequences come back", async () => {
    const text = edit(two, [
      ["EYES_NUM_PIXELS    = 12", "EYES_NUM_PIXELS = 16"],
      ["brightness=0.3", "brightness=0.5"],
      ["start=15, end=30", "start=12, end=30"],
      ["speed=0.05, color=(255, 0, 0), tail_length=5, bounce=True", "speed=0.08, color=(0, 128, 255), reverse=True"],
      ["colors=[(255, 0, 0), (0, 255, 0)], size=3", "colors=[(255, 0, 0), (0, 0, 255)], size=4"],
      ["start_angle=20, end_angle=160, period=3", "start_angle=10, end_angle=170, period=2.5"],
      ["track_list=[1, 2, 3], duration_list=[2, 2, 2]", "track_list=[4, 2, 3], duration_list=[2, 2.5, 2]"],
      ["JOYSTICK_RIGHT_PIN = board.GP28", "JOYSTICK_RIGHT_PIN = board.GP22"],
    ]);
    const { ws, report } = openFile(text);
    assert.deepStrictEqual(report.skipped, []);
    const f = (type, name, field) => named(ws, type, name).getFieldValue(field);
    assert.deepStrictEqual([f("hw_strip", "eyes", "COUNT"), f("hw_strip", "eyes", "BRIGHTNESS")], [16, 0.5]);
    assert.strictEqual(f("hw_subset", "base_right", "START"), 12);
    const comet = named(ws, "act_animation", "red_comet");
    assert.deepStrictEqual(["SPEED", "COLOUR_R", "COLOUR_G", "COLOUR_B", "OPT_Comet_tail_length", "OPT_Comet_bounce", "OPT_Comet_reverse"].map((x) => comet.getFieldValue(x)),
      [0.08, 0, 128, 255, 0, "False", "True"]);
    assert.strictEqual(f("act_custom_animation", "left_chase", "ARGS"), "speed=0.1, colors=[(255, 0, 0), (0, 0, 255)], size=4");
    assert.deepStrictEqual([f("act_servo", "wave", "START"), f("act_servo", "wave", "END"), f("act_servo", "wave", "PERIOD")], [10, 170, 2.5]);
    assert.deepStrictEqual(named(ws, "act_sequence", "tune").rowValues().map((r) => r.map(Number)), [[4, 2], [2, 2.5], [3, 2]]);
    assert.strictEqual(f("trigger_joystick", "joystick", "RIGHT_PIN"), "GP22");
    settled(ws, text);
    const result = ToyBuilder.generate(ws);
    assert.deepStrictEqual(errors(result), []);
    runOnFakeHardware(result.code, "edited_two_strips");
  });

  await test("an instruction's target comes back", async () => {
    const text = edit(gameCode, [['ask_red.set_data("target", button_red)', 'ask_red.set_data("target", button_blue)']]);
    const { ws, report } = openFile(text);
    assert.deepStrictEqual(report.skipped, []);
    assert.strictEqual(named(ws, "group", "ask_red").getFieldValue("TARGET"), "button_blue");
    settled(ws, text);
  });

  await test("changes that can't come back are reported, and the blocks stay as they were saved", async () => {
    const cases = [
      [["BUTTON_A_PIN         = board.GP2", "BUTTON_A_PIN = board.GP40"], /board\.GP40 isn't one of the choices for BUTTON_A_PIN/],
      [["cutoff_distance=10", "cutoff_distance=1000"], /cutoff_distance needs to be a whole number from 1 to 400/],
      [["cutoff_distance=10", "cutoff_distance=far"], /cutoff_distance needs to be a number/],
      [["blink = ActionGroup(2, light)", "blink = ActionGroup(2, light, beep)"], /the group's actions changed/],
      [["red_led = ActionLED(pin=RED_LED_PIN)", "red_led = ActionLED(pin=RED_LED_PIN)\nextra = ActionLED(pin=board.GP22)"], /Line \d+: extra = ActionLED\(pin=board\.GP22\) is a new line/],
      [["hello = ActionSound(player=voice, track_num=1)\n", ""], /hello = ActionSound\(player=voice, track_num=1\) isn't in the file any more/],
      [["VOICE_TX_PIN         = board.GP8", "VOICE_TX_PIN = board.GP2"], /the pins GP2, GP9 can't be used together for voice/],
      [["track_num=8)", "track_num=8, volume=3)"], /volume=3 was added, and the block has no volume/],
      [['tags={"star": ["92F88AEE", "81DFA7A4"]}', 'tags={"moon": ["92F88AEE", "81DFA7A4"]}'], /the tag names changed/],
      [['button_a = ButtonTrigger("button_a"', 'button_a = ButtonTrigger("big_button"'], /can't be changed in the code/],
      [["toy = Toy(triggers=[button_a, ir_sensor,", "toy = Toy(triggers=[ir_sensor,"], /\(toy\): this line can't be changed in the code/],
      [["boop = ActionSound(", "bloop = ActionSound("], /bloop = ActionSound\(.*is a new line/],
      [["spi = busio.SPI(clock=SPI_SCK_PIN", "spi = busio.SPI(clock=board.GP2"], /\(spi\): this line can't be changed in the code\. Its pins can be changed in the Hardware settings/],
    ];
    for (const [pair, pattern] of cases) {
      const text = edit(every, [pair]);
      const { ws, report } = openFile(text);
      assert.deepStrictEqual(report.applied, [], `nothing should come back for ${pair[1]}`);
      assert.match(report.skipped.join("\n"), pattern);
      unchanged(ws, text);
    }
  });

  await test("good changes come back even when others in the same file can't", async () => {
    const text = edit(every, [["BUTTON_A_PIN         = board.GP2", "BUTTON_A_PIN = board.GP3"], ["cutoff_distance=10", "cutoff_distance=1000"],
      ["track_num=8)", "track_num=11)"]]);
    const { ws, report } = openFile(text);
    assert.strictEqual(report.applied.length, 2);
    assert.match(report.applied.join("\n"), /BUTTON_A_PIN: board\.GP2 → board\.GP3/);
    assert.match(report.applied.join("\n"), /boop track_num: 8 → 11/);
    assert.match(report.skipped.join("\n"), /cutoff_distance/);
    assert.strictEqual(named(ws, "trigger_ping", "ping_sensor").getFieldValue("CUTOFF"), 10);
  });

  await test("a UART's pins change together; one pin of a pair on its own can't", async () => {
    const ok = edit(every, [["VOICE_TX_PIN         = board.GP8", "VOICE_TX_PIN = board.GP4"], ["VOICE_RX_PIN         = board.GP9", "VOICE_RX_PIN = board.GP5"]]);
    const r1 = openFile(ok);
    assert.deepStrictEqual(r1.report.skipped, []);
    assert.strictEqual(named(r1.ws, "hw_mp3", "voice").getFieldValue("UART"), "GP4,GP5");
    const bad = edit(every, [["VOICE_RX_PIN         = board.GP9", "VOICE_RX_PIN = board.GP5"]]);
    const r2 = openFile(bad);
    assert.deepStrictEqual(r2.report.applied, []);
    assert.match(r2.report.skipped.join("\n"), /the pins GP8, GP5 can't be used together for voice\. The sets the Pico has are: GP8, GP9 \(UART1\);/);
    unchanged(r2.ws, bad);
  });

  await test("a change that would add or take out lines doesn't come back", async () => {
    // Changing the instruction trigger changes which groups have targets
    const text = edit(gameCode, [["instruction_trigger=button_a", "instruction_trigger=button_red"]]);
    const { ws, report } = openFile(text);
    assert.deepStrictEqual(report.applied, []);
    assert.match(report.skipped.join("\n"), /would also (add or take out lines|change line)/);
    unchanged(ws, text);
  });

  await test("a custom animation's settings come back, but not a different class", async () => {
    const blocks = [strip("eyes", "GP27"), custom("swirl", "eyes", "RainbowComet", "speed=0.1, tail_length=7"), button("button_a", "GP2", [group([use("animation", "swirl")])])];
    const code = ToyBuilder.generate(load(project(blocks))).code;
    const r1 = openFile(edit(code, [["tail_length=7)", "tail_length=9, bounce=True)"]]));
    assert.deepStrictEqual(r1.report.skipped, []);
    assert.strictEqual(named(r1.ws, "act_custom_animation", "swirl").getFieldValue("ARGS"), "speed=0.1, tail_length=9, bounce=True");
    const r2 = openFile(edit(code, [["RainbowComet(eyes", "Comet(eyes"]]));
    assert.deepStrictEqual(r2.report.applied, []);
    assert.match(r2.report.skipped.join("\n"), /Comet is used instead of RainbowComet/);
  });

  await test("a line that can't be read is reported, and nothing after it is guessed at", async () => {
    const text = edit(two, [["base = neopixel.NeoPixel(pin=BASE_PIN, n=BASE_NUM_PIXELS, brightness=0.2, auto_write=False)", "base = neopixel.NeoPixel(pin=BASE_PIN, n=BASE_NUM_PIXELS, brightness=0.25, auto_write=False"]]);
    const { ws, report } = openFile(text);
    assert.deepStrictEqual(report.applied, []);
    assert.match(report.skipped[0], /Line \d+: the builder can't read this line/);
    assert.match(report.skipped.join("\n"), /lines after it couldn't be checked/);
    assert.strictEqual(report.skipped.length, 2);
    unchanged(ws, text);
  });

  await test("the changes are one step that Undo takes back", async () => {
    const text = edit(every, [["BUTTON_A_PIN         = board.GP2", "BUTTON_A_PIN = board.GP3"], ["cutoff_distance=10", "cutoff_distance=25"]]);
    const { ws } = openFile(text);
    await waitForEvents();
    ws.undo(false);
    await waitForEvents();
    unchanged(ws, text);
  });

  await test("an unfinished toy (with ... where nothing is picked yet) still gets its changes", async () => {
    const code = ToyBuilder.generate(load(project([sound("a", 1, ToyBuilder.NONE), button("button_a", "GP2", [group([use("sound", "a")])])]))).code;
    assert.match(code, /player=\.\.\./);
    const text = edit(code, [["track_num=1", "track_num=4"]]);
    const { ws, report } = openFile(text);
    assert.deepStrictEqual(report.skipped, []);
    assert.strictEqual(named(ws, "act_sound", "a").getFieldValue("TRACK"), 4);
  });

  await test("Windows line endings change nothing, and edited files with them still work", async () => {
    const crlf = every.replace(/\n/g, "\r\n");
    assert.strictEqual(openFile(crlf).report.edited, false);
    const { ws, report } = openFile(edit(crlf, [["cutoff_distance=10", "cutoff_distance=12"]]));
    assert.deepStrictEqual(report.skipped, []);
    assert.strictEqual(named(ws, "trigger_ping", "ping_sensor").getFieldValue("CUTOFF"), 12);
  });

  await test("values between a setting's steps, colours out of range, imports and repeated lines are reported", async () => {
    const cases = [
      [every, ["track_duration=1.5", "track_duration=1.55"], /track_duration goes in steps of 0\.1, so 1\.55 can't be used/],
      [two, ["color=(255, 150, 0)", "color=(300, 150, 0)"], /color needs to be a whole number from 0 to 255/],
      [two, ["color=(255, 150, 0)", "color=(255, 150)"], /color needs to be three numbers/],
      [every, ["import board\n", "import board\nimport time\n"], /import time is a new or changed import/],
      [every, ["blink = ActionGroup(2, light)", "blink = ActionGroup(2, light)\nblink = ActionGroup(3, light)"], /blink is written more than once/],
    ];
    for (const [code, pair, pattern] of cases) {
      const text = edit(code, [pair]);
      const { ws, report } = openFile(text);
      assert.deepStrictEqual(report.applied, [], `nothing should come back for ${pair[1]}`);
      assert.match(report.skipped.join("\n"), pattern);
      unchanged(ws, text);
    }
  });

  await test("a file saved by an earlier builder says some differences may come from the builder", async () => {
    const saved = ToyBuilder.projectFromFileText(every);
    const older = every.replace(JSON.stringify(saved), () => JSON.stringify(Object.assign({}, saved, { code: "00000000" })));
    const text = edit(older, [["cutoff_distance=10", "cutoff_distance=25"]]);
    const { report } = openFile(text);
    assert.strictEqual(report.olderBuilder, true);
    assert.strictEqual(report.applied.length, 1);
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
    assert.match(allProblems(ToyBuilder.generate(ws)), /The animation glow uses the LED strip eyes, but there's no LED strip or LED strip section with that name/);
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
  await test("strip sections that don't fit their strip", async () => {
    const blocks = (start, end, stripName = "eyes") => [strip("eyes", "GP27"), section("left", stripName, start, end), anim("glow", "left"),
      button("button_a", "GP16", [group([use("animation", "glow")])])];
    assert.deepStrictEqual(errors(generateFrom(blocks(0, 9)).result), []);
    expectProblem(blocks(0, 10), /The LED strip section left ends at 10, but eyes only has 9 LEDs, so the biggest end is 9/);
    expectProblem(blocks(5, 5), /The LED strip section left starts at 5 and ends at 5\. Its end must be bigger than its start/);
    expectProblem([section("left", "__none__", 0, 4), anim("glow", "left"), button("button_a", "GP16", [group([use("animation", "glow")])])],
      /The LED strip section left needs an LED strip/);
  });
  await test("overlapping sections, and a strip and its section in one group", async () => {
    expectProblem([strip("eyes", "GP27"), section("left", "eyes", 0, 5), section("right", "eyes", 4, 9), anim("a", "left"), anim("b", "right"),
      button("button_a", "GP16", [group([use("animation", "a"), use("animation", "b")])])],
      /The LED strip sections left and right overlap: both have LED 4 of eyes/);
    expectProblem([strip("eyes", "GP27"), section("left", "eyes", 0, 5), anim("a", "eyes"), anim("b", "left"),
      button("button_a", "GP16", [group([use("animation", "a"), use("animation", "b")], null, 2, "show")])],
      /The group show plays a on eyes and b on its section left at the same time/);
    expectProblem([strip("eyes", "GP27"), section("left", "eyes", 0, 5), anim("a", "left"), anim("b", "left"),
      button("button_a", "GP16", [group([use("animation", "a"), use("animation", "b")], null, 2, "show")])],
      /they both use the LED strip section left, and only one animation can run on it at a time/);
    // Sections that don't overlap, in one group: fine, and a strip used only by its sections counts as used
    const { result } = generateFrom([strip("eyes", "GP27"), section("left", "eyes", 0, 5), section("right", "eyes", 5, 9),
      anim("a", "left"), anim("b", "right", "Rainbow"), button("button_a", "GP16", [group([use("animation", "a"), use("animation", "b")])])]);
    assert.deepStrictEqual(result.problems, []);
    runOnFakeHardware(result.code, "two_sections");
  });
  await test("custom animations: typing mistakes in the arguments, and class names already used", async () => {
    const blocks = (args, cls = "RainbowComet") => [strip("eyes", "GP27"), custom("swirl", "eyes", cls, args),
      button("button_a", "GP16", [group([use("animation", "swirl")])])];
    const { result } = generateFrom(blocks("speed=0.1, colors=[(255, 0, 0), (0, 0, 255)], name=\"a)b\""));
    assert.deepStrictEqual(errors(result), []);
    expectProblem(blocks("speed=0.1, colors=[(255, 0, 0)"), /The animation swirl's arguments have a \[ that isn't closed/);
    expectProblem(blocks("speed=0.1)"), /have a \) that doesn't match a bracket before it/);
    expectProblem(blocks("speed=0.1, name='x"), /have a ' that isn't closed/);
    expectProblem(blocks("speed=0.1,"), /start or end with a comma/);
    expectProblem(blocks("speed=0.1", "eyes"), /uses the animation class eyes, but code\.py already uses that name/);
    const ok = generateFrom(blocks("speed=0.05, tail_length=4, bounce=True"));
    assert.deepStrictEqual(ok.result.problems, []);
    runOnFakeHardware(ok.result.code, "custom_animation");
  });
  await test("a custom animation's import follows its class name, until it's changed by hand", async () => {
    const ws = newWorkspace();
    const b = ws.newBlock("act_custom_animation");
    b.setFieldValue("Pacman", "CLASS");
    assert.strictEqual(b.getFieldValue("MODULE"), "adafruit_led_animation.animation.pacman");
    b.setFieldValue("MulticolorComet", "CLASS");
    assert.strictEqual(b.getFieldValue("MODULE"), "adafruit_led_animation.animation.multicolor_comet");
    b.setFieldValue("my_animations", "MODULE");
    b.setFieldValue("Fireworks", "CLASS");
    assert.strictEqual(b.getFieldValue("MODULE"), "my_animations");
    b.setFieldValue("not a name", "CLASS");                 // not a Python name: the old one stays
    assert.strictEqual(b.getFieldValue("CLASS"), "Fireworks");
  });
  await test("an RFID reader with no SPI bus, and two SPI buses on the same SPI", async () => {
    const reader = (spiName) => ({ type: "trigger_rfid", fields: { NAME: "reader", DEVICE: spiName, RST_PIN: "GP6", CS_PIN: "GP5" },
      inputs: { GROUPS: { block: group([use("led", "light")]) } } });
    const spi = (name, pins) => ({ type: "hw_spi", fields: { NAME: name, PINS: pins } });
    expectProblem([led("light", "LED"), reader("__none__")], /reader needs an SPI bus/);
    expectProblem([led("light", "LED"), spi("spi", "GP2,GP3,GP4"), spi("spi_2", "GP18,GP19,GP16"), reader("spi")],
      /The SPI buses spi and spi_2 both use SPI0/);
    expectProblem([led("light", "LED"), spi("spi", "GP2,GP3,GP4"), spi("spare", "GP10,GP11,GP12"), reader("spi")],
      /The SPI bus spare isn't used by any RFID reader/);
    expectProblem([led("light", "LED"), spi("spi", "GP2,GP3,GP4"), button("button_a", "GP4", [group([use("led", "light")])]), reader("spi")],
      /Pin GP4 is used by spi and button_a/);
    // Two readers sharing one bus: fine
    const two = [led("light", "LED"), spi("spi", "GP2,GP3,GP4"), reader("spi"),
      Object.assign(reader("spi"), { fields: { NAME: "reader_2", DEVICE: "spi", RST_PIN: "GP8", CS_PIN: "GP7" } })];
    const { result } = generateFrom(two);
    assert.deepStrictEqual(result.problems, []);
    runOnFakeHardware(result.code, "two_rfid_readers");
    // Two readers sharing one RST pin: fine. Sharing a CS pin isn't.
    const shared = (cs2) => [led("light", "LED"), spi("spi", "GP18,GP19,GP16"), reader("spi"),
      Object.assign(reader("spi"), { fields: { NAME: "reader_2", DEVICE: "spi", RST_PIN: "GP6", CS_PIN: cs2 } })];
    assert.deepStrictEqual(generateFrom(shared("GP7")).result.problems, []);
    expectProblem(shared("GP5"), /Pin GP5 is used by reader \(cs\) and reader_2 \(cs\)/);
  });
  // An RFID reader with named tags: tags = [[name, ids, [groups]]]
  const rfidReader = (name, tags, other = [], fields = {}) => ({ type: "trigger_rfid",
    extraState: { tags: tags.map(([n, ids]) => [n, ids]) },
    fields: Object.assign({ NAME: name, DEVICE: "spi", RST_PIN: "GP6", CS_PIN: "GP5" },
      ...tags.map(([n, ids], i) => ({ ["TAGNAME" + i]: n, ["TAGIDS" + i]: ids })), fields),
    inputs: Object.assign({}, ...tags.map(([, , groups], i) => (groups.length ? { ["TAG" + i]: { block: chain(groups) } } : {})),
      other.length ? { GROUPS: { block: chain(other) } } : {}) });
  const spiBus = { type: "hw_spi", fields: { NAME: "spi", PINS: "GP2,GP3,GP4" } };
  await test("an RFID reader's named tags, each with its own groups", async () => {
    const { result } = generateFrom([led("light", "LED"), led("red", "GP9"), spiBus,
      rfidReader("reader", [["dog", "92F88AEE", [group([use("led", "light")], null, 2, "bark")]],
                            ["cat", "81DFA7A4, 1A2B3C4D", [group([use("led", "red")], null, 2, "meow")]]])]);
    assert.deepStrictEqual(result.problems, []);
    assert.match(result.code.replace(/\n\s+/g, " "), /reader = RfidTrigger\("reader", spi=spi, rst_pin=READER_RST_PIN, cs_pin=READER_CS_PIN, tags=\{"dog": \["92F88AEE"\], "cat": \["81DFA7A4", "1A2B3C4D"\]\}, tag_action_groups=\{"dog": \[bark\], "cat": \[meow\]\}\)/);
    runOnFakeHardware(result.code, "rfid_named_tags");
  });
  await test("mistakes in an RFID reader's named tags", async () => {
    const one = (tags) => [led("light", "LED"), spiBus, rfidReader("reader", tags, [group([use("led", "light")])])];
    const g = () => [group([use("led", "light")])];
    expectProblem(one([["dog", "", g()]]), /The tag dog on reader has no tag IDs/);
    expectProblem(one([["dog", "92F88A", g()]]), /has the tag ID 92F88A, but tag IDs have 8 letters and numbers/);
    expectProblem(one([["dog", "92F88AEE", g()], ["cat", "92F88AEE", g()]]), /The tag ID 92F88AEE is in two of reader's tags: dog and cat/);
    expectProblem(one([["dog", "92F88AEE", g()], ["dog", "81DFA7A4", g()]]), /reader has two tags named dog/);
    expectProblem(one([["update", "92F88AEE", g()]]), /can't be called update, because the reader uses that name itself/);
    expectProblem(one([["dog", "92F88AEE", []]]), /The tag dog on reader has no action groups/);
  });
  await test("adding and removing a named tag keeps each tag's groups, and undo puts it back", async () => {
    const ws = load(project([led("light", "LED"), led("red", "GP9"), spiBus,
      rfidReader("reader", [["dog", "92F88AEE", [group([use("led", "light")], null, 2, "bark")]],
                            ["cat", "81DFA7A4", [group([use("led", "red")], null, 2, "meow")]]])]));
    await waitForEvents();
    const reader = named(ws, "trigger_rfid", "reader");
    const listOf = (i) => ToyBuilder.chainOf(reader, "TAG" + i).map((b) => b.getFieldValue("NAME"));
    reader.changeTags(null);                               // (+) add a named tag
    await waitForEvents();
    assert.deepStrictEqual(reader.tagRows(), [["dog", "92F88AEE"], ["cat", "81DFA7A4"], ["tag_a", ""]]);
    assert.deepStrictEqual([listOf(0), listOf(1), listOf(2)], [["bark"], ["meow"], []]);
    reader.changeTags(0);                                  // (-) remove dog and its group
    await waitForEvents();
    assert.deepStrictEqual(reader.tagRows(), [["cat", "81DFA7A4"], ["tag_a", ""]]);
    assert.deepStrictEqual(listOf(0), ["meow"]);
    assert.strictEqual(named(ws, "group", "bark"), undefined);
    ws.undo(false); await waitForEvents();                 // one undo brings dog and bark back
    assert.deepStrictEqual(reader.tagRows(), [["dog", "92F88AEE"], ["cat", "81DFA7A4"], ["tag_a", ""]]);
    assert.deepStrictEqual([listOf(0), listOf(1)], [["bark"], ["meow"]]);
    const reopened = load(ToyBuilder.saveProject(ws));     // saved and reopened
    assert.deepStrictEqual(named(reopened, "trigger_rfid", "reader").tagRows(), [["dog", "92F88AEE"], ["cat", "81DFA7A4"], ["tag_a", ""]]);
  });
  await test("a named tag can be an instruction's target, and renaming it updates the target", async () => {
    const ws = load(project([led("light", "LED"), led("red", "GP9"), led("blue", "GP10"), spiBus,
      button("button_a", "GP16", [group([use("led", "light")], "reader|dog", 2, "ask_dog")]),
      rfidReader("reader", [["dog", "92F88AEE", [group([use("led", "red")], null, 2, "bark")]]], [group([use("led", "blue")], null, 2, "other")]),
      { type: "game_run", fields: { INSTRUCTIONS: "button_a" } }]));
    await waitForEvents();
    let result = ToyBuilder.generate(ws);
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /ask_dog\.set_data\("target", reader\.dog\)/);
    runOnFakeHardware(result.code, "rfid_tag_target");
    named(ws, "trigger_rfid", "reader").setFieldValue("puppy", "TAGNAME0");
    await waitForEvents();
    result = ToyBuilder.generate(ws);
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /ask_dog\.set_data\("target", reader\.puppy\)/);
  });
  await test("each line of code knows the block that made it", async () => {
    const { ws, result } = generateFrom([led("light", "LED"), led("red", "GP9"),
      button("button_a", "GP2", [group([use("led", "red")], null, 2, "flash")])]);
    const lines = result.code.replace(/\n$/, "").split("\n");
    assert.strictEqual(result.lineBlocks.length, lines.length);
    const linesOf = (block) => lines.filter((l, i) => result.lineBlocks[i] === block.id).map((l) => l.split(" =")[0].trim());
    assert.deepStrictEqual(linesOf(named(ws, "trigger_button", "button_a")), ["BUTTON_A_PIN", "button_a"]);   // its pin, and the trigger
    assert.deepStrictEqual(linesOf(named(ws, "act_led", "red")), ["RED_PIN", "red"]);
    assert.deepStrictEqual(linesOf(named(ws, "group", "flash")), ["flash"]);
    assert.deepStrictEqual(linesOf(ws.getBlocksByType("toy_run", false)[0]), ["toy", "toy.run()"]);
  });
  await test("the wiring list: each pin, each part's power, and pins used twice", async () => {
    const { result } = generateFrom([mp3(), led("light", "LED"), led("red", "GP7"), sound("a", 1),
      button("button_a", "GP2", [group([use("led", "red"), use("sound", "a")], null, 2, "flash")])]);
    const pins = result.wiring.pins.map((p) => `${p.pin} ${p.text}`).sort();
    assert.deepStrictEqual(pins, ["GP2 button_a", "GP8 Pico TX -> mp3_player RX", "GP9 Pico RX <- mp3_player TX", "GP7 red", "LED light"].sort());
    assert.ok(result.wiring.pins.every((p) => !p.clash));
    const parts = Object.fromEntries(result.wiring.parts.map((p) => [p.name, p.power]));
    assert.deepStrictEqual(parts, { button_a: "", red: "", light: "", mp3_player: "5V" });
    assert.match(result.wiring.parts.find((p) => p.name === "light").note, /built-in LED/);
    // Every pin in the board's header that the builder offers
    const board = ToyBuilder.catalog.boards.pico;
    assert.strictEqual(board.header.length, 40);
    for (const pin of board.pins) assert.ok(board.header.includes(pin), pin);
    // A pin used twice is marked
    const clash = generateFrom([led("red", "GP2"), button("button_a", "GP2", [group([use("led", "red")])])]).result;
    assert.deepStrictEqual(clash.wiring.pins.map((p) => p.clash), [true, true]);
    // Shared pins are one row each: the SPI bus's pins, and an RST pin readers share
    const g = () => [group([use("led", "light")])];
    const { ws: rws, result: rfid } = generateFrom([led("light", "LED"), spiBus,
      rfidReader("reader", [["dog", "92F88AEE", g()]]), rfidReader("reader_2", [["cat", "81DFA7A4", g()]], [], { CS_PIN: "GP7" })]);
    const text = Object.fromEntries(rfid.wiring.pins.map((p) => [p.pin, p.text]));
    assert.deepStrictEqual(text, { GP2: "shared SCK for reader, reader_2", GP3: "shared MOSI for reader, reader_2", GP4: "shared MISO for reader, reader_2",
      GP6: "shared RST for reader, reader_2", GP5: "reader SDA (CS)", GP7: "reader_2 SDA (CS)", LED: "light" });
    const ids = (...names) => names.map((n) => named(rws, n === "spi" ? "hw_spi" : "trigger_rfid", n).id);
    assert.deepStrictEqual(rfid.wiring.pins.find((p) => p.pin === "GP2").blocks, ids("spi", "reader", "reader_2"));
    assert.deepStrictEqual(rfid.wiring.pins.find((p) => p.pin === "GP6").blocks, ids("reader", "reader_2"));
    assert.ok(rfid.wiring.pins.every((p) => !p.clash));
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
  await test("a game with no instruction_trigger chosen, and two run blocks", async () => {
    // (A new game block picks the first trigger by itself, so this only happens when there are no triggers)
    expectProblem([led("light", "LED"), { type: "game_run", fields: {} }], /Choose the instruction_trigger/);
    expectProblem([led("light", "LED"), button("button_a", "GP16", [group([use("led", "light")])]), { type: "toy_run" }, { type: "toy_run" }],
      /There are two run blocks/);
  });

  // A game block with streak rewards: [[3, [groups]], [7, [groups]]]
  const streakGame = (streaks, fields = {}) => ({ type: "game_run",
    extraState: { streaks: streaks.map(([n]) => n) },
    fields: Object.assign({ INSTRUCTIONS: "button_a" }, ...streaks.map(([n], i) => ({ ["STREAKCOUNT" + i]: n })), fields),
    inputs: Object.assign({}, ...streaks.map(([, groups], i) => (groups.length ? { ["STREAK" + i]: { block: chain(groups) } } : {}))) });
  const streakBlocks = (streaks) => [led("light", "LED"), led("red", "GP2"), led("green", "GP3"),
    button("button_a", "GP16", [group([use("led", "light")], "button_b", 2, "ask_b")]),
    button("button_b", "GP17", [group([use("led", "red")], null, 2, "right_b")]),
    streakGame(streaks)];
  await test("a game's streak rewards are written as streak_rewards, and run", async () => {
    const { result } = generateFrom([...streakBlocks([[3, [group([use("led", "green")], null, 4, "well_done")]],
                                                      [7, [useGroup("right_b")]]])]);
    assert.deepStrictEqual(errors(result), []);
    assert.match(result.code, /\ngame = InstructionGame\(instruction_trigger=button_a,\s+triggers=\[button_a, button_b\],\s+streak_rewards=\{3: well_done, 7: right_b\}\)/);
    assert.match(result.code, /\nwell_done = ActionGroup\(4, green\)/);
    runOnFakeHardware(result.code, "game_streak_rewards");
    const { result: none } = generateFrom(streakBlocks([]));
    assert.doesNotMatch(none.code, /streak_rewards/);
  });
  await test("streak rewards with no group, two groups, or the same number twice", async () => {
    expectProblem(streakBlocks([[3, []]]), /reward group for 3 in a row is empty/);
    expectProblem(streakBlocks([[3, [group([use("led", "green")]), group([use("led", "green")])]]]), /reward group for 3 in a row can only be one group/);
    expectProblem(streakBlocks([[3, [group([use("led", "green")])]], [3, [group([use("led", "green")])]]]), /two reward groups for 3 in a row/);
  });
  await test("adding and removing streak rewards, undo, and reopening", async () => {
    const ws = load(project(streakBlocks([])));
    await waitForEvents();
    const game = ws.getBlocksByType("game_run", false)[0];
    game.changeStreaks(null);                              // (+) add a reward group
    game.changeStreaks(null);
    await waitForEvents();
    assert.deepStrictEqual(game.streakRows(), [3, 6]);
    const plusShown = (i) => game.getField("STREAK" + i + "_ADD").isVisible();
    assert.deepStrictEqual([plusShown(0), plusShown(1)], [true, true]);
    game.addGroupTo("STREAK0");                            // (+) by reward group
    game.addGroupTo("STREAK1");
    await waitForEvents();
    assert.deepStrictEqual([plusShown(0), plusShown(1)], [false, false], "a full reward slot hides its (+)");
    const rewardName = (i) => game.getInputTargetBlock("STREAK" + i).getFieldValue("NAME");
    const second = rewardName(1);
    game.changeStreaks(0);                                 // (-) remove 3 in a row and its group
    await waitForEvents();
    assert.deepStrictEqual(game.streakRows(), [6]);
    assert.strictEqual(rewardName(0), second);
    assert.strictEqual(plusShown(0), false);
    game.getInputTargetBlock("STREAK0").unplug();          // taking the group out shows the (+) again
    await waitForEvents();
    assert.strictEqual(plusShown(0), true);
    ws.undo(false); await waitForEvents();
    ws.undo(false); await waitForEvents();                 // one undo brings it back
    assert.deepStrictEqual(game.streakRows(), [3, 6]);
    assert.strictEqual(rewardName(1), second);
    game.setFieldValue(7, "STREAKCOUNT1");
    const reopened = load(ToyBuilder.saveProject(ws));     // saved and reopened
    const again = reopened.getBlocksByType("game_run", false)[0];
    assert.deepStrictEqual(again.streakRows(), [3, 7]);
    assert.match(ToyBuilder.generate(reopened).code, /streak_rewards=\{3: \w+, 7: \w+\}/);
  });
  await test("a streak reward's number changed in code.py comes back; other changes to them don't", async () => {
    const code = ToyBuilder.generate(load(project(streakBlocks([[3, [group([use("led", "green")], null, 2, "well_done")]],
                                                                [7, [group([use("led", "red")], null, 2, "amazing")]]])))).code;
    assert.match(code, /streak_rewards=\{3: well_done, 7: amazing\}/);
    let text = edit(code, [["streak_rewards={3: well_done, 7: amazing}", "streak_rewards={4: well_done, 7: amazing}"]]);
    let { ws, report } = openFile(text);
    assert.deepStrictEqual(report.skipped, []);
    assert.strictEqual(report.applied.length, 1);
    assert.deepStrictEqual(ws.getBlocksByType("game_run", false)[0].streakRows(), [4, 7]);
    settled(ws, text);
    for (const [changed, why] of [
      ["streak_rewards={3: amazing, 7: well_done}", /groups changed/],
      ["streak_rewards={3: well_done}", /groups changed/],
      ["streak_rewards={0: well_done, 7: amazing}", /whole number from 1 to 99/],
    ]) {
      text = edit(code, [["streak_rewards={3: well_done, 7: amazing}", changed]]);
      ({ ws, report } = openFile(text));
      assert.strictEqual(report.skipped.length, 1, changed);
      assert.match(report.skipped[0], why, changed);
      assert.deepStrictEqual(ws.getBlocksByType("game_run", false)[0].streakRows(), [3, 7], changed);
    }
    // The same number twice comes back, and the builder points out the mistake
    text = edit(code, [["streak_rewards={3: well_done, 7: amazing}", "streak_rewards={3: well_done, 3: amazing}"]]);
    ({ ws, report } = openFile(text));
    assert.deepStrictEqual(ws.getBlocksByType("game_run", false)[0].streakRows(), [3, 3]);
    assert.match(errors(ToyBuilder.generate(ws)).join("\n"), /two reward groups for 3 in a row/);
  });
  console.log("Workspace behaviour:");
  await test("new blocks get new names and free pins", async () => {
    const ws = newWorkspace();
    for (const type of ["act_sound", "act_sound", "trigger_button", "trigger_button", "hw_strip", "hw_strip", "group", "group", "hw_mp3", "hw_mp3"]) {
      ws.newBlock(type);
      await waitForEvents();
    }
    const names = (type) => ws.getBlocksByType(type, true).map((b) => b.getFieldValue("NAME"));
    const field = (type, f) => ws.getBlocksByType(type, true).map((b) => b.getFieldValue(f));
    assert.deepStrictEqual(names("act_sound").sort(), ["song_1", "song_2"]);
    assert.deepStrictEqual(names("trigger_button"), ["button_a", "button_b"]);
    assert.deepStrictEqual(field("trigger_button", "PIN"), ["GP2", "GP3"]);
    assert.deepStrictEqual(names("hw_strip"), ["strip_1", "strip_2"]);
    assert.deepStrictEqual(field("hw_strip", "PIN"), ["GP27", "GP26"]);
    assert.deepStrictEqual(names("group"), ["group_1", "group_2"]);
    assert.deepStrictEqual(names("hw_mp3"), ["mp3_player", "mp3_player_2"]);
    assert.deepStrictEqual(field("hw_mp3", "UART"), ["GP8,GP9", "GP0,GP1"]);      // the second player is on the other UART
    // An SPI bus, then two RFID readers: they pick the bus, share one RST pin, and each get a free CS pin
    ws.newBlock("hw_spi"); await waitForEvents();
    ws.newBlock("trigger_rfid"); await waitForEvents();
    ws.newBlock("trigger_rfid"); await waitForEvents();
    assert.deepStrictEqual(field("hw_spi", "PINS"), ["GP18,GP19,GP16"]);
    assert.deepStrictEqual(field("trigger_rfid", "DEVICE"), ["spi", "spi"]);
    assert.deepStrictEqual(field("trigger_rfid", "RST_PIN"), ["GP14", "GP14"]);
    assert.deepStrictEqual(field("trigger_rfid", "CS_PIN"), ["GP10", "GP11"]);
    ws.getBlocksByType("hw_spi", false)[0].setFieldValue("bus", "NAME"); await waitForEvents();
    assert.deepStrictEqual(field("trigger_rfid", "DEVICE"), ["bus", "bus"]);      // renaming the bus updates the readers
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
    assert.deepStrictEqual(menu("use_servo"), ["nod", "wave"]);             // in alphabetical order
    assert.deepStrictEqual(menu("use_sound"), ["tune"]);
    assert.deepStrictEqual(menu("use_animation"), ["base_rainbow", "green_pulse", "left_chase", "red_comet", "right_sparkle"]);
    // An animation can use a strip or a section of one
    assert.deepStrictEqual(menu("act_animation", "DEVICE"), ["base", "base_left", "base_right", "eyes"]);
    assert.deepStrictEqual(menu("hw_subset", "DEVICE"), ["base", "eyes"]);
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
    assert.strictEqual(b.getField("COLOUR_R").isVisible(), false);
    assert.strictEqual(b.getField("SPEED").isVisible(), true);
    b.setFieldValue("Solid", "PATTERN"); b.refreshShape();
    assert.strictEqual(b.getField("COLOUR_R").isVisible(), true);
    assert.strictEqual(b.getField("SPEED").isVisible(), false);
    // (+) shows only the chosen pattern's settings
    b.setFieldValue("Comet", "PATTERN"); b.refreshShape();
    b.toggleOptional();
    const shown = b.optionalSpecs.filter((s) => b.getField(s.name).isVisible()).map((s) => s.label);
    assert.deepStrictEqual(shown, ["tail_length", "reverse", "bounce"]);
    b.setFieldValue("Solid", "PATTERN"); b.refreshShape();
    assert.strictEqual(b.optionalSpecs.filter((s) => b.getField(s.name).isVisible()).length, 0);
  });
  await test("hovering shows only the code; More info is in the right-click menu", async () => {
    const ws = load(ToyBuilder.samples["Sounds and lights"]);
    const chase = named(ws, "act_animation", "blue_chase");
    assert.strictEqual(chase.getTooltip(), "blue_chase = ActionAnimation(animation=Chase(pixel_object=eyes, speed=0.1, color=(0, 0, 255)))");
    const options = [];
    chase.customContextMenu(options);
    assert.strictEqual(options[0].text, "More info");
    let shown = null;
    const before = ToyBuilder.showInfo;
    ToyBuilder.showInfo = (title, text) => { shown = [title, text]; };
    options[0].callback();
    ToyBuilder.showInfo = before;
    assert.strictEqual(shown[0], "LED animation blue_chase");
    assert.match(shown[1], /pixel_object: the LED strip \(or section\) it runs on/);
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
    assert.deepStrictEqual(errors(result), ["Choose a run mode above the blocks: Toy, or Instruction game."]);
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
  await test("a group shows up to four actions side by side, and more one per row", async () => {
    const ws = load(project([mp3(), ...[1, 2, 3, 4, 5].map((n) => sound("s" + n, n)), group([], null, 5, "show")]));
    const show = named(ws, "group", "show");
    const add = async (name) => {
      const b = ws.newBlock("use_sound"); b.setFieldValue(name, "ACTION");
      show.getInput("ACTION" + (show.actionSlots - 1)).connection.connect(b.outputConnection);
      await waitForEvents();
      return b;
    };
    for (const n of [1, 2, 3, 4]) await add("s" + n);
    assert.strictEqual(show.inputsInline, true);
    const fifth = await add("s5");
    assert.strictEqual(show.inputsInline, false);
    fifth.dispose(); await waitForEvents();
    assert.strictEqual(show.inputsInline, true);
  });
  await test("actions have a handle for making \"use\" ovals; the Add menus have every other block", async () => {
    const ws = newWorkspace();
    for (const type of ToyBuilder.ACTION_TYPES) assert.ok(ws.newBlock(type).getField("HANDLE"), type + " has no handle");
    assert.ok(ws.newBlock("group").getField("HANDLE"), "group has no handle");
    const menu = (id) => ToyBuilder.addMenus.find((m) => m.id === id).items.map((i) => i.type);
    assert.deepStrictEqual(menu("device").sort(), [...ToyBuilder.DEVICE_TYPES].sort());
    assert.deepStrictEqual(menu("trigger").sort(), [...ToyBuilder.TRIGGER_TYPES].sort());
    assert.deepStrictEqual(menu("action").sort(), [...ToyBuilder.ACTION_TYPES, "group"].sort());
    assert.strictEqual(ToyBuilder.addMenus.find((m) => m.id === "trigger").items[0].label, "Button (ButtonTrigger)");
  });
  await test("a trigger's (+) adds an action group to that list", async () => {
    const ws = load(project([led("light", "LED"), button("button_a", "GP16", [group([use("led", "light")], null, 2, "group_1")])]));
    await waitForEvents();
    const b = named(ws, "trigger_button", "button_a");
    assert.ok(b.getField("GROUPS_ADD"), "no (+) by action_groups");
    b.addGroupTo("GROUPS");
    b.addGroupTo("GROUPS");
    const groups = ToyBuilder.chainOf(b, "GROUPS").map((g) => g.getFieldValue("NAME"));
    assert.deepStrictEqual(groups, ["group_1", "group_2", "group_3"]);
    const stick = ws.newBlock("trigger_joystick");
    await waitForEvents();
    stick.addGroupTo("LEFT");
    assert.strictEqual(ToyBuilder.chainOf(stick, "LEFT").length, 1);
    assert.strictEqual(ToyBuilder.chainOf(stick, "UP").length, 0);
    ws.undo(false); await waitForEvents();                // one undo takes the new group away
    assert.strictEqual(ToyBuilder.chainOf(stick, "LEFT").length, 0);
  });
  await test("the Toy and InstructionGame blocks can't be deleted or duplicated", async () => {
    const ws = newWorkspace();
    for (const type of ["toy_run", "game_run"]) {
      const b = ws.newBlock(type);
      assert.strictEqual(b.isDeletable(), false);
      const options = [{ text: "Duplicate" }, { text: "Add Comment" }];
      b.customContextMenu(options);
      assert.deepStrictEqual(options.map((o) => o.text), ["More info", "Add Comment"]);
    }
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
