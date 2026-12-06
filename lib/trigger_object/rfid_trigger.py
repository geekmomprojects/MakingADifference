from trigger_object import TriggerObject

import time
from rc522 import RC522


# Trigger object is an RC522 RFID reader. Triggers when a tag (card, key fob
# or sticker) is put on the reader, or when a different tag replaces it.
# Leaving a tag on the reader doesn't trigger it again.
#
# Several readers can share one SPI bus: make the bus once in code.py and give
# it to each reader. Each reader has its own RST pin and CS pin (the CS pin is
# labelled SDA on the reader board).
#
#     spi    = busio.SPI(clock=board.GP2, MOSI=board.GP3, MISO=board.GP4)
#     reader = RfidTrigger("reader_1", spi=spi, rst_pin=board.GP6, cs_pin=board.GP5, action_groups=[...])
#
# tag_id is the ID of the tag on the reader now (like "1A2B3C4D"), or None.
# The serial monitor shows each tag's ID when it's put on the reader.
class RfidTrigger(TriggerObject):
    CHECK_SECONDS = 0.1     # How often the reader is checked for a tag
    MISSES_TO_REMOVE = 3    # The tag counts as taken off after this many checks in a row without it.
                            # (A tag on the reader sometimes doesn't answer one check.)

    # gain: how sensitive the reader is, in dB: 18, 23, 33, 38, 43 or 48.
    # Raise it if tags aren't read through the toy's case; lower it if a tag
    # very close to the reader is missed. (See lib/rc522.py.)
    def __init__(self, name, spi, rst_pin, cs_pin, action_groups, gain=RC522.DEFAULT_GAIN,
                 random_actions=False, allow_restart=True):
        self.reader         = RC522(spi, rst_pin, cs_pin, gain=gain)
        self.tag_id         = None
        self.misses         = 0
        self.new_tag        = False
        self.last_check     = 0
        if not self.reader.is_connected():
            print(name, "RFID reader isn't answering. Check its wiring: SCK, MOSI, MISO, RST, SDA (CS), 3.3V and GND.")
        super().__init__(name, action_groups, random_actions=random_actions, allow_restart=allow_restart)

    # Check the reader for a tag. Called every time through the main loop.
    def update(self):
        now = time.monotonic()
        if now - self.last_check < RfidTrigger.CHECK_SECONDS:
            return
        self.last_check = now

        tag_id = self.reader.read_tag_id()
        if tag_id is None:
            if self.tag_id is not None:
                self.misses += 1
                if self.misses >= RfidTrigger.MISSES_TO_REMOVE:
                    self.tag_id = None
            return
        self.misses = 0
        if tag_id != self.tag_id:
            self.tag_id = tag_id
            self.new_tag = True
            print(self.name, "read tag", tag_id)

    # True if a tag was just put on the reader
    def is_triggered(self):
        if self.new_tag:
            self.new_tag = False
            return True
        return False
