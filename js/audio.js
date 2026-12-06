/* ==========================================================================
   Heartstride - audio.js
   Web Audio API sound system. Every sound is synthesized in code so the
   game works fully with zero external audio files. Swap in real files
   later by editing SFX_BUFFERS / MUSIC_TRACKS to load from assets/sounds
   and assets/music without touching any other system.
   ========================================================================== */

(function (global) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var musicGain = null;
  var sfxGain = null;
  var unlocked = false;
  var currentMusic = null;

  function getSettings() {
    return (global.Storage && global.Storage.state && global.Storage.state.settings) || { music: true, sfx: true, volume: 0.75 };
  }

  function ensureCtx() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    masterGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain.connect(masterGain);
    sfxGain.connect(masterGain);
    masterGain.connect(ctx.destination);
    applyVolumes();
    return ctx;
  }

  function applyVolumes() {
    if (!ctx) return;
    var s = getSettings();
    var vol = typeof s.volume === 'number' ? s.volume : 0.75;
    masterGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.05);
    musicGain.gain.setTargetAtTime(s.music ? 0.55 : 0, ctx.currentTime, 0.2);
    sfxGain.gain.setTargetAtTime(s.sfx ? 1 : 0, ctx.currentTime, 0.05);
  }

  // ------------------------------------------------------------------
  // Tone helpers
  // ------------------------------------------------------------------
  function tone(freq, opts) {
    if (!ctx || !getSettings().sfx) return;
    opts = opts || {};
    var t0 = ctx.currentTime + (opts.delay || 0);
    var dur = opts.dur || 0.2;
    var type = opts.type || 'sine';
    var peak = opts.gain != null ? opts.gain : 0.22;

    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(opts) {
    if (!ctx || !getSettings().sfx) return;
    opts = opts || {};
    var t0 = ctx.currentTime + (opts.delay || 0);
    var dur = opts.dur || 0.25;
    var bufferSize = Math.floor(ctx.sampleRate * dur);
    var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.value = opts.filterFreq || 1200;
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.gain || 0.25, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(sfxGain);
    src.start(t0);
  }

  function chord(freqs, opts) {
    freqs.forEach(function (f, i) {
      tone(f, Object.assign({}, opts, { delay: (opts && opts.delay || 0) + i * (opts && opts.stagger || 0) }));
    });
  }

  // ------------------------------------------------------------------
  // SFX library
  // ------------------------------------------------------------------
  var SFX = {
    click: function () { tone(720, { dur: 0.08, type: 'triangle', gain: 0.15 }); },
    back: function () { tone(360, { dur: 0.09, type: 'triangle', gain: 0.14 }); },
    swap: function () { tone(500, { dur: 0.09, type: 'sine', slideTo: 620, gain: 0.16 }); },
    invalid: function () { tone(180, { dur: 0.16, type: 'sawtooth', gain: 0.12 }); },
    match: function (streak) {
      var base = 523.25 + Math.min(streak || 0, 6) * 40;
      chord([base, base * 1.25, base * 1.5], { dur: 0.28, type: 'sine', stagger: 0.03, gain: 0.16 });
    },
    special: function () {
      chord([392, 523.25, 659.25, 784], { dur: 0.5, type: 'triangle', stagger: 0.05, gain: 0.14 });
    },
    combo: function (level) {
      var notes = [440, 554, 659, 880, 988];
      var n = notes[Math.min(level || 0, notes.length - 1)];
      tone(n, { dur: 0.32, type: 'sine', slideTo: n * 1.4, gain: 0.18 });
    },
    jump: function () { tone(300, { dur: 0.22, type: 'sine', slideTo: 620, gain: 0.18 }); },
    slide: function () { noiseBurst({ dur: 0.22, filterFreq: 900, gain: 0.16 }); },
    collect: function () { tone(880, { dur: 0.18, type: 'sine', slideTo: 1320, gain: 0.14 }); },
    hit: function () { noiseBurst({ dur: 0.3, filterFreq: 300, filterType: 'lowpass', gain: 0.28 }); tone(120, { dur: 0.25, type: 'sawtooth', gain: 0.16 }); },
    reunite: function () { chord([392, 494, 587, 784], { dur: 0.6, type: 'sine', stagger: 0.08, gain: 0.16 }); },
    levelWin: function () { chord([523.25, 659.25, 784, 1046.5], { dur: 0.7, type: 'triangle', stagger: 0.09, gain: 0.16 }); },
    levelLose: function () { chord([392, 349.23, 293.66], { dur: 0.6, type: 'sine', stagger: 0.12, gain: 0.14 }); },
    unlock: function () { chord([659.25, 830.6, 987.77, 1318.5], { dur: 0.55, type: 'triangle', stagger: 0.06, gain: 0.15 }); },
    heart: function () { tone(660, { dur: 0.18, type: 'sine', slideTo: 880, gain: 0.13 }); },
    powerupPickup: function () { chord([523.25, 659.25, 784, 1046.5], { dur: 0.4, type: 'sine', stagger: 0.045, gain: 0.17 }); tone(1567.98, { dur: 0.3, type: 'triangle', delay: 0.1, gain: 0.1 }); },
    powerupExpire: function () { tone(700, { dur: 0.24, type: 'sine', slideTo: 340, gain: 0.12 }); },
    shieldBreak: function () { noiseBurst({ dur: 0.22, filterFreq: 1600, gain: 0.18 }); tone(880, { dur: 0.22, type: 'triangle', slideTo: 440, gain: 0.14 }); }
  };

  // ------------------------------------------------------------------
  // Generative ambient music (no files needed)
  // ------------------------------------------------------------------
  var MUSIC_PRESETS = {
    menu: { base: 220, chordSet: [0, 4, 7, 11], speed: 5.2, wave: 'sine' },
    puzzle: { base: 261.6, chordSet: [0, 3, 7, 10], speed: 4.4, wave: 'triangle' },
    runner: { base: 196, chordSet: [0, 5, 7, 12], speed: 3.1, wave: 'sine' },
    romance: { base: 246.9, chordSet: [0, 4, 7, 12], speed: 6, wave: 'sine' }
  };

  function semitone(base, n) { return base * Math.pow(2, n / 12); }

  function stopMusic() {
    if (currentMusic) {
      try {
        currentMusic.nodes.forEach(function (n) {
          n.osc.stop();
        });
      } catch (e) { /* already stopped */ }
      currentMusic = null;
    }
  }

  function playMusic(name) {
    if (!ensureCtx()) return;
    if (currentMusic && currentMusic.name === name) return;
    stopMusic();
    var preset = MUSIC_PRESETS[name] || MUSIC_PRESETS.menu;
    var nodes = [];
    var t0 = ctx.currentTime;

    preset.chordSet.forEach(function (semi, i) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      osc.type = preset.wave;
      osc.frequency.value = semitone(preset.base, semi) / (i === 0 ? 1 : 2);
      gain.gain.value = 0.0001;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(musicGain);

      // slow breathing LFO per voice for a living, ambient pad
      var lfo = ctx.createOscillator();
      var lfoGain = ctx.createGain();
      lfo.frequency.value = 1 / (preset.speed + i * 0.7);
      lfoGain.gain.value = 0.035;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      gain.gain.value = 0.045;

      osc.start(t0);
      lfo.start(t0);
      nodes.push({ osc: osc, gain: gain, lfo: lfo });
    });

    currentMusic = { name: name, nodes: nodes };
  }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------
  var AudioSys = {
    unlock: function () {
      if (unlocked) return;
      var c = ensureCtx();
      if (c && c.state === 'suspended') c.resume();
      unlocked = true;
    },
    play: function (name) {
      if (!unlocked) return;
      var fn = SFX[name];
      if (fn) fn();
    },
    playCombo: function (level) { if (unlocked) SFX.combo(level); },
    playMatch: function (streak) { if (unlocked) SFX.match(streak); },
    music: function (name) { if (unlocked) playMusic(name); },
    stopMusic: stopMusic,
    refreshSettings: applyVolumes,
    isUnlocked: function () { return unlocked; }
  };

  global.AudioSys = AudioSys;
})(window);
