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

The bar above the blocks has the **Add** menus, in the order a toy is
designed. Choosing an item adds its block straight away, in its column, and
selects it.

1. **Add shared device:** the devices the toy's actions use: MP3 players
   (up to two, on different UARTs), LED strips, sections of LED strips
   (`PixelSubset`, so parts of one strip can play different animations),
   servos, and an SPI bus for RFID readers. Name each one and pick its pins.
2. **Add trigger:** buttons, switches, sensors, RFID readers or a joystick.
   Pick their pins. Click **(+)** by a trigger's `action_groups` to add an
   action group to it. Each activation plays the trigger's next group.
3. **Add action:** a block for each sound, sound sequence, animation, servo
   motion or LED, with a name. To use an action, drag the oval handle next to
   its name into an oval slot of an `ActionGroup` block (a click puts a new
   oval next to the action instead). A group always has one empty slot at
   the end, so there's room for another action, and the slots close up when
   an action is taken out. Up to four actions sit side by side; with more,
   there's one per row. **Action group, shared** adds a group on its own, so
   that several triggers can use it: drag its handle into each trigger.
4. **Run mode:** Toy, or Instruction game. There's always one run block,
   and Run mode swaps it. For a game, choose the `instruction_trigger`. Each
   of that trigger's groups then shows a `target` row: choose which trigger
   it asks for. To reward correct answers in a row, click **(+)** by
   **add a reward group**, set the number, and put an action group in its
   slot (it plays instead of the trigger's own group). You can add more than one,
   like 3 and 7 in a row.
5. When **Problems** is empty, click **Save…**. Save the toy as `code.py` on
   the CIRCUITPY drive to run it (or under another name to keep it), along
   with the files listed under **Files for the Pico**. Chrome and Edge let
   you choose the folder; other browsers ask for the name and download it.
   A toy that still has problems can be saved too, to finish later: it asks
   first, and the file starts with a note that it isn't finished.

Parameters that are rarely changed, like `random_actions` and
`allow_restart`, are hidden until you click the block's **(+)**. One that's
been changed from its default stays visible, so a block never hides a
setting that affects the toy. A sound sequence has one row per track: its
**(+)** adds a track and **(−)** removes one.

Hovering over a block shows the code it becomes. Right-click a block and
choose **More info** for an explanation of it and its parameters.

**Tidy up** puts the blocks in columns: shared devices with the triggers
under them, actions, shared groups, then the run block. Actions are sorted
by kind (in the **Add action** menu's order), then by name; other blocks keep
their top-to-bottom order. Undo puts them back where they were.

Selecting a block highlights the lines of code it makes. Selecting a "use"
oval in a group highlights its action's lines.

**Wiring…** opens a separate window with a drawing of the Pico's pins,
showing what each used pin connects to, and a wiring list in pin order. It
also lists the power each part needs (3.3V, 5V or just GND), with notes on
wiring it. The window keeps up with the blocks as they change, and has a
**Print** button. Selecting a block highlights its pins there, and clicking
a part there selects its block. If the browser blocks the window, allow
pop-ups for the page.

To change a toy later, click **Open…** and pick its file. **Save…** then
suggests the same name (a new toy or an example suggests `code.py`). The
builder reads the line at the end of the file to get the blocks back.

**Values changed in the code come back.** Students can change `code.py` on
the Pico to try things out (a pin, a colour, a speed, a track number), then
open the file in the builder: the changed values go into the blocks. These
can come back:

- pins and LED counts in the Hardware settings (a UART's or SPI bus's pins
  change together, as a set the Pico has)
- numbers: brightness, speeds, colours, track numbers and durations, servo
  angles, group durations, cutoff distances, strip section start and end
- a sound sequence's tracks and seconds (with the same number of tracks)
- the settings behind a block's (+), like `random_actions`, `allow_restart`,
  `gain` or an animation's `tail_length` (added, changed or taken out)
- an RFID reader's tag IDs, and which device, trigger or target a block picks
- a custom animation's typed-in settings

Other changes don't come back, and the builder lists them with the reason:
new or deleted lines, renamed things, a different animation pattern or
class, actions added to a group, and values the block can't hold (a pin it
doesn't offer, a number out of range). Comments added to the code aren't
kept. After opening, a window lists what came back and what didn't. Undo
puts the blocks back as they were saved, and **Save…** keeps the changes.

To make sure the blocks and the code never disagree, the builder checks its
work: after putting values into the blocks, it makes the code again and
compares each changed line with the file. A line that doesn't match gets its
old values back, and is listed as not brought back.

The builder remembers the blocks between visits, in the browser on that
computer only.

## What it covers

- **Hardware:** up to two MP3 players, any number of LED strips, strip
  sections and servos, and SPI buses for RFID readers (up to two; several
  readers can share one).
- **Actions:** `ActionSound`, `ActionSoundSequence`, `ActionAnimation`
  (Blink, Chase, ColorCycle, Comet, Pacman, Pulse, Rainbow, RainbowChase,
  RainbowComet, RainbowSparkle, Solid, Sparkle and SparklePulse, with
  (red, green, blue) colours and each pattern's settings behind **(+)**; or a
  custom animation, with any class and its arguments typed in),
  `ActionServo`, `ActionLED`, and `ActionGroup` (inside a trigger, or on its
  own and shared between triggers).
- **Triggers:** `ButtonTrigger`, `IrTrigger`, `ToggleTrigger`,
  `ToggleSwitch`, `PingTrigger`, `RfidTrigger` and `Joystick`.
- **Run mode:** `Toy` or `InstructionGame` (with `wrong_answer_group` and
  `streak_rewards`).
- **Boards:** the Raspberry Pi Pico. Other boards can be added in
  `catalog.js` (see below).

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The page and its buttons |
| `wiring.html`, `wiring.js` | The wiring window: the Pico pin diagram and the wiring list |
| `catalog.js` | Facts the blocks use: pins, colours, animation patterns, files the Pico needs |
| `blocks.js` | The blocks, and the workspace behaviour (unique names, free pins, the next unused track for a new sound, renaming) |
| `generator.js` | Turns the blocks into `code.py`, and checks for problems |
| `code_edits.js` | Reads values changed by hand in an opened `code.py`, and puts them back into the blocks |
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
  pin pairs, which pins to try first for each kind of hardware, and its
  header pins in order (for the wiring diagram). It then
  appears in the page's **Board** list.
- **A new kind of action, device or trigger:** add its entry in
  `catalog.js`, its block in `blocks.js` (and its place in the Add menus there), then teach
  `generator.js` to write its code. Label each parameter with its name in
  the library, and put rarely used ones in the block's (+) row with their
  library defaults. Add it to an example in `samples.js` so
  the tests cover it. To let its values come back from edited code, add
  its parameters to `READERS` in `code_edits.js` (and its pins to
  `SETTING_FIELDS`). Without that, edits to its line are reported as not
  brought back, so nothing goes wrong, but nothing comes back either.
