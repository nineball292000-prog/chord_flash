/*
 * 画面の状態管理・イベント配線を行うメインコントローラー。
 * 1コード=1小節(4拍)として進行し、小節の頭でコードが切り替わる。
 */

(function () {
  const { GENRES } = window.ChordFlash.progressions;
  const { computeVoicing, renderDiagramSVG, chordDisplayName } = window.ChordFlash.chords;
  const { createScheduler } = window.ChordFlash.audio;

  const PROGRESSION_LENGTH = 8;
  const BEATS_PER_BAR = 4;

  const state = {
    genreKey: "jazz",
    progression: [],
    chordIndex: 0,
    isPlaying: false,
    bpm: 80,
  };

  const el = {
    genreTabs: document.getElementById("genre-tabs"),
    chordName: document.getElementById("chord-name"),
    diagramWrap: document.getElementById("chord-diagram-wrap"),
    beatDots: document.getElementById("beat-dots"),
    tempoSlider: document.getElementById("tempo-slider"),
    tempoValue: document.getElementById("tempo-value"),
    shuffleButton: document.getElementById("shuffle-button"),
    playButton: document.getElementById("play-button"),
  };

  const scheduler = createScheduler();

  function buildGenreTabs() {
    el.genreTabs.innerHTML = "";
    for (const key of Object.keys(GENRES)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "genre-tab" + (key === state.genreKey ? " selected" : "");
      button.textContent = GENRES[key].label;
      button.addEventListener("click", () => selectGenre(key));
      el.genreTabs.appendChild(button);
    }
  }

  function buildBeatDots() {
    el.beatDots.innerHTML = "";
    for (let i = 0; i < BEATS_PER_BAR; i++) {
      const dot = document.createElement("div");
      dot.className = "beat-dot";
      el.beatDots.appendChild(dot);
    }
  }

  function regenerateProgression() {
    state.progression = GENRES[state.genreKey].generate(PROGRESSION_LENGTH);
    state.chordIndex = 0;
    renderCurrentChord();
  }

  function selectGenre(key) {
    state.genreKey = key;
    document.querySelectorAll(".genre-tab").forEach((btn, idx) => {
      btn.classList.toggle("selected", Object.keys(GENRES)[idx] === key);
    });
    regenerateProgression();
  }

  function renderCurrentChord() {
    const chord = state.progression[state.chordIndex];
    el.chordName.textContent = chordDisplayName(chord);
    const voicing = computeVoicing(chord.root, chord.quality);
    el.diagramWrap.innerHTML = renderDiagramSVG(voicing);
  }

  function highlightBeat(beatInBar) {
    const dots = el.beatDots.querySelectorAll(".beat-dot");
    dots.forEach((dot, idx) => dot.classList.toggle("active", idx === beatInBar));
    if (beatInBar === 0) {
      // 小節の頭でコードを進める(初回の頭出しビートではまだ進めない)
      if (state.hasStartedFirstBar) {
        state.chordIndex = (state.chordIndex + 1) % state.progression.length;
        renderCurrentChord();
      }
      state.hasStartedFirstBar = true;
    }
  }

  function startPlayback() {
    state.isPlaying = true;
    state.hasStartedFirstBar = false;
    el.playButton.textContent = "⏸";
    el.playButton.setAttribute("aria-label", "停止");
    scheduler.start(state.bpm, BEATS_PER_BAR, highlightBeat);
  }

  function stopPlayback() {
    state.isPlaying = false;
    el.playButton.textContent = "▶";
    el.playButton.setAttribute("aria-label", "再生");
    scheduler.stop();
    el.beatDots.querySelectorAll(".beat-dot").forEach((dot) => dot.classList.remove("active"));
  }

  el.shuffleButton.addEventListener("click", regenerateProgression);

  el.playButton.addEventListener("click", () => {
    if (state.isPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  });

  el.tempoSlider.addEventListener("input", () => {
    state.bpm = Number(el.tempoSlider.value);
    el.tempoValue.textContent = state.bpm;
    scheduler.setTempo(state.bpm);
  });

  // 初期化
  buildGenreTabs();
  buildBeatDots();
  regenerateProgression();
})();
