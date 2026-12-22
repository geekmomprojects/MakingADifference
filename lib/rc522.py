# A small driver for the RC522 RFID reader (MFRC522 chip), enough to tell
# whether a tag is on the reader and read its ID.
#
# Several readers can share one SPI bus (SCK, MOSI, MISO) and one RST pin.
# Each reader has its own CS pin (labelled SDA on the reader board).
#
#     import board, busio
#     from rc522 import RC522
#     spi    = busio.SPI(clock=board.GP18, MOSI=board.GP19, MISO=board.GP16)
#     reader = RC522(spi, rst=board.GP14, cs=board.GP10)
#     print(reader.read_tag_id())      # e.g. "1A2B3C4D", or None if there's no tag
#
# Tag IDs are the first 4 bytes the tag sends, as hex. That's the whole ID of
# a 4-byte (MIFARE Classic) card or key fob. Tags with longer IDs (NTAG
# stickers) also give a 4-byte value, but it can be the same for two tags.

import time
import digitalio
from adafruit_bus_device.spi_device import SPIDevice

# Registers
_COMMAND     = 0x01
_COM_IRQ     = 0x04
_ERROR       = 0x06
_FIFO_DATA   = 0x09
_FIFO_LEVEL  = 0x0A
_BIT_FRAMING = 0x0D
_MODE        = 0x11
_TX_CONTROL  = 0x14
_TX_ASK      = 0x15
_RF_CFG      = 0x26
_T_MODE      = 0x2A
_T_PRESCALER = 0x2B
_T_RELOAD_HI = 0x2C
_T_RELOAD_LO = 0x2D
_VERSION     = 0x37

# Commands
_IDLE       = 0x00
_TRANSCEIVE = 0x0C
_SOFT_RESET = 0x0F

# Tag commands
_WAKE_UP      = 0x52     # WUPA: wakes every tag in the field, even ones that were already read
_ANTICOLL_CL1 = (0x93, 0x20)

# How long to wait for a tag to answer, in ticks of the reader's timer
# (0.5 ms each). A tag answers in well under 1 ms.
_TIMEOUT_TICKS = 10

# The receiver gains the chip can use, in dB, and the value for each one
_GAINS = {18: 0x00, 23: 0x10, 33: 0x40, 38: 0x50, 43: 0x60, 48: 0x70}

# RST pins in use: [pin, its DigitalInOut, the readers that use it]
_rst_pins = []

def _find_rst(pin):
    for entry in _rst_pins:
        if entry[0] == pin:
            return entry
    return None

