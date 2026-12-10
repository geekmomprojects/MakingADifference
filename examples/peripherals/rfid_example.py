# RFID example: two RC522 RFID readers sharing one SPI bus.
#
# Reader 1 knows two tags by name, tag_a and tag_b: putting tag_a on it
# lights the Pico's built-in LED for 1 second, and tag_b for 3 seconds. Any
# other tag lights it for 6 seconds. Reader 2 treats every tag the same: any
# tag lights the LED for 1 second.
#
# Leaving a tag on a reader doesn't trigger it again: take it off and put it
# back. The serial monitor shows each tag's ID, e.g. "reader_1 read tag
# 92F88AEE (tag_a)". Put your own tags' IDs in the Tag IDs settings below.
#
# Wiring: both readers share SCK, MOSI, MISO and RST. Each has its own SDA
# (CS) pin. Power the readers from 3.3V (not 5V).
#   Reader pin   Pico pin
#   SCK          GP18  (both readers)
#   MOSI         GP19  (both readers)
#   MISO         GP16  (both readers)
#   SDA (CS)     GP10 for reader 1, GP11 for reader 2
#   RST          GP14  (both readers)
#   3.3V, GND    3V3(OUT), GND
#   IRQ          not connected

import board
import busio

from action_object.action_led import ActionLED
from action_object.action_group import ActionGroup
from trigger_object.rfid_trigger import RfidTrigger
from toy import Toy

### --- Hardware settings. Change these to match how your toy is wired.
# board.GP18 means the pin labelled GP18 on the Pico (not the 18th physical pin)
SPI_SCK_PIN  = board.GP18   # Shared by both readers
SPI_MOSI_PIN = board.GP19
SPI_MISO_PIN = board.GP16
READER_RST_PIN   = board.GP14   # Shared by both readers
READER_1_CS_PIN  = board.GP10
READER_2_CS_PIN  = board.GP11
LED_PIN      = board.LED    # The Pico's built-in LED
# Tag IDs: put a tag on a reader to see its ID in the serial monitor.
# A name can have several tags: ["92F88AEE", "1A2B3C4D"]
TAG_A_IDS    = ["92F88AEE"]
TAG_B_IDS    = ["81DFA7A4"]
# How sensitive the readers are, in dB: 18, 23, 33, 38, 43 or 48. Raise it if
# tags aren't read through the toy's case; lower it if a tag very close to a
# reader is missed.
READER_GAIN  = 33

### --- Shared hardware: the SPI bus the readers share
spi = busio.SPI(clock=SPI_SCK_PIN, MOSI=SPI_MOSI_PIN, MISO=SPI_MISO_PIN)

### --- Create the action (both readers share the same LED)
led_action = ActionLED(pin=LED_PIN)

### --- Create the readers
# Reader 1: different groups for tag_a, tag_b and any other tag
reader_1 = RfidTrigger("reader_1", spi=spi, rst_pin=READER_RST_PIN, cs_pin=READER_1_CS_PIN,
                       tags={"tag_a": TAG_A_IDS, "tag_b": TAG_B_IDS},
                       tag_action_groups={"tag_a": [ActionGroup(1, led_action)],
                                          "tag_b": [ActionGroup(3, led_action)]},
                       action_groups=[ActionGroup(6, led_action)],      # any other tag
                       gain=READER_GAIN)
# Reader 2: the same group for any tag
reader_2 = RfidTrigger("reader_2", spi=spi, rst_pin=READER_RST_PIN, cs_pin=READER_2_CS_PIN,
                       action_groups=[ActionGroup(1, led_action)], gain=READER_GAIN)

# The toy watches reader 1's tag_a, tag_b and other tags, and reader 2
toy = Toy([reader_1, reader_2])
toy.run()
