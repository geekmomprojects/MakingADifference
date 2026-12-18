# Pico breakout board

A carrier board for the Raspberry Pi Pico: female headers the Pico plugs into, JST-XH connectors for the toy's parts, a 4.5–5 V barrel jack, a box header for the RFID add-on board, and headers that bring out every Pico pin. Designed in KiCad 10 (open `PicoBreakout.kicad_pro`). This is version 2; [PIN_PLAN.md](PIN_PLAN.md) explains why each pin is where it is.

![The board, top](PicoBreakoutV2Top.png)

Every JST-XH connector has its pin names printed beside it on both sides of the board.

## Connectors

Pin 1 is the square pad. "VIN" is the barrel jack's supply (4.5–5 V), not 3.3 V. "VOUT" is set by a voltage jumper (see below). Places are as seen from the top, with the barrel jack at the top right.

| Connector | Pins (1, 2, ...) | Default part | Where on the board |
|---|---|---|---|
| J4_5 | GND, VOUT, GP0 (SDA), GP1 (SCL) | I2C parts | top left |
| J2_1 | GND, GP2 | Button A | left |
| J2_2 | GND, GP3 | Button B | left |
| J2_3 | GND, GP6 | Button C | left |
| J2_4 | GND, GP7 | 4th button | left |
| J2_5 | GND, GP15 | ToggleSwitch | left, near the bottom |
| J4_3 | GND, VIN, GP5, GP4 | Ping sensor 1 (echo GP5, trig GP4) | left |
| J4_1 | GND, VIN, GP9, GP8 | MP3 player | left |
| J3_5 | GND, VIN, GP10 | | left |
| J3_4 | GND, VIN, GP11 | | left |
| J3_3 | GND, VIN, GP12 | Servo | bottom left |
| J3_2 | GND, VOUT, GP13 | IR sensor | bottom middle, below V_JUMP_3 |
| J3_1 | GND, VOUT, GP14 | | bottom middle, below V_JUMP_2 |
| J5 | GND, 3V3 | 3.3 V power out | right of the Pico |
| J5_1 | GND, GP21, GP20, GP26, GP28 | Joystick (up, down, left, right) | right of the Pico |
| J3_6 | GND, VIN, GP26 | | right of the Pico |
| J2 | GND, VIN | power out | right |
| J3_7 | GND, VIN, GP27 | NeoPixel strip | right |
| J4_4 | GND, VIN, GP21, GP20 | | right |
| J4_2 | GND, VIN, GP22, GP17 | Ping sensor 2 (echo GP22, trig GP17) | right, near the bottom |
| J10_1 | 2x5 box header | RFID add-on board | bottom, right of middle |
| DC1 | barrel jack, 4.5–5 V in | | top right |
| H1, H2 | 1x20 female headers the Pico plugs into: H1 is Pico pins 1–20, H2 pins 21–40 | Raspberry Pi Pico (with pin headers), USB end at the top | middle |
| J3, J4 | 1x20 male headers: every Pico pin again, in the Pico's order, for jumper wires | | either side of the Pico |

The Pico needs male pin headers soldered on underneath. Plug it in with its USB connector at the top of the board (the end with the "Making A Difference" title); the pin names printed beside H1 and H2 match the Pico's own.

Some pins are on more than one connector (GP20, GP21 and GP26, and the RFID header's GP10, GP11 and GP14). A toy uses one or the other; see PIN_PLAN.md.

## Voltage jumpers

The I2C connector J4_5 and the 3-pin connectors J3_1 and J3_2 have a 3-pin jumper header beside them (V_JUMP_1, V_JUMP_2 and V_JUMP_3), marked VIN, VOUT and 3V3. Put a jumper shunt on two of the pins to choose the connector's power:

- **VIN and VOUT:** 5 V.
- **VOUT and 3V3:** 3.3 V, from the Pico's regulator.

Use 3V3 unless you know the part needs 5 V and is safe with the Pico. A part powered from 5 V can send 5 V back on its signal pins, which can damage the Pico. This is common with I2C modules, so keep the I2C jumper on 3V3. The IR sensor on J3_2 also needs 3V3.

## Ping sensors and RFID readers

- **Ping sensors** plug into the ping breakout board (`hardware/hcsr04_breakout`), which turns the sensor's 5 V echo into 3 V. Connect it to J4_3 or J4_2 with a **straight** 4-pin XH cable (pin 1 to pin 1). Ready-made XH cables come both ways, so check yours with a meter before plugging in a sensor.
- **RFID readers** (up to 4 RC522 modules) connect to the RFID add-on board (`hardware/mfrc522_add_on`), which connects to J10_1 with a 10-wire ribbon cable. Each reader has an 8-pin JST-XH connector (RFID1 to RFID4) whose pins are in the module's order, SDA first, so the cable to the module's pins keeps the same order. The add-on's ME6211 regulator powers the readers with 3.3 V from VIN.

## Power

The barrel jack feeds VIN (every JST connector's power pin) through the resettable fuse U3 (2 A hold; it trips at about 4 A and resets once it cools down). VIN also feeds the Pico's VSYS through the P-MOSFET U2 (DMG2305UX, gate on VBUS). This is the "power ORing using P channel MOSFET" circuit in section 4.5 of the Pico datasheet (Figure 17): drain on VIN, source on VSYS. R1 (100 kΩ) holds U2's gate at GND when no USB cable is plugged in. C1 (10 µF) and C3 (100 µF) smooth VIN.

- **Barrel jack only:** U2 is on, and VIN powers the Pico and everything plugged in.
- **USB only:** the Pico runs, but VIN is off (about 0 V), so parts powered from VIN (MP3 player, servos, NeoPixels, ping sensors, RFID readers) don't run. Parts that only use a pin and GND (buttons, switches) still work, and so do parts on a jumper set to 3V3.
- **Both:** U2 turns off. The Pico runs from USB, and the parts from the barrel jack; neither supply feeds the other.

(The first prototype boards had U2's source and drain the other way round, so USB also powered VIN, at about 4 V, and could push current into batteries on the barrel jack.)

## Ordering

JLCPCB makes and assembles the board from the files in `production/`, made by the Fabrication Toolkit plugin (Fabrication Toolkit button in the PCB editor). Make them again after any change to the board. Parts have LCSC numbers in the schematic, using JLC "basic" parts where possible. The RFID box header J10_1 has no LCSC number: solder it yourself, like the ping breakout and RFID add-on boards.

## Files

- `PicoBreakout.kicad_pro`, `.kicad_sch`, `.kicad_pcb`: the design
- `PIN_PLAN.md`: which pin each connector uses, and why
- `libraries/`: footprints, so the project opens on any computer: the JST-XH connectors, and the Pico footprint from the first boards (no longer on the board), copied from the TPCWare KiCad-RP-Pico library (CC-BY-SA 4.0, see its license file)
- `JLCImport.*`: parts imported from JLCPCB (barrel jack, fuse, resistor, the Pico's female headers, the pin headers and the RFID box header)
- `PicoBreakoutV2Top.png`, `PicoBreakoutV2Bottom.png`: pictures of this board
- `PicoPinouts.xlsx`: pin planning notes from the first board
- `fabrication-toolkit-options.json`: settings for the Fabrication Toolkit plugin (makes the JLCPCB order files in `production/`, which isn't saved in git)
- `../xh_pin_labels.py`: the script that prints pin names beside the JST-XH connectors (run it from KiCad's Scripting Console; instructions are at the top of the file)
