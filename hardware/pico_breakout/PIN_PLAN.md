# Pin plan for the breakout board (v2)

The board's connectors and the library's default pins should match, so a toy
wired to the board works with the examples (and the Toy Code Builder) without
changing pins. A toy only uses some of the parts, so some connectors share a
pin: a toy uses one or the other.

This plan matches the v2 board in `PicoBreakout.kicad_sch` and
`PicoBreakout.kicad_pcb` (checked 2026-12-18).

## Connectors

All are JST-XH, pin 1 first. "VIN" is the barrel jack's 5 V. "VOUT" is the
pin set by a voltage jumper (see "Voltage jumpers" below).

| Connector | Pins | Default part |
|---|---|---|
| J2_1 | GND, GP2 | Button A |
| J2_2 | GND, GP3 | Button B (red button) |
| J2_3 | GND, GP6 | Button C / toggle switch C (blue button) |
| J2_4 | GND, GP7 | 4th button (green button) |
| J2_5 | GND, GP15 | ToggleSwitch |
| J3_5 | GND, VIN, GP10 | |
| J3_4 | GND, VIN, GP11 | |
| J3_3 | GND, VIN, GP12 | Servo |
| J3_6 | GND, VIN, GP26 | |
| J3_7 | GND, VIN, GP27 | NeoPixel strip |
| J3_2 | GND, VOUT (V_JUMP_3), GP13 | IR sensor (jumper on 3V3) |
| J3_1 | GND, VOUT (V_JUMP_2), GP14 | |
| J4_1 | GND, VIN, GP9, GP8 | MP3 player (GP8 = Pico TX, GP9 = Pico RX) |
| J4_3 | GND, VIN, GP5, GP4 | Ping sensor 1 (GP4 = trig, GP5 = echo) |
| J4_2 | GND, VIN, GP22, GP17 | Ping sensor 2 (GP17 = trig, GP22 = echo) |
| J4_4 | GND, VIN, GP21, GP20 | (shares GP20/GP21 with the joystick) |
| J4_5 | GND, VOUT (V_JUMP_1), GP0 (SDA), GP1 (SCL) | future I2C parts (I2C0) |
| J5_1, 5-pin | GND, GP21 up, GP20 down, GP26 left, GP28 right | Joystick |
| J2 | GND, VIN | power out |
| J5 | GND, 3V3 | 3.3 V power out |
| J10_1, 2x5 box header | see "RFID" below | RFID add-on board, up to 4 readers |

The 4-pin connectors are GND, VIN, echo, trig, in the same order as the ping
breakout board, so a ping sensor needs a straight cable (pin 1 to pin 1).

The Pico plugs into two 1x20 female headers, H1 (Pico pins 1–20) and H2
(pins 21–40), with its USB end at the top of the board. The 1x20 male headers
J3 and J4 beside them bring out every Pico pin again, in the Pico's order, for
jumper wires.

Changes from the first board: the 3V3 sockets J6/J7 (GP26/GP27) became the
VIN connectors J3_6/J3_7; the GP13 and GP14 connectors and the I2C connector
got voltage jumpers; a resettable fuse was added; the Pico plugs into female
headers instead of being soldered on. The SPI connector and the
on-board echo dividers that were planned were dropped: ping sensors use the
ping breakout board instead (see "Ping sensors" below).

## Every GPIO pin

