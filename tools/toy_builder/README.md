# Toy Code Builder

A web page where you snap blocks together to make the `code.py` for a toy,
instead of writing the Python by hand. The page shows the Python as you
build, lists any problems in plain language, and tells you which files the
Pico needs.

## Opening it

Open `index.html` in a web browser (double-click it). It needs an internet
connection, because it downloads the Blockly library when it starts.

The page can also be put on the web for free with GitHub Pages: in the
repository's settings on GitHub, turn on **Pages** for the `main` branch.
The builder is then at
`https://<your GitHub name>.github.io/MakingADifference/tools/toy_builder/`.

## Using it

Each block is one line of `code.py`, and reads like it. The first row is the
Python class and the variable it's stored in (`ActionSound  song_1`). The other
rows are the class's parameters, using the library's parameter names
(`track_num: 1`). Names must work as Python variable names: as you type,
letters become lower case and spaces become `_`.

1. **Hardware:** add the shared devices the toy has: MP3 players (up to two,
   on different UARTs), LED strips and servos. Name each one and pick its pins.
2. **Actions:** make a block for each sound, sound sequence, animation,
   servo motion or LED, and give it a name. Then drop oval "use" blocks for
   those actions into the oval slots of `ActionGroup` blocks. A group always
   has one empty slot at the end, so there's room for another action, and
   the slots close up when an action is taken out. A group can go straight inside a
   trigger, or sit on its own so that several triggers can use it with "use
   group" blocks.
3. **Triggers:** add buttons, switches, sensors or a joystick, pick their
   pins, and put action groups inside them. Each activation plays the next
   group.
4. **How it runs:** add the `Toy` block. For an instruction game, add the
   `InstructionGame` block instead, and choose its `instruction_trigger`. Each of that
   trigger's groups then shows a `target` row: choose which trigger it asks for.
5. When **Problems** is empty, click **Download code.py** and copy it to the
   CIRCUITPY drive, along with the files listed under **Files for the Pico**.

Parameters that are rarely changed, like `random_actions` and
`allow_restart`, are hidden until you click the block's **(+)**. One that's
been changed from its default stays visible, so a block never hides a
setting that affects the toy. A sound sequence has one row per track: its
**(+)** adds a track and **(−)** removes one.

Hovering over a block shows the code it becomes. Right-click a block and
choose **More info** for an explanation of it and its parameters.

**Tidy up** puts the blocks in columns, one for each step: hardware,
actions, groups and triggers, then how the toy runs. Blocks keep their
top-to-bottom order within a column. Undo puts them back where they were.

To change a toy later, click **Open code.py…** and pick its `code.py`. The
builder reads the line at the end of the file to get the blocks back.
Changes made to the Python by hand don't come back into the blocks.

The builder remembers the blocks between visits, in the browser on that
computer only.

## What it covers

- **Hardware:** up to two MP3 players, and any number of LED strips and servos.
- **Actions:** `ActionSound`, `ActionSoundSequence`, `ActionAnimation`
  (Solid, Blink, Chase, Comet, Pulse, Rainbow, with the Adafruit library's
  named colours), `ActionServo`, `ActionLED`, and `ActionGroup` (inside a
  trigger, or on its own and shared between triggers).
- **Triggers:** `ButtonTrigger`, `IrTrigger`, `ToggleTrigger`,
  `ToggleSwitch`, `PingTrigger` and `Joystick`.
- **How it runs:** `Toy` or `InstructionGame`.
- **Boards:** the Raspberry Pi Pico. Other boards can be added in
  `catalog.js` (see below).

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The page and its buttons |
| `catalog.js` | Facts the blocks use: pins, colours, animation patterns, files the Pico needs |
| `blocks.js` | The blocks, and the workspace behaviour (unique names, free pins, the next unused track for a new sound, renaming) |
| `generator.js` | Turns the blocks into `code.py`, and checks for problems |
| `samples.js` | The example toys |
| `test/` | Tests (see below) |

## Testing

The tests generate `code.py` from each example, run it on fake hardware
(using `tests/desktop/run_with_fake_hardware.py`), and check how mistakes are
reported. They need [Node.js](https://nodejs.org) and Python.

```
cd tools/toy_builder/test
npm install       # once: downloads Blockly for the tests
npm test
```

`npm install` creates a `node_modules` folder with a few thousand small files.
Git ignores it, but if the repository is in a Dropbox folder, Dropbox will
sync it. Delete `node_modules` after testing if that's a problem.

Run the tests after changing the library, too: if a change breaks the code
the builder writes, the tests fail.

## Adding to the builder

- **A new animation pattern:** add it to `animations` in `catalog.js`. The
  pattern list, the import and the code all come from there. Then add a
  fake version of the class, with the same arguments, to
  `tests/desktop/run_with_fake_hardware.py`.
- **A new board:** add it to `boards` in `catalog.js`: its pins, its UART
  pin pairs, and which pins to try first for each kind of hardware. It then
  appears in the page's **Board** list.
- **A new kind of action, device or trigger:** add its entry in
  `catalog.js`, its block in `blocks.js` (and the toolbox there), then teach
  `generator.js` to write its code. Label each parameter with its name in
  the library, and put rarely used ones in the block's (+) row with their
  library defaults. Add it to an example in `samples.js` so
  the tests cover it.
