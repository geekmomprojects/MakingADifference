# MP3 player tracks

A small window for putting sound tracks on a DY MP3 player (DY-SV5W, DY-SV17F, DY-SV8F).

The player plays tracks named `00001.mp3`, `00002.mp3`, ... from the top folder of its card. They must also be copied onto the card **in that order**: the player finds them in the order they were copied, not by their names. This tool takes care of both.

- **DY-SV5W:** put its SD card in the computer.
- **DY-SV17F / DY-SV8F:** plug the player's USB port into the computer. Its flash memory shows up as a drive.

## Running it

You need Python 3 on the computer (the tool uses only what comes with Python).

- **Windows:** double-click `mp3_tracks.py`, or run `python tools\mp3_tracks\mp3_tracks.py`
- **Mac:** run `python3 tools/mp3_tracks/mp3_tracks.py` in Terminal. If the window is blank or doesn't open, install Python from [python.org](https://www.python.org/downloads/): the Python that comes with the Mac sometimes has an old window library.

## Using it

1. Click **Choose...** and choose the card's drive (like `E:` on Windows, or `/Volumes/NO NAME` on a Mac). The list shows the tracks on the card, in the order the player plays them.
2. Change the list:
   - **Add tracks...** adds .mp3 files from the computer, after the selected track (or at the end).
   - **Move up** / **Move down**, or drag a track, to change the order.
   - **Remove** takes a track out of the list.
   The **Track** column shows the number each sound will have. Moving or removing a track changes the numbers of the tracks after it, so check the toy's code still plays the right ones.
3. Click **Write tracks to the card**. It asks first, and lists any tracks that will be taken off the card.

Nothing on the card changes until step 3.

## Safety

- Before changing the card, the tool saves a copy of the card's old tracks on the computer, in **MP3 track backups** in your home folder (one folder each time, named with the date and time). A track removed by mistake can be added back from there.
- **Empty the card first** is off unless you tick it. It also deletes everything else on the card (other files and folders), after saving a copy of them too.
- The tool writes `track_list.txt` on the card. It lists each track's original name, so next time the list shows "bark.mp3" instead of "00003.mp3". If a player ever has trouble with it, delete it: only those names are lost.
- Files a Mac adds to cards (named `._something`) are removed.
