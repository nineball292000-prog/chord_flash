/*
 * 「お気に入り」ループのlocalStorage永続化。
 *
 * バックエンドが無い静的サイトのため、良いループができたらブラウザの
 * localStorageに保存し、いつでも一覧から呼び出せるようにする。機種変更や
 * バックアップ用に、保存済み全件のJSONエクスポート/インポートも用意する
 * (他ブラウザ・他デバイスへの持ち運び用)。
 */

(function () {
  const STORAGE_KEY = "chordFlashFavorites";

  function loadAll() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveAll(favorites) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
  }

  /** favoriteは {name, genreKey, mood, bpm, loopUnitLength, chords} を想定 */
  function addFavorite(favorite) {
    const favorites = loadAll();
    const entry = {
      id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
      savedAt: new Date().toISOString(),
      ...favorite,
    };
    favorites.unshift(entry);
    saveAll(favorites);
    return entry;
  }

  function removeFavorite(id) {
    saveAll(loadAll().filter((f) => f.id !== id));
  }

  function exportJSON() {
    return JSON.stringify(loadAll(), null, 2);
  }

  /** 既存分とID重複しないものだけを追加マージする */
  function importJSON(jsonText) {
    const imported = JSON.parse(jsonText);
    if (!Array.isArray(imported)) {
      throw new Error("JSONの形式が不正です(配列である必要があります)");
    }
    const existing = loadAll();
    const existingIds = new Set(existing.map((f) => f.id));
    const newOnes = imported.filter((f) => f && f.id && !existingIds.has(f.id));
    saveAll(existing.concat(newOnes));
    return newOnes.length;
  }

  window.ChordFlash = window.ChordFlash || {};
  window.ChordFlash.favorites = { loadAll, addFavorite, removeFavorite, exportJSON, importJSON };
})();
