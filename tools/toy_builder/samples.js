// Example projects. The builder opens with the first one, so there's a
// working toy to look at and change. The tests also generate code.py from
// each of these and run it.

(function (root) {
  const ToyBuilder = root.ToyBuilder || (root.ToyBuilder = {});

  // Helpers that build Blockly's saved-project format
  function chainBlocks(list) {
    if (list.length === 0) return undefined;
    const [first, ...rest] = list;
    const block = Object.assign({}, first);
    const next = chainBlocks(rest);
    if (next) block.next = { block: next };
    return block;
  }
  function group(seconds, actionNames) {
    const block = { type: "group", fields: { SECONDS: seconds } };
    const refs = chainBlocks(actionNames.map((n) => ({ type: "action_ref", fields: { ACTION: n } })));
    if (refs) block.inputs = { ACTIONS: { block: refs } };
    return block;
  }
  function button(x, y, name, pin, groups, order = "in_order", restart = "next") {
    const block = { type: "trigger_button", x, y, fields: { NAME: name, PIN: pin, ORDER: order, RESTART: restart } };
    const chained = chainBlocks(groups);
    if (chained) block.inputs = { GROUPS: { block: chained } };
    return block;
  }
  function project(blocks) {
    return { format: "toy-builder", version: 1, workspace: { blocks: { languageVersion: 0, blocks } } };
  }

  ToyBuilder.samples = {
    "Sounds and lights": project([
      { type: "hw_mp3",   x: 20, y: 20,  fields: { UART: "GP8,GP9" } },
      { type: "hw_strip", x: 20, y: 80,  fields: { PIN: "GP27", COUNT: 9, BRIGHTNESS: 0.2 } },
      { type: "act_sound", x: 20, y: 190, fields: { NAME: "song 1", TRACK: 1, STOP: 0 } },
      { type: "act_sound", x: 20, y: 270, fields: { NAME: "song 2", TRACK: 2, STOP: 0 } },
      { type: "act_animation", x: 20, y: 350, fields: { NAME: "blue chase", PATTERN: "Chase", COLOUR: "blue", SPEED: 0.1 } },
      { type: "act_animation", x: 20, y: 430, fields: { NAME: "rainbow", PATTERN: "Rainbow", COLOUR: "red", SPEED: 0.05 } },
      { type: "act_led", x: 20, y: 510, fields: { NAME: "light", PIN: "LED" } },
      button(520, 20, "A", "GP16", [group(5, ["song 1", "blue chase"]), group(8, ["song 2", "rainbow"])]),
      button(520, 330, "B", "GP17", [group(3, ["light", "rainbow"])], "in_order", "stop"),
    ]),

    "Two buttons, LED only": project([
      { type: "act_led", x: 20, y: 20, fields: { NAME: "light", PIN: "LED" } },
      button(20, 100, "A", "GP16", [group(2, ["light"])]),
      button(20, 300, "B", "GP17", [group(5, ["light"])]),
    ]),

    "Every animation": project([
      { type: "hw_strip", x: 20, y: 20, fields: { PIN: "GP27", COUNT: 12, BRIGHTNESS: 0.3 } },
      { type: "hw_mp3",   x: 20, y: 120, fields: { UART: "GP4,GP5" } },
      { type: "act_animation", x: 20, y: 200, fields: { NAME: "solid red",    PATTERN: "Solid",   COLOUR: "red",    SPEED: 0.1 } },
      { type: "act_animation", x: 20, y: 280, fields: { NAME: "green blink",  PATTERN: "Blink",   COLOUR: "green",  SPEED: 0.5 } },
      { type: "act_animation", x: 20, y: 360, fields: { NAME: "purple comet", PATTERN: "Comet",   COLOUR: "purple", SPEED: 0.05 } },
      { type: "act_animation", x: 20, y: 440, fields: { NAME: "pink pulse",   PATTERN: "Pulse",   COLOUR: "pink",   SPEED: 0.1 } },
      { type: "act_sound",     x: 20, y: 520, fields: { NAME: "beep", TRACK: 7, STOP: 1.5 } },
      button(520, 20, "A", "GP16",
        [group(3, ["solid red", "beep"]), group(3, ["green blink"]), group(4.5, ["purple comet"]), group(3, ["pink pulse"])],
        "random", "next"),
    ]),
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