| Pin | Used by | Shared with |
|---|---|---|
| GP0 | I2C SDA (J4_5) | |
| GP1 | I2C SCL (J4_5) | |
| GP2 | Button A | |
| GP3 | Button B | |
| GP4 | Ping 1 trig | |
| GP5 | Ping 1 echo | |
| GP6 | Button C / toggle C | |
| GP7 | 4th button | |
| GP8 | MP3 TX | |
| GP9 | MP3 RX | |
| GP10 | 3-pin VIN (J3_5) | RFID CS 1 |
| GP11 | 3-pin VIN (J3_4) | RFID CS 2 |
| GP12 | Servo (J3_3) | |
| GP13 | IR sensor (J3_2) | |
| GP14 | 3-pin (J3_1) | RFID RST |
| GP15 | ToggleSwitch | |
| GP16 | RFID MISO | |
| GP17 | Ping 2 trig | |
| GP18 | RFID SCK | |
| GP19 | RFID MOSI | |
| GP20 | Joystick down | J4_4, RFID CS 3 |
| GP21 | Joystick up | J4_4, RFID CS 4 |
| GP22 | Ping 2 echo | |
| GP26 | Joystick left | J3_6 |
| GP27 | NeoPixel strip (J3_7) | |
| GP28 | Joystick right | |

## Voltage jumpers

V_JUMP_1 (I2C, J4_5), V_JUMP_2 (GP14, J3_1) and V_JUMP_3 (GP13, J3_2) are
3-pin headers marked VIN, VOUT, 3V3. A jumper shunt sets the connector's
power pin (VOUT):

- Shunt on **VIN and VOUT**: the connector gets 5 V.
- Shunt on **VOUT and 3V3**: the connector gets 3.3 V from the Pico.
- No shunt: the connector's power pin is off.

Use 3V3 unless the part needs 5 V. A part powered from 5 V may send 5 V back
on its signal pin, and the Pico's pins take 3.3 V at most. This matters most
for I2C: many I2C modules pull SDA and SCL up to their own supply, so put the
I2C jumper on 3V3 unless the module is known to be safe at 5 V.

## Ping sensors

A 5 V ping sensor (HC-SR04) sends a 5 V echo, so it plugs into the ping
breakout board (`hardware/hcsr04_breakout`), which has the divider:

```
sensor echo ──[R1 2.2k]──┬── XH pin 3 (echo, to the Pico)
                         │
                      [R2 3.3k]
                         │
                        GND
```

5 V becomes 3.0 V at the Pico. The breakout's XH connector is GND, VCC, echo,
trig, the same order as J4_2 and J4_3, so use a straight cable. The sensor
plugs into the breakout's right-angle 4-pin socket (J1, pin 1 = VCC), facing
the back of the board, as printed on it.

## RFID

The RFID add-on board (`hardware/mfrc522_add_on`) connects with one ribbon
cable to the 2x5 box header J10_1 (keyed, so it can't go in backwards). The
add-on has a 5 V to 3.3 V regulator (ME6211C33, up to 500 mA) and four
8-pin JST-XH connectors, RFID1 to RFID4, one for each reader. All readers
share the SPI bus and one RST line (the library allows this); each has its
own CS line.

Each reader connector's pins are in the same order as the RC522 module's
header: SDA (CS), SCK, MOSI, MISO, IRQ (not connected), GND, RST, 3.3 V. So a
cable from the XH connector to the module's pins in the same order (pin 1 to
SDA) is all that's needed.

| Header pin | Signal | Pico pin |
|---|---|---|
| 1 | 5 V (VIN) | |
| 2 | GND | |
| 3 | SCK | GP18 |
| 4 | MOSI | GP19 |
| 5 | MISO | GP16 |
| 6 | RST (all readers) | GP14 |
| 7 | CS reader 1 | GP10 |
| 8 | CS reader 2 | GP11 |
| 9 | CS reader 3 | GP20 |
| 10 | CS reader 4 | GP21 |

A toy using 4 readers can't also use the J3_5, J3_4 and J3_1 3-pin
connectors, the J4_4 4-pin connector or the joystick.

## Notes

- **3.3 V loads:** J5 and any jumper set to 3V3 are powered by the Pico's
  3.3 V regulator. The datasheet recommends keeping their total load under
  300 mA.
- **IR sensor** on GP13: set V_JUMP_3 to 3V3, so its output is 3.3 V too.
- **NeoPixels** on GP27 get 5 V power. Their 3.3 V data signal works with
  most strips.
