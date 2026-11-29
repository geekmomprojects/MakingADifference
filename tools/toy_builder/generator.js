// Turns the blocks in the workspace into code.py, and checks them for problems.
//
// ToyBuilder.generate(workspace) returns:
//   code     - the text of code.py
//   problems - [{ level: "error" | "warning", text }]. Errors stop the toy
//              from working; warnings are worth a look but don't.
//   files    - the files the toy needs in the Pico's lib folder

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});
  const catalog = ToyBuilder.catalog;

  const PYTHON_RESERVED = new Set([
    "False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue",
    "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in",
    "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
    // names the generated code already uses
    "board", "busio", "neopixel", "player", "pixels", "toy", "time",
  ]);

  // "Blue Chase!" -> "blue_chase"
  function identifier(name) {
    let id = String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (!id) return "";
    if (/^[0-9]/.test(id)) id = "action_" + id;
    if (PYTHON_RESERVED.has(id)) id = id + "_action";
    return id;
  }
  ToyBuilder.identifier = identifier;

  const number = (n) => String(Number(n));
  const colourTuple = (name) => {
    const entry = catalog.ledColours.find(([n]) => n === name) || catalog.ledColours[0];
    return `(${entry[1].join(", ")})`;
  };
  const pinValue = (pin) => `board.${pin}`;

  // Statement blocks chained one after another inside an input
  function chain(block, inputName) {
    const result = [];
    let child = block.getInputTargetBlock(inputName);
    while (child) {
      if (child.isEnabled()) result.push(child);
      child = child.getNextBlock();
    }
    return result;
  }

  ToyBuilder.generate = function (ws) {
    const problems = [];
    const error = (text) => problems.push({ level: "error", text });
    const warning = (text) => problems.push({ level: "warning", text });

    const enabled = (type) => ws.getBlocksByType(type, true).filter((b) => b.isEnabled() && !b.getParent());
    const mp3s = enabled("hw_mp3");
    const strips = enabled("hw_strip");
    const sounds = enabled("act_sound");
    const animations = enabled("act_animation");
    const leds = enabled("act_led");
    const buttons = enabled("trigger_button");

    // ---- Check the hardware ----
    if (mp3s.length > 1) error("There's more than one MP3 player block. A toy can have only one MP3 player.");
    if (strips.length > 1) error("There's more than one LED strip block. This version of the builder supports one LED strip.");
    if (sounds.length > 0 && mp3s.length === 0) error(`Add an MP3 player block (in Hardware): the sound "${sounds[0].getFieldValue("NAME")}" needs one.`);
    if (animations.length > 0 && strips.length === 0) error(`Add an LED strip block (in Hardware): the animation "${animations[0].getFieldValue("NAME")}" needs one.`);
    if (mp3s.length > 0 && sounds.length === 0) warning("The MP3 player isn't used by any sound.");
    if (strips.length > 0 && animations.length === 0) warning("The LED strip isn't used by any animation.");

    // ---- Check the actions ----
    const actions = new Map();        // name -> { block, id }
    const idsSeen = new Map();        // python identifier -> name
    for (const block of [...sounds, ...animations, ...leds]) {
      const name = block.getFieldValue("NAME").trim();
      const id = identifier(name);
      if (!id) { error("An action has no name. Give it a name with at least one letter or number."); continue; }
      if (actions.has(name) || idsSeen.has(id)) {
        error(`Two actions are named "${name}"${idsSeen.has(id) && idsSeen.get(id) !== name ? ` (or "${idsSeen.get(id)}", which becomes the same name in Python)` : ""}. Give each action its own name.`);
        continue;
      }
      actions.set(name, { block, id });
      idsSeen.set(id, name);
    }

    // ---- Check the buttons and what they play ----
    if (buttons.length === 0) error("Add a button (in Buttons) so the toy has something to respond to.");
    const usedActions = new Set();
    const buttonIds = new Set();
    const buttonInfo = [];
    for (const block of buttons) {
      const name = block.getFieldValue("NAME").trim();
      const id = identifier(name);
      const label = `Button ${name}`;
      if (!id) { error("A button has no name. Give it a name, like A or B."); continue; }
      if (buttonIds.has(id)) { error(`Two buttons are named "${name}". Give each button its own name.`); continue; }
      buttonIds.add(id);

      const groups = [];
      for (const groupBlock of chain(block, "GROUPS")) {
        const refs = [];
        for (const ref of chain(groupBlock, "ACTIONS")) {
          const actionName = ref.getFieldValue("ACTION");
          if (actionName === ToyBuilder.NO_ACTIONS) { error(`A group in ${label} has an empty action. Make an action (in Actions) first, then pick it.`); continue; }
          if (!actions.has(actionName)) { error(`${label} plays "${actionName}", but there's no action with that name.`); continue; }
          if (refs.includes(actionName)) { warning(`A group in ${label} uses "${actionName}" twice. It only needs it once.`); continue; }
          refs.push(actionName);
          usedActions.add(actionName);
        }
        if (refs.length === 0) warning(`A group in ${label} has no actions in it, so it does nothing.`);

        // Actions in the same group play at the same time, so two of them
        // can't use the same device (e.g. two animations on the LED strip)
        const byDevice = new Map();
        for (const actionName of refs) {
          const uses = catalog.actionKinds[actions.get(actionName).block.type].uses;
          if (!uses) continue;
          if (!byDevice.has(uses)) byDevice.set(uses, []);
          byDevice.get(uses).push(`"${actionName}"`);
        }
        for (const [device, names] of byDevice) {
          if (names.length > 1) {
            const d = catalog.devices[device];
            const list = names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
            error(`A group in ${label} plays ${list} at the same time, but they ${names.length === 2 ? "both" : "all"} use ${d.name}, and ${d.why}. Put them in different groups.`);
          }
        }
        groups.push({ seconds: groupBlock.getFieldValue("SECONDS"), refs });
      }
      if (groups.length === 0) error(`${label} has no groups. Put a "play together" group inside it.`);
      buttonInfo.push({ block, name, id, label, groups });
    }

    for (const [name, a] of actions) {
      if (!usedActions.has(name)) warning(`The action "${name}" isn't used by any button.`);
      if (a.id.startsWith("button_") && buttonIds.has(a.id.slice("button_".length))) {
        error(`The action "${name}" has the same name as a button. Give it a different name.`);
      }
    }

    // ---- Check pins ----
    const pinUsers = new Map();
    const usePin = (pin, who) => { if (!pinUsers.has(pin)) pinUsers.set(pin, []); pinUsers.get(pin).push(who); };
    for (const b of mp3s) { const [tx, rx] = b.getFieldValue("UART").split(","); usePin(tx, "the MP3 player"); usePin(rx, "the MP3 player"); }
    for (const b of strips) usePin(b.getFieldValue("PIN"), "the LED strip");
    for (const b of buttons) usePin(b.getFieldValue("PIN"), `Button ${b.getFieldValue("NAME")}`);
    for (const b of leds) usePin(b.getFieldValue("PIN"), `the LED "${b.getFieldValue("NAME")}"`);
    for (const [pin, users] of pinUsers) {
      if (users.length > 1) {
        const where = pin === "LED" ? "the built-in LED" : `pin ${pin}`;
        error(`${where} is used by ${users.join(" and ")}. Each pin can only be used once.`);
      }
    }

    // ---- Write the code ----
    const mp3 = mp3s[0], strip = strips[0];
    const out = [];
    const line = (s = "") => out.push(s);

    line("# code.py for a Making a Difference toy, made with the Toy Code Builder.");
    line("# To change the toy, open this file in the builder. (The builder reads the");
    line("# project line at the end of this file, so changes you make to the code");
    line("# itself won't show up there.)");
    line();
    line("import board");
    if (mp3) line("import busio");
    if (strip) line("import neopixel");
    const patterns = [...new Set(animations.map((b) => b.getFieldValue("PATTERN")))].sort();
    for (const p of patterns) line(`from ${catalog.animations[p].module} import ${p}`);
    line();
    if (mp3) line("from dyplayer import DYPlayer");
    if (sounds.length) line("from action_object.action_sound import ActionSound");
    if (animations.length) line("from action_object.action_animation import ActionAnimation");
    if (leds.length) line("from action_object.action_led import ActionLED");
    line("from action_object.action_group import ActionGroup");
    line("from trigger_object.button_trigger import ButtonTrigger");
    line("from toy import Toy");
    line();

    // Hardware settings
    const settings = [];
    for (const btn of buttonInfo) settings.push([`BUTTON_${btn.id.toUpperCase()}_PIN`, pinValue(btn.block.getFieldValue("PIN")), btn.label]);
    for (const b of leds) {
      const a = actions.get(b.getFieldValue("NAME").trim());
      if (a) settings.push([`${a.id.toUpperCase()}_PIN`, pinValue(b.getFieldValue("PIN")), `LED "${b.getFieldValue("NAME").trim()}"`]);
    }
    if (strip) {
      settings.push(["PIXELS_PIN", pinValue(strip.getFieldValue("PIN")), "LED strip data in"]);
      settings.push(["NUM_PIXELS", number(strip.getFieldValue("COUNT")), "Number of LEDs on the strip"]);
    }
    if (mp3) {
      const [tx, rx] = mp3.getFieldValue("UART").split(",");
      settings.push(["MP3_TX_PIN", pinValue(tx), "Pico TX -> MP3 player RX"]);
      settings.push(["MP3_RX_PIN", pinValue(rx), "Pico RX <- MP3 player TX"]);
    }
    line("### --- Hardware settings. Change these to match how your toy is wired.");
    const nameWidth = Math.max(...settings.map((s) => s[0].length), 0);
    const valueWidth = Math.max(...settings.map((s) => s[1].length), 0);
    for (const [n, v, c] of settings) line(`${n.padEnd(nameWidth)} = ${v.padEnd(valueWidth)}  # ${c}`);
    line();

    if (mp3 || strip) {
      line("### --- Shared hardware");
      if (mp3) line("player = DYPlayer(uart=busio.UART(MP3_TX_PIN, MP3_RX_PIN, baudrate=9600))");
      if (strip) line(`pixels = neopixel.NeoPixel(PIXELS_PIN, NUM_PIXELS, brightness=${number(strip.getFieldValue("BRIGHTNESS"))}, auto_write=False)`);
      line();
    }

    if (actions.size) {
      line("### --- Actions");
      const width = Math.max(...[...actions.values()].map((a) => a.id.length));
      for (const [, a] of actions) {
        const b = a.block;
        let code;
        if (b.type === "act_sound") {
          const stop = Number(b.getFieldValue("STOP"));
          code = `ActionSound(player, ${number(b.getFieldValue("TRACK"))}${stop > 0 ? `, track_duration=${number(stop)}` : ""})`;
        } else if (b.type === "act_animation") {
          const p = b.getFieldValue("PATTERN");
          const info = catalog.animations[p];
          const args = ["pixels"];
          if (info.speed) args.push(`speed=${number(b.getFieldValue("SPEED"))}`);
          if (info.colour) args.push(`color=${colourTuple(b.getFieldValue("COLOUR"))}`);
          code = `ActionAnimation(${p}(${args.join(", ")}))`;
        } else {
          code = `ActionLED(${a.id.toUpperCase()}_PIN)`;
        }
        line(`${a.id.padEnd(width)} = ${code}`);
      }
      line();
    }

    line("### --- Buttons. Each press plays the button's next action group.");
    for (const btn of buttonInfo) {
      const start = `button_${btn.id} = ButtonTrigger(`;
      const indent = " ".repeat(start.length);
      const groupCode = btn.groups.map((g) => {
        const refs = g.refs.map((r) => actions.get(r).id);
        return `ActionGroup(${[number(g.seconds), ...refs].join(", ")})`;
      });
      const options = [];
      if (btn.block.getFieldValue("ORDER") === "random") options.push("random_actions=True");
      if (btn.block.getFieldValue("RESTART") === "stop") options.push("allow_restart=False");
      const tail = options.length ? `, ${options.join(", ")})` : ")";
      if (groupCode.length <= 1) {
        line(`${start}"${btn.label}", BUTTON_${btn.id.toUpperCase()}_PIN, [${groupCode.join("")}]${tail}`);
      } else {
        line(`${start}"${btn.label}", BUTTON_${btn.id.toUpperCase()}_PIN,`);
        groupCode.forEach((g, i) => {
          const open = i === 0 ? "[" : " ";
          const close = i === groupCode.length - 1 ? `]${tail}` : ",";
          line(`${indent}${open}${g}${close}`);
        });
      }
    }
    line();
    line("### --- Run the toy");
    line(`toy = Toy([${buttonInfo.map((b) => `button_${b.id}`).join(", ")}])`);
    line("toy.run()");
    line();
    line("# ----------------------------------------------------------------------------");
    line("# The Toy Code Builder uses the line below to reopen this toy. Don't edit it.");
    line(ToyBuilder.PROJECT_MARKER + JSON.stringify(ToyBuilder.saveProject(ws)));

    // ---- Files for the Pico ----
    const files = [...catalog.picoFiles.always, ...catalog.picoFiles.buttons];
    if (mp3) files.push(...catalog.picoFiles.mp3);
    if (strip) files.push(...catalog.picoFiles.strip);

    return { code: out.join("\n") + "\n", problems, files };
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
