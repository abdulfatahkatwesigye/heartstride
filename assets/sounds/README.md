# Sound Effects

Currently unused. All sound effects are synthesized live with the Web Audio
API in js/audio.js, so the game needs zero audio files to run.

To use real recorded sound effects instead, drop files here and load them
with AudioContext.decodeAudioData inside js/audio.js, then trigger them
from the existing SFX object instead of the oscillator-based functions.
