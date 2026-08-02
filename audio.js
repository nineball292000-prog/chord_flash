/*
 * Web Audio APIによる「ブラシドラム風」のリズム音再生。
 *
 * 単音のビープではなく、ホワイトノイズをバンドパスフィルターと短い
 * エンベロープ(立ち上がり早め・すぐ減衰)で加工し、ブラシで叩いた時の
 * "シャッ"という質感に近づけている。
 *
 * タイミングはsetInterval任せにせず、Web Audioの標準的な
 * 「先読みスケジューラ」パターン(Chris Wilsonのブログで知られる手法)を
 * 使う。setIntervalだけに頼るとブラウザのタブが裏に回った時などにタイミングが
 * 大きくズレることがあるため。
 */

(function () {
  let audioCtx = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer) return noiseBuffer;
    const durationSec = 0.3;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return noiseBuffer;
  }

  /** 1回分のブラシ音を time(AudioContext時刻) に鳴らす */
  function playBrushHit(time, accent) {
    const ctx = ensureContext();
    const source = ctx.createBufferSource();
    source.buffer = getNoiseBuffer(ctx);

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.value = accent ? 4500 : 3200;
    bandpass.Q.value = 0.7;

    const gain = ctx.createGain();
    const peak = accent ? 0.35 : 0.2;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    source.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(ctx.destination);

    source.start(time);
    source.stop(time + 0.15);
  }

  const SCHEDULE_AHEAD_SEC = 0.1; // この先何秒分を先読みしてスケジュールするか
  const LOOKAHEAD_MS = 25; // スケジューラのポーリング間隔

  function createScheduler() {
    let timerId = null;
    let nextBeatTime = 0;
    let beatIndex = 0;
    let beatsPerBar = 4;
    let onBeat = null; // (beatIndexInBar) => void  UI更新用コールバック
    let secondsPerBeat = 0.5;

    function scheduler() {
      const ctx = ensureContext();
      while (nextBeatTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
        const beatInBar = beatIndex % beatsPerBar;
        const accent = beatInBar === 0;
        playBrushHit(nextBeatTime, accent);
        if (onBeat) {
          const delayMs = Math.max(0, (nextBeatTime - ctx.currentTime) * 1000);
          setTimeout(() => onBeat(beatInBar), delayMs);
        }
        nextBeatTime += secondsPerBeat;
        beatIndex += 1;
      }
      timerId = setTimeout(scheduler, LOOKAHEAD_MS);
    }

    return {
      start(bpm, beatsPerBarArg, onBeatCallback) {
        this.stop();
        const ctx = ensureContext();
        beatsPerBar = beatsPerBarArg;
        onBeat = onBeatCallback;
        secondsPerBeat = 60 / bpm;
        beatIndex = 0;
        nextBeatTime = ctx.currentTime + 0.05;
        scheduler();
      },
      stop() {
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
      },
      setTempo(bpm) {
        secondsPerBeat = 60 / bpm;
      },
    };
  }

  window.ChordFlash = window.ChordFlash || {};
  window.ChordFlash.audio = { createScheduler, ensureContext };
})();
