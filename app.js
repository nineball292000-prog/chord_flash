/*
 * 画面の状態管理・イベント配線を行うメインコントローラー。
 * 1コード=1小節(4拍)として進行し、小節の頭でコードが切り替わる。
 */

(function () {
  const { GENRES } = window.ChordFlash.progressions;
  const { computeVoicing, renderDiagramSVG, chordDisplayName, INSTRUMENTS } = window.ChordFlash.chords;
  const { createScheduler, playChordBacking } = window.ChordFlash.audio;
  const { loadAll: loadFavorites, addFavorite, removeFavorite, exportJSON, importJSON } = window.ChordFlash.favorites;

  const PROGRESSION_LENGTH = 8;
  const BEATS_PER_BAR = 4;

  const state = {
    genreKey: "jazz",
    instrumentKey: "guitar",
    progression: [],
    progressionName: "",
    chordIndex: 0,
    isPlaying: false,
    bpm: 80,
    mood: 0.5, // 0(暗い)〜1(明るい)
  };

  const el = {
    genreTabs: document.getElementById("genre-tabs"),
    instrumentTabs: document.getElementById("instrument-tabs"),
    progressionName: document.getElementById("progression-name"),
    chordName: document.getElementById("chord-name"),
    nextChordName: document.getElementById("next-chord-name"),
    nextChordDiagram: document.getElementById("next-chord-diagram"),
    diagramWrap: document.getElementById("chord-diagram-wrap"),
    beatDots: document.getElementById("beat-dots"),
    loopStrip: document.getElementById("loop-strip"),
    tempoSlider: document.getElementById("tempo-slider"),
    tempoValue: document.getElementById("tempo-value"),
    moodSlider: document.getElementById("mood-slider"),
    shuffleButton: document.getElementById("shuffle-button"),
    playButton: document.getElementById("play-button"),
    saveFavoriteButton: document.getElementById("save-favorite-button"),
    favoritesOpenButton: document.getElementById("favorites-open-button"),
    favoritesCloseButton: document.getElementById("favorites-close-button"),
    favoritesModalOverlay: document.getElementById("favorites-modal-overlay"),
    favoritesList: document.getElementById("favorites-list"),
    favoritesExportButton: document.getElementById("favorites-export-button"),
    favoritesImportInput: document.getElementById("favorites-import-input"),
    favoritesImportStatus: document.getElementById("favorites-import-status"),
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

  function buildInstrumentTabs() {
    el.instrumentTabs.innerHTML = "";
    for (const key of Object.keys(INSTRUMENTS)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "instrument-tab" + (key === state.instrumentKey ? " selected" : "");
      button.textContent = INSTRUMENTS[key].label;
      button.addEventListener("click", () => selectInstrument(key));
      el.instrumentTabs.appendChild(button);
    }
  }

  function selectInstrument(key) {
    state.instrumentKey = key;
    document.querySelectorAll(".instrument-tab").forEach((btn, idx) => {
      btn.classList.toggle("selected", Object.keys(INSTRUMENTS)[idx] === key);
    });
    renderCurrentChord();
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
    const result = GENRES[state.genreKey].generate(PROGRESSION_LENGTH, state.mood);
    state.progression = result.chords;
    state.progressionName = result.name;
    // 表示上は「実際に繰り返している単位」だけを見せる(例: 4コードの
    // ヴァンプを8小節まで2回繰り返した場合、8個ではなく4個だけ表示する)。
    // 未指定(古い形式)の場合は全部表示にフォールバックする。
    state.loopUnitLength = result.loopUnitLength || result.chords.length;
    state.chordIndex = 0;
    el.progressionName.textContent = result.name;
    renderCurrentChord();
    renderLoopStrip();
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
    const nextChord = state.progression[(state.chordIndex + 1) % state.progression.length];

    el.chordName.textContent = chordDisplayName(chord);
    const voicing = computeVoicing(chord.root, chord.quality, state.instrumentKey);
    el.diagramWrap.innerHTML = renderDiagramSVG(voicing);

    el.nextChordName.textContent = chordDisplayName(nextChord);
    const nextVoicing = computeVoicing(nextChord.root, nextChord.quality, state.instrumentKey);
    el.nextChordDiagram.innerHTML = renderDiagramSVG(nextVoicing);

    highlightLoopStrip();
  }

  // ループの繰り返し単位(loopUnitLength)だけを、現在位置がわかる形で表示する
  // (同じ内容の繰り返しを二重に表示しないため)
  function renderLoopStrip() {
    el.loopStrip.innerHTML = "";
    state.progression.slice(0, state.loopUnitLength).forEach((chord, idx) => {
      const item = document.createElement("span");
      item.className = "loop-strip-item";
      item.dataset.index = String(idx);
      item.textContent = chordDisplayName(chord);
      el.loopStrip.appendChild(item);
    });
    highlightLoopStrip();
  }

  function highlightLoopStrip() {
    const currentInUnit = state.chordIndex % state.loopUnitLength;
    el.loopStrip.querySelectorAll(".loop-strip-item").forEach((item) => {
      item.classList.toggle("current", Number(item.dataset.index) === currentInUnit);
    });
  }

  // ビートドットのハイライトのみ担当(setTimeoutで実際の再生時刻に合わせて
  // 遅延実行される、UI用のコールバック)
  function highlightBeat(beatInBar) {
    const dots = el.beatDots.querySelectorAll(".beat-dot");
    dots.forEach((dot, idx) => dot.classList.toggle("active", idx === beatInBar));
  }

  // 小節の頭で、スケジューラの先読みループ内から同期的に呼ばれる
  // (setTimeoutで遅延させない)。ここでコードを進め、そのコードの
  // バッキング音(ベース+パッド)を正確なAudioContext時刻で鳴らす。
  // 画面表示の更新もここで行う(先読み分=最大0.1秒ほど早いだけで、
  // 体感上は問題ない)。
  function onBarStart(exactTime, secondsPerBar) {
    if (state.hasStartedFirstBar) {
      state.chordIndex = (state.chordIndex + 1) % state.progression.length;
      renderCurrentChord();
    }
    state.hasStartedFirstBar = true;
    const chord = state.progression[state.chordIndex];
    playChordBacking(chord, exactTime, secondsPerBar);
  }

  function startPlayback() {
    state.isPlaying = true;
    state.hasStartedFirstBar = false;
    el.playButton.textContent = "⏸";
    el.playButton.setAttribute("aria-label", "停止");
    scheduler.start(state.bpm, BEATS_PER_BAR, highlightBeat, onBarStart);
  }

  function stopPlayback() {
    state.isPlaying = false;
    el.playButton.textContent = "▶";
    el.playButton.setAttribute("aria-label", "再生");
    scheduler.stop();
    el.beatDots.querySelectorAll(".beat-dot").forEach((dot) => dot.classList.remove("active"));
  }

  // ==================== お気に入り ====================

  function saveFavorite() {
    addFavorite({
      name: state.progressionName,
      genreKey: state.genreKey,
      mood: state.mood,
      bpm: state.bpm,
      loopUnitLength: state.loopUnitLength,
      chords: state.progression,
    });
    // 押した瞬間だけ塗りつぶして保存できたことが分かるようにする
    el.saveFavoriteButton.textContent = "★";
    el.saveFavoriteButton.classList.add("saved");
    setTimeout(() => {
      el.saveFavoriteButton.textContent = "☆";
      el.saveFavoriteButton.classList.remove("saved");
    }, 700);
  }

  function loadFavorite(fav) {
    if (state.isPlaying) stopPlayback();
    state.genreKey = fav.genreKey;
    state.progression = fav.chords;
    state.progressionName = fav.name;
    state.loopUnitLength = fav.loopUnitLength || fav.chords.length;
    state.chordIndex = 0;
    state.bpm = fav.bpm || state.bpm;
    state.mood = typeof fav.mood === "number" ? fav.mood : state.mood;

    document.querySelectorAll(".genre-tab").forEach((btn, idx) => {
      btn.classList.toggle("selected", Object.keys(GENRES)[idx] === fav.genreKey);
    });
    el.tempoSlider.value = String(state.bpm);
    el.tempoValue.textContent = state.bpm;
    el.moodSlider.value = String(Math.round(state.mood * 100));
    el.progressionName.textContent = state.progressionName;

    renderCurrentChord();
    renderLoopStrip();
    closeFavoritesModal();
  }

  function renderFavoritesList() {
    const favorites = loadFavorites();
    el.favoritesList.innerHTML = "";
    if (favorites.length === 0) {
      const empty = document.createElement("p");
      empty.className = "favorite-item-meta";
      empty.textContent = "まだ保存されたループがありません。☆ボタンで保存できます。";
      el.favoritesList.appendChild(empty);
      return;
    }
    for (const fav of favorites) {
      const item = document.createElement("div");
      item.className = "favorite-item";

      const top = document.createElement("div");
      top.className = "favorite-item-top";
      const name = document.createElement("span");
      name.className = "favorite-item-name";
      name.textContent = fav.name || "(無題)";
      const meta = document.createElement("span");
      meta.className = "favorite-item-meta";
      const genreLabel = GENRES[fav.genreKey] ? GENRES[fav.genreKey].label : fav.genreKey;
      meta.textContent = genreLabel + " / ♩=" + fav.bpm;
      top.appendChild(name);
      top.appendChild(meta);

      const chordsLine = document.createElement("div");
      chordsLine.className = "favorite-item-chords";
      chordsLine.textContent = fav.chords.slice(0, fav.loopUnitLength || fav.chords.length).map(chordDisplayName).join(" - ");

      const buttons = document.createElement("div");
      buttons.className = "favorite-item-buttons";
      const loadButton = document.createElement("button");
      loadButton.className = "text-button";
      loadButton.textContent = "呼び出す";
      loadButton.addEventListener("click", () => loadFavorite(fav));
      const deleteButton = document.createElement("button");
      deleteButton.className = "text-button";
      deleteButton.textContent = "削除";
      deleteButton.addEventListener("click", () => {
        if (confirm("このお気に入りを削除しますか?")) {
          removeFavorite(fav.id);
          renderFavoritesList();
        }
      });
      buttons.appendChild(loadButton);
      buttons.appendChild(deleteButton);

      item.appendChild(top);
      item.appendChild(chordsLine);
      item.appendChild(buttons);
      el.favoritesList.appendChild(item);
    }
  }

  function openFavoritesModal() {
    el.favoritesImportStatus.classList.add("hidden");
    renderFavoritesList();
    el.favoritesModalOverlay.classList.remove("hidden");
  }

  function closeFavoritesModal() {
    el.favoritesModalOverlay.classList.add("hidden");
  }

  function showImportStatus(message) {
    el.favoritesImportStatus.textContent = message;
    el.favoritesImportStatus.classList.remove("hidden");
  }

  el.saveFavoriteButton.addEventListener("click", saveFavorite);
  el.favoritesOpenButton.addEventListener("click", openFavoritesModal);
  el.favoritesCloseButton.addEventListener("click", closeFavoritesModal);
  el.favoritesModalOverlay.addEventListener("click", (event) => {
    if (event.target === el.favoritesModalOverlay) closeFavoritesModal();
  });

  el.favoritesExportButton.addEventListener("click", () => {
    const blob = new Blob([exportJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chord_flash_favorites.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  el.favoritesImportInput.addEventListener("change", async () => {
    const file = el.favoritesImportInput.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = importJSON(text);
      showImportStatus(count + "件のお気に入りを読み込みました。");
      renderFavoritesList();
    } catch (e) {
      showImportStatus("読み込みに失敗しました: " + e.message);
    }
    el.favoritesImportInput.value = "";
  });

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

  // moodはドラッグ中に何度も進行を作り直すと忙しないので、
  // つまみを離した(change)タイミングで反映する
  el.moodSlider.addEventListener("change", () => {
    state.mood = Number(el.moodSlider.value) / 100;
    regenerateProgression();
  });

  // 初期化
  buildGenreTabs();
  buildInstrumentTabs();
  buildBeatDots();
  regenerateProgression();
})();
