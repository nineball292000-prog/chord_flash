/*
 * Web Audio APIによる音再生。2つの役割がある:
 *
 * 1. 「ブラシドラム風」のリズム音: ホワイトノイズをバンドパスフィルターと
 *    短いエンベロープ(立ち上がり早め・すぐ減衰)で加工し、ブラシで叩いた
 *    時の"シャッ"という質感に近づけている(単音のビープではなく)。
 * 2. コード音のバッキング: 小節の頭で、ベース音(ルート、低音域)と
 *    コードトーン全体を柔らかいパッド音(オシレーター+ローパスフィルター、
 *    ソフトなアタック・小節末でフェードアウト)で鳴らす。ギター/ウクレレの
 *    ダイアグラムのボイシングとは独立に、CHORD_QUALITIESの構成音を
 *    そのまま使う(どちらの楽器タブを選んでいても同じ伴奏が鳴る)。
 *
 * どちらも外部音源ファイル・ライブラリを使わず、オシレーター/ノイズ生成
 * だけで自己完結させている。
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

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /** ベース音: 低音域のトライアングル波、短めのプラック的エンベロープ */
  function playBassNote(time, midiNote, durationSec) {
    const ctx = ensureContext();
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(midiToFreq(midiNote), time);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 500;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.26, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + durationSec + 0.05);
  }

  /** パッド音1音分: ソフトなアタック、小節の終わりに向けてフェードアウト */
  function playPadNote(time, midiNote, durationSec) {
    const ctx = ensureContext();
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(midiToFreq(midiNote), time);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1800;

    const attackEnd = time + 0.09;
    const releaseStart = time + Math.max(0.1, durationSec - 0.18);
    const end = time + durationSec;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.075, attackEnd);
    gain.gain.setValueAtTime(0.075, releaseStart);
    gain.gain.linearRampToValueAtTime(0.0001, end);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(end + 0.05);
  }

  /**
   * ルートを起点に、intervals(半音数の配列、必ずしも昇順ではない)を
   * 「前の音より上」になるようオクターブ調整しながら積み上げたMIDIノート列を作る。
   * (例: "9"コードの構成音[0,4,10,2]は、9度=2半音が数値上はb7=10より小さいが、
   * 実際は1オクターブ上の音なので、単純にbaseMidi+intervalすると音が下向きに
   * 潰れてしまう。積み上げ式にすることで自然に広がったボイシングになる。)
   */
  function buildStackedMidiNotes(rootPc, intervals, baseMidi) {
    let prev = baseMidi + rootPc;
    const notes = [prev];
    for (let i = 1; i < intervals.length; i++) {
      const targetPc = (rootPc + intervals[i]) % 12;
      let midi = baseMidi + targetPc;
      while (midi <= prev) midi += 12;
      notes.push(midi);
      prev = midi;
    }
    return notes;
  }

  /** コード1つ分のバッキング(ベース+パッド)をtimeから鳴らす */
  function playChordBacking(chord, time, secondsPerBar) {
    const CHORD_QUALITIES = window.ChordFlash.chords.CHORD_QUALITIES;
    const quality = CHORD_QUALITIES[chord.quality];
    if (!quality) return;

    const bassMidi = 36 + chord.root; // だいたいC2付近
    playBassNote(time, bassMidi, secondsPerBar * 0.92);

    const padNotes = buildStackedMidiNotes(chord.root, quality.intervals, 60); // C4付近から積む
    const padDuration = secondsPerBar * 0.95;
    padNotes.forEach((midi) => playPadNote(time, midi, padDuration));
  }

  const SCHEDULE_AHEAD_SEC = 0.1; // この先何秒分を先読みしてスケジュールするか
  const LOOKAHEAD_MS = 25; // スケジューラのポーリング間隔

  function createScheduler() {
    let timerId = null;
    let nextBeatTime = 0;
    let beatIndex = 0;
    let beatsPerBar = 4;
    let onBeat = null; // (beatIndexInBar) => void  ビートドット等のUI更新用
    let onBar = null; // (exactAudioTime, secondsPerBar) => void  小節頭で同期して呼ぶ
    let secondsPerBeat = 0.5;

    function scheduler() {
      const ctx = ensureContext();
      while (nextBeatTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
        const beatInBar = beatIndex % beatsPerBar;
        const accent = beatInBar === 0;
        playBrushHit(nextBeatTime, accent);
        if (beatInBar === 0 && onBar) {
          onBar(nextBeatTime, beatsPerBar * secondsPerBeat);
        }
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
      start(bpm, beatsPerBarArg, onBeatCallback, onBarCallback) {
        this.stop();
        const ctx = ensureContext();
        beatsPerBar = beatsPerBarArg;
        onBeat = onBeatCallback;
        onBar = onBarCallback;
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
  window.ChordFlash.audio = { createScheduler, ensureContext, playChordBacking };
})();