class RC522:
    # gain: the reader's receiver gain in dB: 18, 23, 33, 38, 43 or 48.
    # Higher gain reads tags further away, but too high and the reader can't
    # read a tag that's very close: with a tag lying right on a reader, 48 dB
    # didn't read it at all, 43 dB missed about one check in three, and 18 to
    # 38 dB read it every time. 33 dB is the chip's own default.
    DEFAULT_GAIN = 33

    # baudrate: the SPI speed. At 1 MHz, readers sharing a bus on jumper wires
    # sent back wrong data; 100 kHz is reliable.
    def __init__(self, spi, rst, cs, gain=DEFAULT_GAIN, baudrate=100000):
        if gain not in _GAINS:
            raise ValueError("RFID reader gain must be one of 18, 23, 33, 38, 43 or 48 (dB), not " + str(gain))
        self._gain = gain
        # CS must be high (not selected) whenever the reader comes out of a
        # hardware reset. If it's floating, the reader can start up in a state
        # where some of its settings don't save, the antenna among them, so it
        # never reads a tag. SPIDevice sets CS high.
        self._cs = digitalio.DigitalInOut(cs)
        self._device = SPIDevice(spi, self._cs, baudrate=baudrate)
        self._out = bytearray(2)
        self._in = bytearray(2)

        # Several readers can share one RST pin, and a hardware reset (RST
        # low, then high) resets them all. Each new reader on the pin resets
        # again, now that its CS is high too, and sets up every reader on it.
        # The readers whose CS pins aren't set up yet are reset again by the
        # next reader, so the last reset is with every CS pin high.
        self._rst_pin = rst
        shared = _find_rst(rst)
        if shared is None:
            shared = [rst, digitalio.DigitalInOut(rst), []]
            shared[1].switch_to_output(value=True)
            _rst_pins.append(shared)
        self._rst = shared[1]
        shared[2].append(self)
        self._rst.value = False
        time.sleep(0.01)
        self._rst.value = True
        time.sleep(0.05)                            # time for the readers' oscillators to start
        for reader in shared[2]:
            reader._setup()

    # Set the reader up after a reset
    def _setup(self):
        self._write(_COMMAND, _SOFT_RESET)
        time.sleep(0.05)
        self._write(_T_MODE, 0x8D)                  # timer starts after each send; 0.5 ms ticks...
        self._write(_T_PRESCALER, 0x3E)             # ...(13.56 MHz / (2 * 0xD3E + 1))
        self._write(_T_RELOAD_HI, 0)
        self._write(_T_RELOAD_LO, _TIMEOUT_TICKS)
        self._write(_TX_ASK, 0x40)                  # 100% ASK modulation
        self._write(_MODE, 0x3D)                    # CRC preset 0x6363
        self.set_gain(self._gain)
        self._write(_TX_CONTROL, self._read(_TX_CONTROL) | 0x03)    # antenna on

    # Change the receiver gain (in dB; see above)
    def set_gain(self, gain):
        if gain not in _GAINS:
            raise ValueError("RFID reader gain must be one of 18, 23, 33, 38, 43 or 48 (dB), not " + str(gain))
        self._gain = gain
        self._write(_RF_CFG, _GAINS[gain])

    # The chip's version number: 0x91 or 0x92 for an MFRC522, other values for
    # compatible chips. 0x00 or 0xFF means the reader isn't answering (check
    # the wiring).
    def version(self):
        return self._read(_VERSION)

    def is_connected(self):
        return self.version() not in (0x00, 0xFF)

    # Release the CS pin, and the RST pin if no other reader shares it, so they
    # can be used for something else
    def deinit(self):
        shared = _find_rst(self._rst_pin)
        if shared is not None and self in shared[2]:
            shared[2].remove(self)
            if not shared[2]:
                _rst_pins.remove(shared)
                self._rst.deinit()
        self._cs.deinit()

    # The ID of the tag on the reader, as hex (e.g. "1A2B3C4D"), or None if
    # there's no tag (or two tags at once).
    def read_tag_id(self):
        # A tag that was read by the last check ignores the first wake-up
        # command after it (it goes back to sleep instead), so try twice.
        if self._transceive((_WAKE_UP,), last_bits=7) is None:
            if self._transceive((_WAKE_UP,), last_bits=7) is None:
                return None
        uid = self._transceive(_ANTICOLL_CL1)
        if uid is None or len(uid) != 5:
            return None
        if uid[0] ^ uid[1] ^ uid[2] ^ uid[3] != uid[4]:     # check byte
            return None
        return "".join("{:02X}".format(b) for b in uid[:4])

    # ---- Talking to the chip ----
    def _write(self, register, value):
        self._out[0] = (register << 1) & 0x7E
        self._out[1] = value & 0xFF
        with self._device as spi:
            spi.write(self._out)

    def _read(self, register):
        self._out[0] = ((register << 1) & 0x7E) | 0x80
        self._out[1] = 0
        with self._device as spi:
            spi.write_readinto(self._out, self._in)
        return self._in[1]

    # Send bytes to a tag and return its answer, or None if no tag answered.
    # last_bits: how many bits of the last byte to send (0 means all 8).
    def _transceive(self, data, last_bits=0):
        self._write(_COMMAND, _IDLE)
        self._write(_COM_IRQ, 0x7F)                 # clear the interrupt flags
        self._write(_FIFO_LEVEL, 0x80)              # empty the FIFO
        for b in data:
            self._write(_FIFO_DATA, b)
        self._write(_BIT_FRAMING, last_bits)
        self._write(_COMMAND, _TRANSCEIVE)
        self._write(_BIT_FRAMING, 0x80 | last_bits)     # start sending

        give_up = time.monotonic() + 0.1            # in case the reader stops answering
        while True:
            irq = self._read(_COM_IRQ)
            if irq & 0x30:                          # received an answer (or finished)
                break
            if irq & 0x01 or time.monotonic() > give_up:    # timer ran out: no tag answered
                self._write(_BIT_FRAMING, 0)
                return None
        self._write(_BIT_FRAMING, 0)
        if self._read(_ERROR) & 0x1B:               # collision, parity, protocol or overflow error
            return None
        count = self._read(_FIFO_LEVEL)
        return bytes([self._read(_FIFO_DATA) for _ in range(count)])
