# Toy Code Builder (first version)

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

1. **Hardware:** add the MP3 player and LED strip, if the toy has them, and
   pick their pins.
2. **Actions:** add a block for each sound, animation or LED, and give it a
   name.
3. **Buttons:** add a button and pick its pin. Put "play together" groups
   inside it, and put actions inside each group. Each press plays the next
   group.
4. When **Problems** is empty, click **Download code.py** and copy it to the
   CIRCUITPY drive, along with the files listed under **Files for the Pico**.

To change a toy later, click **Open code.py…** and pick its `code.py`. The
builder reads the line at the end of the file to get the blocks back.
Changes made to the Python by hand don't come back into the blocks.

The builder remembers the blocks between visits, in the browser on that
computer only.

## What's in this first version

Buttons, sounds (MP3 player), LED-strip animations (Solid, Blink, Chase,
Comet, Pulse, Rainbow), single LEDs, action groups and `Toy`. Not yet:
the instruction game, servos, the ping sensor, the joystick and the toggle
switch.

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The page and its buttons |
| `catalog.js` | Facts the blocks use: pins, colours, animation patterns, files the Pico needs |
| `blocks.js` | The blocks, and the workspace behaviour (unique names, free pins, renaming) |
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
- **A new kind of action or trigger:** add a block in `blocks.js` (and to
  the toolbox there), then teach `generator.js` to write its code and its
  import. Add it to an example in `samples.js` so the tests cover it.
