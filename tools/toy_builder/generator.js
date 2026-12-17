// Turns the blocks in the workspace into code.py, and checks them for problems.
//
// ToyBuilder.generate(workspace) returns:
//   code     - the text of code.py
//   problems - [{ level: "error" | "warning", text }]. Errors stop the toy
//              from working; warnings are worth a look but don't.
//   files    - the files the toy needs in the Pico's lib folder
//
// ToyBuilder.codeHint(block) returns the code one block becomes (for its tooltip).
//
// The names on the blocks are already Python names, so the code uses them as
// they are. Parameters are passed by keyword (track_num=1), so the code uses
// the same words as the blocks.

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});
  const catalog = ToyBuilder.catalog;
  const NONE = () => ToyBuilder.NONE;

  // Names that can't be used for things in code.py: Python's own words, and
  // names the generated code already uses.
  const PYTHON_WORDS = new Set([
    "false", "none", "true", "and", "as", "assert", "async", "await", "break", "class", "continue",
    "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in",
    "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
  ]);
  const USED_NAMES = {
    board: "the board's pins", busio: "the busio library", pwmio: "the pwmio library", neopixel: "the neopixel library",
    servo: "the servo library", toy: "the Toy", game: "the InstructionGame",
  };

  const CONST = (name) => String(name).toUpperCase();
  const number = (n) => String(Number(n));
  const pinValue = (pin) => `board.${pin}`;

  // Statement blocks chained inside an input (enabled ones only)
  const chain = (block, inputName) => ToyBuilder.chainOf(block, inputName).filter((b) => b.isEnabled());

  // The value of a dropdown that names another block, or "..." if none is picked
  const listed = (block, field) => {
    const v = block.getFieldValue(field);
    return v && v !== NONE() ? v : "...";
  };

  // What's wrong with a custom animation's typed-in arguments, or "" if they
  // look all right: brackets that don't match, or a quote that isn't closed.
  function argsProblem(text) {
    const pairs = { ")": "(", "]": "[", "}": "{" };
    const open = [];
    let quote = null;
    for (const ch of text) {
      if (quote) { if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if ("([{".includes(ch)) open.push(ch);
      else if (pairs[ch]) {
        if (open.pop() !== pairs[ch]) return `have a ${ch} that doesn't match a bracket before it.`;
      }
    }
    if (quote) return `have a ${quote} that isn't closed.`;
    if (open.length) return `have a ${open[open.length - 1]} that isn't closed.`;
    if (/^\s*,|,\s*$/.test(text)) return "start or end with a comma. Take it out: the builder puts in the comma after the LED strip.";
    return "";
  }

  // The tag IDs typed on an RFID reader's tag row: "92F88AEE, 81DFA7A4"
  const tagIds = (text) => String(text || "").split(",").map((id) => id.trim()).filter(Boolean);
  // Names an RFID reader already uses for itself, so a named tag can't have them
  const RFID_OWN_NAMES = new Set(["check_seconds", "misses_to_remove", "action_groups", "action_index", "advance", "allow_restart",
    "clean_id", "current_action", "current_group", "get_current_action_data", "get_current_group_data", "group_index", "is_active",
    "is_triggered", "last_check", "misses", "name", "new_tag", "play", "random_actions", "reader", "respond_to_trigger",
    "set_current_action", "set_current_group", "set_random_action", "set_random_group", "set_start_callback", "set_stop_callback",
    "start", "start_callback", "stop", "stop_callback", "tag_id", "tag_names", "tag_triggers", "toggle", "triggers", "update"]);

  // ---------- Code for single blocks (shared by generate() and codeHint()) ----------

  function trackRows(block) {
    const rows = [];
    for (let i = 0; i < (block.trackCount || 0); i++) rows.push([Number(block.getFieldValue("TRACK" + i)), Number(block.getFieldValue("SECONDS" + i))]);
    return rows;
  }

  function actionCode(block) {
    const name = block.getFieldValue("NAME");
    switch (block.type) {
      case "act_sound": {
        const stop = Number(block.getFieldValue("DURATION"));
        return `ActionSound(player=${listed(block, "DEVICE")}, track_num=${number(block.getFieldValue("TRACK"))}${stop > 0 ? `, track_duration=${number(stop)}` : ""})`;
      }
      case "act_sequence": {
        const rows = trackRows(block);
        return `ActionSoundSequence(player=${listed(block, "DEVICE")}, track_list=[${rows.map((r) => r[0]).join(", ")}], duration_list=[${rows.map((r) => number(r[1])).join(", ")}])`;
      }
      case "act_animation": {
        const pattern = block.getFieldValue("PATTERN");
        const info = catalog.animations[pattern];
        const args = [`pixel_object=${listed(block, "DEVICE")}`];
        if (info.speed) args.push(`speed=${number(block.getFieldValue("SPEED"))}`);
        if (info.colour) args.push(`color=(${["R", "G", "B"].map((c) => number(block.getFieldValue("COLOUR_" + c))).join(", ")})`);
        // The pattern's other settings, written only when they aren't the library's default
        for (const o of info.options) {
          const value = block.getFieldValue(ToyBuilder.animationOptionField(pattern, o));
          const text = o.type === "bool" ? value : number(value);
          const def = o.type === "bool" ? (o.def ? "True" : "False") : number(o.def);
          if (text !== def) args.push(`${o.name}=${text}`);
        }
        return `ActionAnimation(animation=${pattern}(${args.join(", ")}))`;
      }
      case "act_custom_animation": {
        const args = String(block.getFieldValue("ARGS") || "").trim();
        return `ActionAnimation(animation=${block.getFieldValue("CLASS")}(${listed(block, "DEVICE")}${args ? ", " + args : ""}))`;
      }
      case "act_servo":
        return `ActionServo("${name}", servo_obj=${listed(block, "DEVICE")}, start_angle=${number(block.getFieldValue("START"))}, ` +
          `end_angle=${number(block.getFieldValue("END"))}, period=${number(block.getFieldValue("PERIOD"))})`;
      case "act_led":
        return `ActionLED(pin=${CONST(name)}_PIN)`;
    }
    return "";
  }

  function deviceCode(block) {
    const name = block.getFieldValue("NAME");
    const C = CONST(name);
    switch (block.type) {
      case "hw_mp3":   return `${name} = DYPlayer(uart=busio.UART(${C}_TX_PIN, ${C}_RX_PIN, baudrate=9600))`;
      case "hw_strip": return `${name} = neopixel.NeoPixel(pin=${C}_PIN, n=${C}_NUM_PIXELS, brightness=${number(block.getFieldValue("BRIGHTNESS"))}, auto_write=False)`;
      case "hw_subset": return `${name} = PixelSubset(pixel_object=${listed(block, "DEVICE")}, start=${number(block.getFieldValue("START"))}, end=${number(block.getFieldValue("END"))})`;
      case "hw_servo": return `${name} = servo.Servo(pwmio.PWMOut(${C}_PIN, duty_cycle=2 ** 15, frequency=50))`;
      case "hw_spi":   return `${name} = busio.SPI(clock=${C}_SCK_PIN, MOSI=${C}_MOSI_PIN, MISO=${C}_MISO_PIN)`;
    }
    return "";
  }

  // Pin settings for a block: [[constant name, value, comment]]
  function pinSettings(block) {
    const name = block.getFieldValue("NAME") || "";
    const C = CONST(name);
    const v = (f) => pinValue(block.getFieldValue(f));
    switch (block.type) {
      case "hw_mp3": {
        const [tx, rx] = block.getFieldValue("UART").split(",");
        return [[`${C}_TX_PIN`, pinValue(tx), `Pico TX -> ${name} RX`], [`${C}_RX_PIN`, pinValue(rx), `Pico RX <- ${name} TX`]];
      }
      case "hw_strip": return [[`${C}_PIN`, v("PIN"), `${name} data in`], [`${C}_NUM_PIXELS`, number(block.getFieldValue("COUNT")), `number of LEDs on ${name}`]];
      case "hw_servo": return [[`${C}_PIN`, v("PIN"), `${name} signal`]];
      case "hw_spi": {
        const [clock, mosi, miso] = block.getFieldValue("PINS").split(",");
        return [[`${C}_SCK_PIN`, pinValue(clock), `${name} clock -> each reader's SCK`], [`${C}_MOSI_PIN`, pinValue(mosi), `${name} MOSI -> each reader's MOSI`],
          [`${C}_MISO_PIN`, pinValue(miso), `${name} MISO <- each reader's MISO`]];
      }
      case "trigger_rfid": return [[`${C}_RST_PIN`, v("RST_PIN"), `${name} RST`], [`${C}_CS_PIN`, v("CS_PIN"), `${name} SDA (CS)`]];
      case "act_led":  return [[`${C}_PIN`, v("PIN"), name]];
      case "trigger_ping": return [[`${C}_TRIG_PIN`, v("TRIG"), `${name} trig`], [`${C}_ECHO_PIN`, v("ECHO"), `${name} echo`]];
      case "trigger_joystick": return ["UP", "DOWN", "LEFT", "RIGHT"].map((d) => [`${C}_${d}_PIN`, v(`${d}_PIN`), `${name} ${d.toLowerCase()}`]);
    }
    if (catalog.triggers[block.type]) return [[`${C}_PIN`, v("PIN"), name]];
    return [];
  }

  // The group names in each of a trigger's lists: [{ input, suffix, keyword, names }]
  function triggerSlots(block) {
    return ToyBuilder.slotsOf(block).map(([input, suffix, keyword]) => ({
      input, suffix, keyword,
      blocks: chain(block, input),
      names: chain(block, input).map((g) => (g.type === "use_group" ? listed(g, "GROUP") : g.getFieldValue("NAME"))),
    }));
  }

  // The arguments of a trigger, as strings and { kw, items } lists
  function triggerArgs(block, slots) {
    const name = block.getFieldValue("NAME");
    const C = CONST(name);
    const args = [`"${name}"`];
    switch (block.type) {
      case "trigger_ping":
        args.push(`trigger_pin=${C}_TRIG_PIN`, `echo_pin=${C}_ECHO_PIN`, `cutoff_distance=${number(block.getFieldValue("CUTOFF"))}`);
        break;
      case "trigger_joystick":
        for (const d of ["up", "down", "left", "right"]) args.push(`${d}_pin=${C}_${d.toUpperCase()}_PIN`);
        break;
      case "trigger_rfid": {
        args.push(`spi=${listed(block, "DEVICE")}`, `rst_pin=${C}_RST_PIN`, `cs_pin=${C}_CS_PIN`);
        // Named tags: tags={"dog": ["92F88AEE"]}, tag_action_groups={"dog": [bark]}
        const tagSlots = slots.filter((s) => s.keyword === null);
        if (tagSlots.length) {
          const ids = (s) => tagIds(block.getFieldValue("TAGIDS" + s.input.slice(3)));
          args.push({ kw: "tags", open: "{", close: "}", items: tagSlots.map((s) => `"${s.suffix}": [${ids(s).map((id) => `"${id}"`).join(", ")}]`) });
          args.push({ kw: "tag_action_groups", open: "{", close: "}", items: tagSlots.map((s) => `"${s.suffix}": [${s.names.join(", ")}]`) });
        }
        break;
      }
      default:
        args.push(`pin=${C}_PIN`);
    }
    for (const s of slots) {
      if (s.keyword === null) continue;           // an RFID reader's named tags (above)
      // A joystick direction with no groups is left out, and so are an RFID
      // reader's groups for other tags if it has none
      if (block.type === "trigger_joystick" && s.names.length === 0) continue;
      if (block.type === "trigger_rfid" && s.names.length === 0 && slots.length > 1) continue;
      args.push({ kw: s.keyword, items: s.names });
    }
    // Optional parameters: only written when they aren't the library's default
    for (const spec of block.optionalSpecs || []) {
      const value = block.getFieldValue(spec.name);
      if (String(value) !== String(spec.def)) args.push(`${spec.label}=${value}`);
    }
    return args;
  }

  // Render a call like  name = Class(arg, kw=[items])  over several lines
  // when it's long. Each arg is a string, or { kw, items } for a list.
  function renderCall(prefix, args) {
    const opening = (a) => a.open || "[";
    const closing = (a) => a.close || "]";
    const flat = args.map((a) => (typeof a === "string" ? a : `${a.kw ? a.kw + "=" : ""}${opening(a)}${a.items.join(", ")}${closing(a)}`));
    const oneLine = `${prefix}${flat.join(", ")})`;
    if (oneLine.length <= 100) return [oneLine];
    const pad = " ".repeat(prefix.length);
    const lines = [];
    let current = prefix;
    args.forEach((a, i) => {
      const end = i === args.length - 1 ? ")" : ",";
      const text = flat[i];
      const start = current === prefix ? prefix : pad;
      if (typeof a !== "string" && (start + text).length > 100 && a.items.length > 1) {
        const open = `${a.kw ? a.kw + "=" : ""}${opening(a)}`;
        a.items.forEach((item, k) => {
          const last = k === a.items.length - 1;
          lines.push((k === 0 ? start + open : pad + " ".repeat(open.length)) + item + (last ? closing(a) + end : ","));
        });
      } else {
        lines.push(start + text + end);
      }
      current = pad;
    });
    return lines;
  }

  // ---------- Tooltip code ----------
  ToyBuilder.codeHint = function (block) {
    try {
      if (catalog.devices[block.type]) return deviceCode(block);
      if (catalog.actions[block.type]) return `${block.getFieldValue("NAME")} = ${actionCode(block)}`;
      if (block.type === "group") {
        const refs = ToyBuilder.actionsIn(block).map((u) => listed(u, "ACTION"));
        const name = block.getFieldValue("NAME");
        let code = `${name} = ActionGroup(${[number(block.getFieldValue("SECONDS")), ...refs].join(", ")})`;
        if (block.getInput("TARGET_ROW").isVisible()) {
          const t = block.getFieldValue("TARGET");
          code += `\n${name}.set_data("target", ${t && t !== NONE() ? t.replace("|", ".") : "..."})`;
        }
        return code;
      }
      if (Object.values(catalog.families).some((f) => f.useBlock === block.type)) return listed(block, "ACTION");
      if (block.type === "use_group") return listed(block, "GROUP");
      if (catalog.triggers[block.type]) {
        return renderCall(`${block.getFieldValue("NAME")} = ${catalog.triggers[block.type].cls}(`, triggerArgs(block, triggerSlots(block))).join("\n");
      }
      if (block.type === "toy_run") return "toy = Toy(triggers=[...every trigger...])\ntoy.run()";
      if (block.type === "game_run") {
        const groupName = (b) => (b ? (b.type === "use_group" ? listed(b, "GROUP") : b.getFieldValue("NAME")) : null);
        const wrongName = groupName(chain(block, "WRONG")[0]);
        const rewards = block.streakRows().map((n, i) => `${n}: ${groupName(chain(block, "STREAK" + i)[0]) || "..."}`);
        return `game = InstructionGame(instruction_trigger=${listed(block, "INSTRUCTIONS")}, triggers=[...every trigger...]` +
          `${wrongName ? `, wrong_answer_group=${wrongName}` : ""}${rewards.length ? `, streak_rewards={${rewards.join(", ")}}` : ""})\ngame.run()`;
      }
    } catch (e) { /* a half-built block: no hint */ }
    return "";
  };

  // ---------- The whole toy ----------
  ToyBuilder.generate = function (ws) {
    const problems = [];
    const error = (text) => problems.push({ level: "error", text });
    const warning = (text) => problems.push({ level: "warning", text });
    const top = (type) => ws.getBlocksByType(type, true).filter((b) => b.isEnabled() && !b.getParent());
    const ordered = ws.getTopBlocks(true).filter((b) => b.isEnabled());
    const board = ToyBuilder.getBoard();

    const mp3s = top("hw_mp3");
    const strips = top("hw_strip");
    const subsets = top("hw_subset");
    const servos = top("hw_servo");
    const spis = top("hw_spi");
    const actionBlocks = ordered.filter((b) => catalog.actions[b.type]);
    const triggerBlocks = ordered.filter((b) => catalog.triggers[b.type]);
    const toyRuns = top("toy_run");
    const gameRuns = top("game_run");

    // ---- Names: every named thing is a Python variable ----
    const owners = new Map();      // name -> description
    const article = (word) => (/^(LED|MP3|[aeiou])/i.test(word) ? "an" : "a");
    const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
    function claimName(block, what) {
      const name = block.getFieldValue("NAME");
      if (PYTHON_WORDS.has(name)) { error(`${cap(what)} is named "${name}", which is a Python word. Give it another name.`); return null; }
      if (USED_NAMES[name]) { error(`${cap(what)} is named "${name}", but code.py already uses that name for ${USED_NAMES[name]}. Give it another name.`); return null; }
      if (owners.has(name)) { error(`Two blocks are named "${name}": ${owners.get(name)} and ${what}. Give each one its own name.`); return null; }
      owners.set(name, what);
      return { name, block };
    }

    // ---- Hardware ----
    const devices = new Map();       // name -> { name, block }
    for (const b of [...mp3s, ...strips, ...subsets, ...servos, ...spis]) {
      const label = catalog.devices[b.type].label;
      const d = claimName(b, `${article(label)} ${label}`);
      if (d) devices.set(d.name, d);
    }
    // A strip section must fit on its strip
    const sections = [];             // [{ name, strip, start, end }] for the sections that make sense
    for (const b of subsets) {
      const name = b.getFieldValue("NAME");
      const stripName = b.getFieldValue("DEVICE");
      const strip = devices.get(stripName);
      const start = Number(b.getFieldValue("START"));
      const end = Number(b.getFieldValue("END"));
      if (!stripName || stripName === NONE()) { error(`The LED strip section ${name} needs an LED strip: add one with Add shared device, then pick it on the block.`); continue; }
      if (!strip || strip.block.type !== "hw_strip") { error(`The LED strip section ${name} is part of ${stripName}, but there's no LED strip with that name.`); continue; }
      if (start >= end) { error(`The LED strip section ${name} starts at ${start} and ends at ${end}. Its end must be bigger than its start.`); continue; }
      const count = Number(strip.block.getFieldValue("COUNT"));
      if (end > count) { error(`The LED strip section ${name} ends at ${end}, but ${stripName} only has ${count} LEDs, so the biggest end is ${count}.`); continue; }
      sections.push({ name, strip: stripName, start, end });
    }
    // Overlapping sections light some of the same LEDs
    for (let i = 0; i < sections.length; i++) {
      for (let j = i + 1; j < sections.length; j++) {
        const [a, b] = [sections[i], sections[j]];
        if (a.strip !== b.strip || a.end <= b.start || b.end <= a.start) continue;
        const from = Math.max(a.start, b.start);
        const to = Math.min(a.end, b.end) - 1;
        const leds = from === to ? `LED ${from}` : `LEDs ${from} to ${to}`;
        warning(`The LED strip sections ${a.name} and ${b.name} overlap: both have ${leds} of ${a.strip}. If they animate at the same time, those LEDs will flicker between the two.`);
      }
    }
    const stripOfSection = new Map(sections.map((x) => [x.name, x.strip]));

    // Each SPI bus needs its own set of the board's SPI pins
    const busOf = (b) => (board.spiPins.find((p) => p.slice(0, 3).join(",") === b.getFieldValue("PINS")) || [])[3];
    for (let i = 0; i < spis.length; i++) {
      for (let j = i + 1; j < spis.length; j++) {
        if (busOf(spis[i]) !== undefined && busOf(spis[i]) === busOf(spis[j])) {
          error(`The SPI buses ${spis[i].getFieldValue("NAME")} and ${spis[j].getFieldValue("NAME")} both use SPI${busOf(spis[i])}. Readers can share one SPI bus, so you probably only need one.`);
        }
      }
    }

    // Each MP3 player needs its own UART
    const uartOf = (b) => (board.uartPairs.find(([tx, rx]) => `${tx},${rx}` === b.getFieldValue("UART")) || [])[2];
    for (let i = 0; i < mp3s.length; i++) {
      for (let j = i + 1; j < mp3s.length; j++) {
        if (uartOf(mp3s[i]) !== undefined && uartOf(mp3s[i]) === uartOf(mp3s[j])) {
          error(`The MP3 players ${mp3s[i].getFieldValue("NAME")} and ${mp3s[j].getFieldValue("NAME")} both use UART${uartOf(mp3s[i])}. Choose pins from different UARTs for them.`);
        }
      }
    }

    // ---- Actions ----
    const actions = new Map();       // name -> { name, block, family, deviceKey }
    const actionLabel = (b) => `the ${catalog.families[catalog.actions[b.type].family].label} ${b.getFieldValue("NAME")}`;
    for (const b of actionBlocks) {
      const info = catalog.actions[b.type];
      const familyLabel = catalog.families[info.family].label;
      const a = claimName(b, `${article(familyLabel)} ${familyLabel}`);
      if (!a) continue;
      a.family = info.family;
      a.deviceKey = null;
      if (info.devices.length) {
        const deviceName = b.getFieldValue("DEVICE");
        const kind = catalog.devices[info.devices[0]].label;
        const kinds = info.devices.map((t) => catalog.devices[t].label).join(" or ");
        const device = devices.get(deviceName);
        if (!deviceName || deviceName === NONE()) {
          error(`${cap(actionLabel(b))} needs ${article(kind)} ${kind}: add one with Add shared device, then pick it on the block.`);
        } else if (!device || !info.devices.includes(device.block.type)) {
          error(`${cap(actionLabel(b))} uses the ${kind} ${deviceName}, but there's no ${kinds} with that name.`);
        } else {
          a.deviceKey = `${device.block.type}:${deviceName}`;
        }
      }
      if (b.type === "act_custom_animation") {
        const problem = argsProblem(String(b.getFieldValue("ARGS") || ""));
        if (problem) error(`${cap(actionLabel(b))}'s arguments ${problem}`);
      }
      if (b.type === "act_sequence") {
        const rows = trackRows(b);
        if (rows.length < 2) error(`${cap(actionLabel(b))} needs at least two tracks. (For one track, use ActionSound.)`);
        a.totalSeconds = rows.reduce((sum, r) => sum + r[1], 0);
      }
      actions.set(a.name, a);
    }

    // ---- Action groups: on their own, inside triggers, and the wrong answer ----
    const usedActions = new Set();
    const groups = new Map();        // name -> group
    function readGroup(groupBlock) {
      const g = claimName(groupBlock, "an action group");
      if (!g) return null;
      const where = `The group ${g.name}`;
      const refs = [];
      for (const use of ToyBuilder.actionsIn(groupBlock)) {
        const actionName = use.getFieldValue("ACTION");
        if (actionName === NONE()) { error(`${where} has an empty "use" block. Make an action (with Add action) first, then pick it.`); continue; }
        const a = actions.get(actionName);
        if (!a) { error(`${where} uses ${actionName}, but there's no action with that name.`); continue; }
        if (refs.includes(a)) { warning(`${where} uses ${actionName} twice. It only needs it once.`); continue; }
        refs.push(a);
        usedActions.add(actionName);
      }
      if (refs.length === 0) warning(`${where} has no actions in it, so it does nothing.`);

      // Actions in one group play at the same time, so they can't share a device
      const byDevice = new Map();
      for (const a of refs) {
        if (!a.deviceKey) continue;
        if (!byDevice.has(a.deviceKey)) byDevice.set(a.deviceKey, []);
        byDevice.get(a.deviceKey).push(a.name);
      }
      // An animation on a strip and another on a section of it light the same LEDs
      for (const a of refs) {
        const [type, deviceName] = (a.deviceKey || ":").split(":");
        if (type !== "hw_subset" || !stripOfSection.has(deviceName)) continue;
        const strip = stripOfSection.get(deviceName);
        const other = refs.find((x) => x.deviceKey === `hw_strip:${strip}`);
        if (other) warning(`${where} plays ${other.name} on ${strip} and ${a.name} on its section ${deviceName} at the same time. They'll flicker, because both change the LEDs in ${deviceName}.`);
      }
      for (const [key, names] of byDevice) {
        if (names.length < 2) continue;
        const [type, deviceName] = key.split(":");
        const device = catalog.devices[type];
        const list = names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
        error(`${where} plays ${list} at the same time, but they ${names.length === 2 ? "both" : "all"} use the ${device.label} ${deviceName}, and ${device.why}. Put them in different groups.`);
      }

      g.seconds = Number(groupBlock.getFieldValue("SECONDS"));
      for (const a of refs) {
        if (a.totalSeconds && g.seconds < a.totalSeconds) {
          warning(`${where} lasts ${number(g.seconds)} seconds, but ${a.name} takes ${number(a.totalSeconds)} seconds to play all its tracks. Make the group longer to hear them all.`);
        }
      }
      g.refs = refs;
      g.users = 0;
      g.code = `${g.name} = ActionGroup(${[number(g.seconds), ...refs.map((a) => a.name)].join(", ")})`;
      groups.set(g.name, g);
      return g;
    }
    // Groups on their own first, then the ones inside triggers and the game
    const groupBlocks = [];
    const collect = (b) => { if (b.type === "group" && b.isEnabled() && !groupBlocks.includes(b)) groupBlocks.push(b); };
    for (const b of ordered) {
      if (b.type === "group") { let g = b; while (g) { collect(g); g = g.getNextBlock(); } }
    }
    for (const b of ordered) {
      if (catalog.triggers[b.type] || b.type === "game_run") for (const d of b.getDescendants(true)) collect(d);
    }
    groupBlocks.forEach(readGroup);

    // A group block or "use group" block, as the group it means
    function groupFor(b, where) {
      if (b.type === "group") return groups.get(b.getFieldValue("NAME")) || null;
      const name = b.getFieldValue("GROUP");
      if (name === NONE()) { error(`${where} has an empty "use group" block. Make an action group first, then pick it.`); return null; }
      const g = groups.get(name);
      if (!g) error(`${where} uses the group ${name}, but there's no group with that name.`);
      return g || null;
    }

    // ---- Triggers ----
    const triggers = [];
    for (const b of triggerBlocks) {
      const info = catalog.triggers[b.type];
      const t = claimName(b, `${article(info.cls)} ${info.cls}`);
      if (!t) continue;
      t.info = info;
      t.slots = triggerSlots(b);
      for (const s of t.slots) {
        s.groups = s.blocks.map((g) => groupFor(g, t.name)).filter(Boolean);
        s.groups.forEach((g) => { g.users += 1; });
      }
      const total = t.slots.reduce((n, s) => n + s.blocks.length, 0);
      if (total === 0) error(`${t.name} has no action groups. Click the (+) by its action groups to add one, or drag a shared group's handle into it.`);
      if (b.type === "trigger_rfid") {
        const spiName = b.getFieldValue("DEVICE");
        const spi = devices.get(spiName);
        if (!spiName || spiName === NONE()) error(`${t.name} needs an SPI bus: add one with Add shared device, then pick it on the block.`);
        else if (!spi || spi.block.type !== "hw_spi") error(`${t.name} uses the SPI bus ${spiName}, but there's no SPI bus with that name.`);
        // Named tags
        const seenNames = new Set();
        const seenIds = new Map();      // tag ID -> tag name
        for (const s of t.slots.filter((x) => x.keyword === null)) {
          const tag = `the tag ${s.suffix} on ${t.name}`;
          if (seenNames.has(s.suffix)) error(`${t.name} has two tags named ${s.suffix}. Give each tag its own name.`);
          seenNames.add(s.suffix);
          if (RFID_OWN_NAMES.has(s.suffix) || PYTHON_WORDS.has(s.suffix)) error(`${cap(tag)} can't be called ${s.suffix}, because the reader uses that name itself. Give it another name.`);
          const ids = tagIds(b.getFieldValue("TAGIDS" + s.input.slice(3)));
          if (ids.length === 0) error(`${cap(tag)} has no tag IDs. Put the tag on the reader: the serial monitor shows its ID, like "${t.name} read tag 92F88AEE". Type it in tag_ids.`);
          for (const id of ids) {
            if (id.length !== 8) error(`${cap(tag)} has the tag ID ${id}, but tag IDs have 8 letters and numbers, like 92F88AEE.`);
            if (seenIds.has(id)) error(`The tag ID ${id} is in two of ${t.name}'s tags: ${seenIds.get(id)} and ${s.suffix}. A tag ID can only be in one.`);
            seenIds.set(id, s.suffix);
          }
          if (s.blocks.length === 0) error(`${cap(tag)} has no action groups. Click the (+) by its action_groups to add one.`);
        }
      }
      if (b.type === "trigger_switch") {
        for (const s of t.slots) if (s.blocks.length === 0 && total > 0) warning(`${t.name} does nothing when switched ${s.suffix}.`);
      }
      triggers.push(t);
    }

    // ---- Pins ----
    const pinUsers = new Map();
    const sharedRst = new Set();    // RFID readers can share one RST pin
    const usePin = (pin, who) => { if (!pinUsers.has(pin)) pinUsers.set(pin, []); pinUsers.get(pin).push(who); };
    for (const b of mp3s) b.getFieldValue("UART").split(",").forEach((p) => usePin(p, b.getFieldValue("NAME")));
    for (const b of spis) b.getFieldValue("PINS").split(",").forEach((p) => usePin(p, b.getFieldValue("NAME")));
    for (const b of [...strips, ...servos, ...actionBlocks, ...triggerBlocks]) {
      const fields = Object.keys(ToyBuilder.PIN_FIELDS[b.type] || {});
      for (const f of fields) {
        const part = fields.length > 1 ? ` (${f.replace("_PIN", "").toLowerCase()})` : "";
        const who = `${b.getFieldValue("NAME")}${part}`;
        if (b.type === "trigger_rfid" && f === "RST_PIN") sharedRst.add(who);
        usePin(b.getFieldValue(f), who);
      }
    }
    const clashPins = new Set();
    for (const [pin, users] of pinUsers) {
      if (users.length > 1 && !users.every((who) => sharedRst.has(who))) clashPins.add(pin);
      if (clashPins.has(pin)) error(`${pin === "LED" ? "The built-in LED" : `Pin ${pin}`} is used by ${users.join(" and ")}. Each pin can only be used once.`);
    }

    // ---- How it runs ----
    let game = null;
    if (toyRuns.length + gameRuns.length > 1) error('There are two run blocks (Toy or InstructionGame). Delete one: right-click it, or drag it to the trash.');
    if (gameRuns.length > 0) {
      const g = gameRuns[0];
      const instrName = g.getFieldValue("INSTRUCTIONS");
      const instr = triggers.find((t) => t.name === instrName);
      game = { block: g, instr: null, wrong: null, targets: [], streaks: [] };
      if (!instrName || instrName === NONE()) {
        error("Choose the instruction_trigger in the InstructionGame block.");
      } else if (!instr) {
        error(`The InstructionGame's instruction_trigger is ${instrName}, but there's no trigger with that name.`);
      } else {
        game.instr = instr;
        const targets = new Map();       // "joystick|up" -> { trigger, slot, text }
        for (const t of triggers) {
          for (const s of t.slots) targets.set(s.suffix ? `${t.name}|${s.suffix}` : t.name, { trigger: t, slot: s, text: s.suffix ? `${t.name}.${s.suffix}` : t.name });
        }
        const done = new Set();
        for (const group of instr.slots[0].groups) {
          if (done.has(group)) continue;
          done.add(group);
          const block = ws.getBlocksByType("group", false).find((b) => b.getFieldValue("NAME") === group.name);
          const value = block.getFieldValue("TARGET");
          const which = `The instruction ${group.name}`;
          if (!value || value === NONE()) { error(`${which} doesn't have a target. Choose which trigger it asks for in its target row.`); continue; }
          const target = targets.get(value);
          if (!target) { error(`${which}'s target is ${value.replace("|", ".")}, but there's no trigger with that name.`); continue; }
          if (target.trigger === instr) { error(`${which}'s target is ${instr.name} itself. It should be a different trigger.`); continue; }
          if (target.trigger.block.type === "trigger_joystick" && target.slot.groups.length === 0) {
            error(`${which}'s target is ${target.text}, but ${target.text} has no action groups, so it can't be activated. Give it a group.`);
            continue;
          }
          if (target.slot.groups.length === 0) warning(`${which}'s target is ${target.text}, which has no action groups, so nothing plays when the user gets it right.`);
          game.targets.push([group, target]);
        }
      }
      const wrong = chain(g, "WRONG");
      if (wrong.length > 1) error("The InstructionGame's wrong_answer_group can only be one group.");
      if (wrong.length > 0) {
        game.wrong = groupFor(wrong[0], "The InstructionGame's wrong_answer_group");
        if (game.wrong) game.wrong.users += 1;
      }
      // Streak rewards: one group for each number in a row
      const seenCounts = new Set();
      g.streakRows().forEach((count, i) => {
        const which = `The InstructionGame's reward group for ${count} in a row`;
        if (seenCounts.has(count)) error(`The InstructionGame has two reward groups for ${count} in a row. Change one of the numbers, or remove one with its (−).`);
        seenCounts.add(count);
        const reward = chain(g, "STREAK" + i);
        if (reward.length === 0) { error(`${which} is empty. Add an action group with the (+) by reward group, or remove the reward with its (−).`); return; }
        if (reward.length > 1) error(`${which} can only be one group.`);
        const rg = groupFor(reward[0], which);
        if (rg) { rg.users += 1; game.streaks.push([count, rg]); }
      });
    }

    // A custom animation's class can't have the same name as a block
    for (const a of actions.values()) {
      if (a.block.type !== "act_custom_animation") continue;
      const cls = a.block.getFieldValue("CLASS");
      if (owners.has(cls) || USED_NAMES[cls] || PYTHON_WORDS.has(cls) || /^(True|False|None)$/.test(cls)) {
        error(`${cap(actionLabel(a.block))} uses the animation class ${cls}, but code.py already uses that name for something else. Rename the other block.`);
      }
    }
    for (const g of groups.values()) if (g.users === 0) warning(`The group ${g.name} isn't used by any trigger. Drag its handle into a trigger, or delete it.`);
    for (const [name, a] of actions) {
      if (!usedActions.has(name)) warning(`${cap(actionLabel(a.block))} isn't used in any group.`);
    }
    for (const [name, d] of devices) {
      const usedBySection = d.block.type === "hw_strip" && subsets.some((b) => b.getFieldValue("DEVICE") === name);
      if (d.block.type === "hw_spi") {
        if (!triggers.some((t) => t.block.type === "trigger_rfid" && t.block.getFieldValue("DEVICE") === name)) warning(`The SPI bus ${name} isn't used by any RFID reader.`);
        continue;
      }
      if (!usedBySection && ![...actions.values()].some((a) => a.deviceKey === `${d.block.type}:${name}`)) {
        warning(`The ${catalog.devices[d.block.type].label} ${name} isn't used by any action.`);
      }
    }
    if (triggers.length === 0) error("Add a trigger (with Add trigger), like a button, so the toy has something to respond to.");
    if (toyRuns.length + gameRuns.length === 0) error("Choose a run mode above the blocks: Toy, or Instruction game.");

    // ---- Write the code ----
    // Each line remembers the block that made it (lineBlocks[i] is a block id,
    // or null), so the page can highlight a selected block's lines.
    const out = [];
    const lineBlocks = [];
    const line = (s = "", block = null) => {
      for (const l of s.split("\n")) { out.push(l); lineBlocks.push(block ? block.id : null); }
    };
    const usedActionTypes = new Set([...actions.values()].map((a) => a.block.type));
    const usedTriggerTypes = new Set(triggers.map((t) => t.block.type));

    line("# code.py for a Making a Difference toy, made with the Toy Code Builder.");
    line("# To change the toy, open this file in the builder. Values you change here");
    line("# (pins, numbers, colours, track numbers) come back into the blocks; other");
    line("# changes, like new lines, don't. Comments you add aren't kept.");
    line();
    line("import board");
    if (mp3s.length || spis.length) line("import busio");
    if (servos.length) line("import pwmio");
    if (strips.length) line("import neopixel");
    if (servos.length) line("from adafruit_motor import servo");
    if (subsets.length) line("from adafruit_led_animation.helper import PixelSubset");
    // Animation classes: the patterns in the list, and custom ones
    const animationImports = [];
    for (const a of actions.values()) {
      if (a.block.type === "act_animation") {
        const p = a.block.getFieldValue("PATTERN");
        animationImports.push(`from ${catalog.animationModule(p)} import ${p}`);
      } else if (a.block.type === "act_custom_animation") {
        animationImports.push(`from ${a.block.getFieldValue("MODULE")} import ${a.block.getFieldValue("CLASS")}`);
      }
    }
    [...new Set(animationImports)].sort().forEach((l) => line(l));
    line();
    if (mp3s.length) line("from dyplayer import DYPlayer");
    const actionImports = [];
    for (const [type, info] of Object.entries(catalog.actions)) if (usedActionTypes.has(type)) actionImports.push(`from ${info.module} import ${info.cls}`);
    [...new Set(actionImports)].forEach((l) => line(l));
    line("from action_object.action_group import ActionGroup");
    for (const [type, info] of Object.entries(catalog.triggers)) if (usedTriggerTypes.has(type)) line(`from ${info.module} import ${info.cls}`);
    if (game || toyRuns.length) line(`from toy import ${game ? "InstructionGame" : "Toy"}`);
    line();

    // Hardware settings: every pin in one place
    const settings = [];
    const settingsOf = (block) => pinSettings(block).map((s) => [...s, block]);
    for (const t of triggers) settings.push(...settingsOf(t.block));
    for (const a of actions.values()) if (a.block.type === "act_led") settings.push(...settingsOf(a.block));
    for (const d of devices.values()) settings.push(...settingsOf(d.block));
    const constants = new Map();
    for (const [n] of settings) constants.set(n, (constants.get(n) || 0) + 1);
    for (const [n, count] of constants) if (count > 1) error(`Two blocks' names both make the pin setting ${n}. Rename one of them.`);
    // ---- Wiring: each pin setting, and how each part is powered ----
    const colourOf = (block) => (catalog.devices[block.type] ? catalog.colours.hardware :
      catalog.triggers[block.type] ? catalog.colours.trigger : catalog.families.led.colour);
    // A shared pin is one row, "shared MOSI for rfid_1, rfid_2", and
    // highlights when any of the blocks that use it is selected
    const readersOn = (spiName) => triggers.filter((t) => t.block.type === "trigger_rfid" && t.block.getFieldValue("DEVICE") === spiName).map((t) => t.block);
    const roleOf = (constant) => constant.replace(/_PIN$/, "").split("_").pop();
    const sharedText = (role, blocks) => `shared ${role} for ${blocks.length ? blocks.map((b) => b.getFieldValue("NAME")).join(", ") : "(no RFID readers yet)"}`;
    const wiringPins = [];
    for (const [n, v, text, block] of settings) {
      if (!v.startsWith("board.")) continue;
      const pin = v.slice("board.".length);
      const row = { pin, text, block: block.id, blocks: [block.id], name: block.getFieldValue("NAME"), colour: colourOf(block), clash: clashPins.has(pin) };
      if (block.type === "hw_spi") {
        const readers = readersOn(row.name);
        Object.assign(row, { text: sharedText(roleOf(n), readers), blocks: [block.id, ...readers.map((b) => b.id)] });
      }
      const same = !row.clash && wiringPins.find((r) => r.pin === pin);
      if (same) {             // readers sharing one RST pin
        const users = [...same.blocks, block.id].map((id) => ws.getBlockById(id));
        Object.assign(same, { text: sharedText(roleOf(n), users), blocks: users.map((b) => b.id) });
        continue;
      }
      wiringPins.push(row);
    }
    const wiring = {
      pins: wiringPins,
      parts: [...triggers.map((t) => t.block), ...[...actions.values()].map((a) => a.block).filter((b) => b.type === "act_led"),
        ...[...devices.values()].map((d) => d.block)]
        .filter((b) => catalog.wiring[b.type])
        .map((b) => {
          const builtin = b.type === "act_led" && b.getFieldValue("PIN") === "LED";
          return {
            name: b.getFieldValue("NAME"), block: b.id, colour: colourOf(b),
            cls: (catalog.devices[b.type] || catalog.triggers[b.type] || catalog.actions[b.type]).cls,
            power: builtin ? "" : catalog.wiring[b.type].power,
            note: builtin ? "The Pico's built-in LED: nothing to wire." : catalog.wiring[b.type].note,
          };
        }),
    };

    if (settings.length) {
      line("### --- Hardware settings. Change these to match how your toy is wired.");
      const w1 = Math.max(...settings.map((s) => s[0].length));
      const w2 = Math.max(...settings.map((s) => s[1].length));
      for (const [n, v, c, block] of settings) line(`${n.padEnd(w1)} = ${v.padEnd(w2)}  # ${c}`, block);
      line();
    }

    if (devices.size) {
      line("### --- Shared hardware");
      for (const d of devices.values()) line(deviceCode(d.block), d.block);
      line();
    }

    if (actions.size) {
      line("### --- Actions");
      for (const a of actions.values()) line(`${a.name} = ${actionCode(a.block)}`, a.block);
      line();
    }

    if (groups.size) {
      line("### --- Action groups. ActionGroup(duration, actions...) plays the actions together.");
      for (const g of groups.values()) line(g.code, g.block);
      line();
    }

    line("### --- Triggers. Each activation plays the trigger's next action group.");
    for (const t of triggers) {
      const args = triggerArgs(t.block, t.slots.map((s) => Object.assign({}, s, { names: s.groups.map((g) => g.name) })));
      renderCall(`${t.name} = ${t.info.cls}(`, args).forEach((l) => line(l, t.block));
    }
    line();

    const allTriggers = { kw: "triggers", items: triggers.map((t) => t.name) };
    if (game && game.instr) {
      line("### --- The target each instruction asks for");
      for (const [g, target] of game.targets) {
        line(`${g.name}.set_data("target", ${target.trigger.name}${target.slot.suffix ? "." + target.slot.suffix : ""})`, g.block);
      }
      line();
      line("### --- Run the game");
      const args = [`instruction_trigger=${game.instr.name}`, allTriggers];
      if (game.wrong) args.push(`wrong_answer_group=${game.wrong.name}`);
      if (game.streaks.length) args.push({ kw: "streak_rewards", open: "{", close: "}", items: game.streaks.map(([n, rg]) => `${n}: ${rg.name}`) });
      renderCall("game = InstructionGame(", args).forEach((l) => line(l, gameRuns[0]));
      line("game.run()", gameRuns[0]);
    } else if (toyRuns.length) {
      line("### --- Run the toy");
      renderCall("toy = Toy(", [allTriggers]).forEach((l) => line(l, toyRuns[0]));
      line("toy.run()", toyRuns[0]);
    }
    line();
    line("# ----------------------------------------------------------------------------");
    line("# The Toy Code Builder uses the line below to reopen this toy. Don't edit it.");
    // The project, with a fingerprint of the code above, so the builder can
    // tell whether the code was changed by hand (see code_edits.js)
    const savedProject = ToyBuilder.saveProject(ws);
    if (ToyBuilder.codeFingerprint) savedProject.code = ToyBuilder.codeFingerprint(out.join("\n"));
    line(ToyBuilder.PROJECT_MARKER + JSON.stringify(savedProject));

    // ---- Files for the Pico ----
    const files = [...catalog.picoFiles.always];
    if (mp3s.length) files.push(...catalog.picoFiles.hw_mp3);
    if (strips.length) files.push(...catalog.picoFiles.hw_strip);
    if (servos.length) files.push(...catalog.picoFiles.hw_servo);
    if (usedTriggerTypes.has("trigger_ping")) files.push(...catalog.picoFiles.trigger_ping);
    if (usedTriggerTypes.has("trigger_rfid")) files.push(...catalog.picoFiles.trigger_rfid);

    return { code: out.join("\n") + "\n", problems, files, lineBlocks, wiring };
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
