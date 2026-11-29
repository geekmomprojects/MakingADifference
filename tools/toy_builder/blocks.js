// Block definitions for the Toy Code Builder, plus the workspace behaviour
// that keeps names unique and references up to date.
//
// Kinds of block:
//   Hardware (shared devices):  hw_mp3, hw_strip
//   Actions (each has a name):  act_sound, act_animation, act_led
//   Triggers:                   trigger_button  - holds group blocks
//   Inside triggers:            group           - holds action_ref blocks
//                               action_ref      - names one action
//
// A button isn't a hardware block: only its own trigger uses it, so its pin
// is set on the trigger block (the same rule the library follows).

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});
  const Blockly = root.Blockly;
  const catalog = ToyBuilder.catalog;
  const colours = catalog.colours;

  const ACTION_TYPES = ["act_sound", "act_animation", "act_led"];
  const NO_ACTIONS = "__none__";
  ToyBuilder.ACTION_TYPES = ACTION_TYPES;
  ToyBuilder.NO_ACTIONS = NO_ACTIONS;

  // The workspace the student is building in (set by the page or the tests)
  ToyBuilder.mainWorkspace = null;
  ToyBuilder.setMainWorkspace = function (ws) { ToyBuilder.mainWorkspace = ws; };

  // ---------- Field helpers ----------

  const pinOptions = () => catalog.pins.map((p) => [p, p]);

  // Names may contain letters, digits, spaces, "-" and "_"
  function nameValidator(text) {
    return text.replace(/[^A-Za-z0-9 _-]/g, "");
  }
  function nameField(defaultName) {
    return new Blockly.FieldTextInput(defaultName, nameValidator);
  }

  // Each kind of action has its own colour and icon (see catalog.js)
  const kindOf = (type) => catalog.actionKinds[type];
  const kindIcon = (type) => new Blockly.FieldImage(kindOf(type).icon, 18, 18, kindOf(type).label);
  const BLANK_ICON = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"/>');

  // All the actions in the workspace: [{ name, type }], for the action_ref dropdown
  ToyBuilder.getActions = function () {
    const ws = ToyBuilder.mainWorkspace;
    if (!ws) return [];
    const actions = [];
    for (const type of ACTION_TYPES) {
      for (const block of ws.getBlocksByType(type, true)) {
        const name = block.getFieldValue("NAME");
        if (name && !actions.some((a) => a.name === name)) actions.push({ name, type });
      }
    }
    return actions;
  };
  ToyBuilder.getActionNames = () => ToyBuilder.getActions().map((a) => a.name);

  // The kind (sound, animation, LED) of the action with this name, or null
  ToyBuilder.getActionKind = function (name) {
    const action = ToyBuilder.getActions().find((a) => a.name === name);
    return action ? kindOf(action.type) : null;
  };

  function actionMenu() {
    const actions = ToyBuilder.getActions();
    if (actions.length === 0) return [["(no actions yet)", NO_ACTIONS]];
    return actions.map((a) => [`${a.name} (${kindOf(a.type).label})`, a.name]);
  }

  // ---------- Hardware blocks ----------

  Blockly.Blocks["hw_mp3"] = {
    init() {
      this.appendDummyInput()
        .appendField("MP3 player on pins")
        .appendField(new Blockly.FieldDropdown(
          catalog.uartPairs.map(([tx, rx]) => [`TX ${tx} / RX ${rx}`, `${tx},${rx}`])), "UART");
      this.setFieldValue("GP8,GP9", "UART");
      this.setColour(colours.hardware);
      this.setTooltip("The MP3 player that plays sounds. Connect the Pico's TX pin to the player's RX pin, and the Pico's RX pin to the player's TX pin.");
    },
  };

  Blockly.Blocks["hw_strip"] = {
    init() {
      this.appendDummyInput()
        .appendField("LED strip on pin")
        .appendField(new Blockly.FieldDropdown(pinOptions), "PIN")
        .appendField("with")
        .appendField(new Blockly.FieldNumber(9, 1, 1000, 1), "COUNT")
        .appendField("LEDs");
      this.appendDummyInput()
        .appendField("brightness")
        .appendField(new Blockly.FieldNumber(0.2, 0.01, 1, 0.01), "BRIGHTNESS")
        .appendField("(0.01 to 1)");
      this.setFieldValue("GP27", "PIN");
      this.setColour(colours.hardware);
      this.setTooltip("A strip of NeoPixel (WS2812) LEDs. The pin is the strip's data-in wire.");
    },
  };

  // ---------- Action blocks ----------

  Blockly.Blocks["act_sound"] = {
    init() {
      this.appendDummyInput()
        .appendField(kindIcon("act_sound"))
        .appendField("Sound")
        .appendField(nameField("song 1"), "NAME")
        .appendField("plays track")
        .appendField(new Blockly.FieldNumber(1, 1, 9999, 1), "TRACK");
      this.appendDummyInput()
        .appendField("stop after")
        .appendField(new Blockly.FieldNumber(0, 0, 600, 0.1), "STOP")
        .appendField("seconds (0 = when its group ends)");
      this.setColour(kindOf("act_sound").colour);
      this.setTooltip("Plays one track on the MP3 player. Track numbers follow the order the files were saved to the SD card.");
    },
  };

  Blockly.Blocks["act_animation"] = {
    init() {
      this.appendDummyInput()
        .appendField(kindIcon("act_animation"))
        .appendField("Animation")
        .appendField(nameField("lights 1"), "NAME")
        .appendField(new Blockly.FieldDropdown(Object.keys(catalog.animations).map((a) => [a, a])), "PATTERN");
      this.appendDummyInput()
        .appendField("colour")
        .appendField(new Blockly.FieldDropdown(catalog.ledColours.map(([name]) => [name, name])), "COLOUR")
        .appendField("speed")
        .appendField(new Blockly.FieldNumber(0.1, 0.01, 10, 0.01), "SPEED")
        .appendField("seconds per step");
      this.setFieldValue("Chase", "PATTERN");
      this.setFieldValue("blue", "COLOUR");
      this.setColour(kindOf("act_animation").colour);
      this.setTooltip("Runs an LED animation on the LED strip. Rainbow ignores the colour, and Solid ignores the speed. A smaller speed is faster.");
    },
  };

  Blockly.Blocks["act_led"] = {
    init() {
      this.appendDummyInput()
        .appendField(kindIcon("act_led"))
        .appendField("LED")
        .appendField(nameField("LED 1"), "NAME")
        .appendField("on pin")
        .appendField(new Blockly.FieldDropdown(() => [["built-in LED", "LED"], ...pinOptions()]), "PIN");
      this.setColour(kindOf("act_led").colour);
      this.setTooltip("Turns a single LED on while its group plays. Connect the LED (with a resistor) between the pin and GND.");
    },
  };

  // ---------- Triggers, groups and references ----------

  Blockly.Blocks["trigger_button"] = {
    init() {
      this.appendDummyInput()
        .appendField("When button")
        .appendField(nameField("A"), "NAME")
        .appendField("on pin")
        .appendField(new Blockly.FieldDropdown(pinOptions), "PIN")
        .appendField("is pressed");
      this.appendDummyInput()
        .appendField("play these groups")
        .appendField(new Blockly.FieldDropdown([["in order", "in_order"], ["at random", "random"]]), "ORDER");
      this.appendStatementInput("GROUPS").setCheck("Group");
      this.appendDummyInput()
        .appendField("if pressed while playing:")
        .appendField(new Blockly.FieldDropdown([["start the next group", "next"], ["stop", "stop"]]), "RESTART");
      this.setFieldValue("GP16", "PIN");
      this.setColour(colours.trigger);
      this.setTooltip("A push button connected between the pin and GND. Each press plays the next group inside this block.");
    },
  };

  Blockly.Blocks["group"] = {
    init() {
      this.appendDummyInput()
        .appendField("play together for")
        .appendField(new Blockly.FieldNumber(5, 0.1, 3600, 0.1), "SECONDS")
        .appendField("seconds");
      this.appendStatementInput("ACTIONS").setCheck("ActionRef");
      this.setPreviousStatement(true, "Group");
      this.setNextStatement(true, "Group");
      this.setColour(colours.group);
      this.setTooltip("An action group: the actions inside start together, play for this many seconds, then stop together.");
    },
  };

  Blockly.Blocks["action_ref"] = {
    init() {
      this.appendDummyInput()
        .appendField(new Blockly.FieldImage(BLANK_ICON, 18, 18, ""), "ICON")
        .appendField(new Blockly.FieldDropdown(actionMenu), "ACTION");
      this.setPreviousStatement(true, "ActionRef");
      this.setNextStatement(true, "ActionRef");
      this.setColour(colours.unknown);
      this.setTooltip("One of the actions you've named. Pick which one from the list.");
      this.showKind();
    },
    // Called by Blockly whenever something in the workspace changes
    onchange() {
      this.showKind();
    },
    // Take the colour and icon of the action this block names
    showKind() {
      const kind = ToyBuilder.getActionKind(this.getFieldValue("ACTION"));
      const colour = kind ? kind.colour : colours.unknown;
      if (String(this.getColour()).toLowerCase() !== colour.toLowerCase()) this.setColour(colour);
      const iconField = this.getField("ICON");
      const src = kind ? kind.icon : BLANK_ICON;
      if (iconField.getValue() !== src) {
        Blockly.Events.disable();       // only the picture changes, so don't record it for undo
        try { iconField.setValue(src); } finally { Blockly.Events.enable(); }
      }
    },
  };

  // ---------- Toolbox ----------

  ToyBuilder.toolbox = {
    kind: "categoryToolbox",
    contents: [
      { kind: "category", name: "Hardware", colour: colours.hardware, contents: [
        { kind: "label", text: "Shared devices (add each one once)" },
        { kind: "block", type: "hw_mp3" },
        { kind: "block", type: "hw_strip" },
      ] },
      { kind: "category", name: "Actions", colour: colours.action, contents: [
        { kind: "label", text: "Give each action a name" },
        { kind: "block", type: "act_sound" },
        { kind: "block", type: "act_animation" },
        { kind: "block", type: "act_led" },
      ] },
      { kind: "category", name: "Buttons", colour: colours.trigger, contents: [
        { kind: "block", type: "trigger_button" },
        { kind: "label", text: "Put groups inside a button" },
        { kind: "block", type: "group" },
        { kind: "label", text: "Put actions inside a group" },
        { kind: "block", type: "action_ref" },
      ] },
    ],
  };

  // ---------- Workspace behaviour ----------

  // Make a name unique among `taken`: "song 1" -> "song 2" -> ...
  function uniqueName(name, taken) {
    if (!taken.includes(name)) return name;
    const match = name.match(/^(.*?)\s*(\d+)$/);
    const base = match ? match[1] : name;
    let n = match ? parseInt(match[2], 10) : 1;
    let candidate;
    do { n += 1; candidate = base ? `${base} ${n}` : String(n); } while (taken.includes(candidate));
    return candidate;
  }

  function namesOfOtherBlocks(ws, types, except) {
    const names = [];
    for (const type of types) {
      for (const b of ws.getBlocksByType(type, false)) {
        if (b !== except) names.push(b.getFieldValue("NAME"));
      }
    }
    return names;
  }

  ToyBuilder.usedPins = function (ws, except) {
    const used = [];
    for (const b of ws.getAllBlocks(false)) {
      if (b === except) continue;
      if (b.type === "hw_mp3") used.push(...b.getFieldValue("UART").split(","));
      if (b.type === "hw_strip" || b.type === "trigger_button" || b.type === "act_led") used.push(b.getFieldValue("PIN"));
    }
    return used;
  };

  // A block that was just added (from the toolbox, or pasted): give it a
  // unique name, and a free pin if it's a button or LED.
  function setUpNewBlock(ws, block) {
    if (ACTION_TYPES.includes(block.type)) {
      const taken = namesOfOtherBlocks(ws, ACTION_TYPES, block);
      block.setFieldValue(uniqueName(block.getFieldValue("NAME"), taken), "NAME");
    }
    if (block.type === "trigger_button") {
      const taken = namesOfOtherBlocks(ws, ["trigger_button"], block);
      let name = block.getFieldValue("NAME");
      if (taken.includes(name)) {
        // Buttons are named A, B, C ...
        name = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").find((l) => !taken.includes(l)) || uniqueName(name, taken);
        block.setFieldValue(name, "NAME");
      }
    }
    if (block.type === "trigger_button" || block.type === "act_led") {
      const used = ToyBuilder.usedPins(ws, block);
      const pin = block.getFieldValue("PIN");
      if (pin !== "LED" && used.includes(pin)) {
        const free = catalog.preferredButtonPins.concat(catalog.pins).find((p) => !used.includes(p));
        if (free) block.setFieldValue(free, "PIN");
      }
    }
  }

  // When an action is renamed, update the blocks that refer to it
  function renameReferences(ws, oldName, newName) {
    // If another action still has the old name, the references may mean that one
    if (namesOfOtherBlocks(ws, ACTION_TYPES, null).includes(oldName)) return;
    for (const ref of ws.getBlocksByType("action_ref", false)) {
      if (ref.getFieldValue("ACTION") === oldName) {
        ref.getField("ACTION").getOptions(false);       // refresh the list of names, so it includes the new one
        ref.setFieldValue(newName, "ACTION");
      }
    }
  }

  ToyBuilder.attachWorkspaceBehaviour = function (ws) {
    ws.addChangeListener(Blockly.Events.disableOrphans);    // grey out groups/actions left outside a button
    ws.addChangeListener(function (e) {
      if (e.type === Blockly.Events.BLOCK_CREATE && e.recordUndo) {
        for (const id of e.ids) {
          const block = ws.getBlockById(id);
          if (block) setUpNewBlock(ws, block);
        }
      }
      if (e.type === Blockly.Events.BLOCK_CHANGE && e.element === "field" && e.name === "NAME") {
        const block = ws.getBlockById(e.blockId);
        if (block && ACTION_TYPES.includes(block.type)) renameReferences(ws, e.oldValue, e.newValue);
      }
    });
  };

  // ---------- Saving and loading ----------

  ToyBuilder.saveProject = function (ws) {
    return { format: "toy-builder", version: 1, workspace: Blockly.serialization.workspaces.save(ws) };
  };

  ToyBuilder.loadProject = function (ws, project) {
    if (!project || project.format !== "toy-builder" || !project.workspace) {
      throw new Error("This isn't a Toy Code Builder project.");
    }
    const state = JSON.parse(JSON.stringify(project.workspace));
    // Load actions first, so the blocks that refer to them can find their names
    const blocks = (state.blocks && state.blocks.blocks) || [];
    blocks.sort((a, b) => (ACTION_TYPES.includes(b.type) ? 1 : 0) - (ACTION_TYPES.includes(a.type) ? 1 : 0));
    ws.clear();
    Blockly.serialization.workspaces.load(state, ws);
  };

  // The project is stored on one comment line at the end of the generated code.py
  ToyBuilder.PROJECT_MARKER = "# TOY-BUILDER-PROJECT ";

  ToyBuilder.projectFromFileText = function (text) {
    const trimmed = text.trim();
    if (trimmed.startsWith("{")) return JSON.parse(trimmed);
    const line = text.split(/\r?\n/).find((l) => l.startsWith(ToyBuilder.PROJECT_MARKER));
    if (!line) throw new Error("This file wasn't made by the Toy Code Builder, so it can't be opened here.");
    return JSON.parse(line.slice(ToyBuilder.PROJECT_MARKER.length));
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
