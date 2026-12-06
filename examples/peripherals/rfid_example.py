# RFID example: two RC522 RFID readers sharing one SPI bus.
#
# Putting a tag (card, key fob or sticker) on reader 1 lights the Pico's
# built-in LED for 3 seconds; on reader 2, for 1 second. Leaving the tag on
# the reader doesn't trigger it again: take it off and put it back.
# The serial monitor shows each tag's ID, e.g. "reader_1 read tag 1A2B3C4D".
#
# Wiring: both readers share SCK, MOSI and MISO. Each has its own RST and
# SDA (CS) pin. Power the readers from 3.3V (not 5V).
#   Reader pin   Pico pin
#   SCK          GP2   (both readers)
#   MOSI         GP3   (both readers)
#   MISO         GP4   (both readers)
#   SDA (CS)     GP5 for reader 1, GP7 for reader 2
#   RST          GP6 for reader 1, GP8 for reader 2
#   3.3V, GND    3V3(OUT), GND
#   IRQ          not connected

import board
import busio

from action_object.action_led import ActionLED
from action_object.action_group import ActionGroup
from trigger_object.rfid_trigger import RfidTrigger
from toy import Toy

### --- Hardware settings. Change these to match how your toy is wired.
# board.GP2 means the pin labelled GP2 on the Pico (not the 2nd physical pin)
SPI_SCK_PIN  = board.GP2    # Shared by both readers
SPI_MOSI_PIN = board.GP3
SPI_MISO_PIN = board.GP4
READER_1_CS_PIN  = board.GP5
READER_1_RST_PIN = board.GP6
READER_2_CS_PIN  = board.GP7
READER_2_RST_PIN = board.GP8
LED_PIN      = board.LED    # The Pico's built-in LED
# How sensitive the readers are, in dB: 18, 23, 33, 38, 43 or 48. Raise it if
# tags aren't read through the toy's case; lower it if a tag very close to a
# reader is missed.
READER_GAIN  = 33

### --- Shared hardware: the SPI bus the readers share
spi = busio.SPI(clock=SPI_SCK_PIN, MOSI=SPI_MOSI_PIN, MISO=SPI_MISO_PIN)

### --- Create the action (both readers share the same LED)
led_action = ActionLED(pin=LED_PIN)

### --- Create the readers
reader_1 = RfidTrigger("reader_1", spi=spi, rst_pin=READER_1_RST_PIN, cs_pin=READER_1_CS_PIN,
                       action_groups=[ActionGroup(3, led_action)], gain=READER_GAIN)
reader_2 = RfidTrigger("reader_2", spi=spi, rst_pin=READER_2_RST_PIN, cs_pin=READER_2_CS_PIN,
                       action_groups=[ActionGroup(1, led_action)], gain=READER_GAIN)

toy = Toy([reader_1, reader_2])
toy.run()
