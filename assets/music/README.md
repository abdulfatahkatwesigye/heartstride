# Music

Currently unused. Background music is generated live (ambient synth pads)
in js/audio.js, so the game needs zero music files to run.

To use real recorded music instead, drop tracks here and swap the
playMusic() function in js/audio.js to play an <audio> element or a
decoded buffer for each mood ('menu', 'puzzle', 'runner', 'romance').
