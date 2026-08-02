/*
 * ジャンルごとのコード進行ジェネレーター。
 *
 * どのジャンルも「コードオブジェクトの配列」{root, quality} を返す。
 * root は絶対ピッチクラス(0-11)、quality は chords.js の CHORD_QUALITIES の
 * キー。
 */

function randInt(n) {
  return Math.floor(Math.random() * n);
}

function pick(arr) {
  return arr[randInt(arr.length)];
}

// メジャースケールの各度数のコード品質(ダイアトニックハーモニー、7thコード)。
// 度数の並びは I, ii, iii, IV, V, vi, vii°
const MAJOR_SCALE_DEGREES = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_DEGREE_QUALITIES = ["maj7", "m7", "m7", "maj7", "7", "m7", "m7b5"];

function degreeChord(keyRoot, degreeIndex, qualityOverride) {
  const root = (keyRoot + MAJOR_SCALE_DEGREES[degreeIndex]) % 12;
  const quality = qualityOverride || MAJOR_DEGREE_QUALITIES[degreeIndex];
  return { root, quality };
}

// ============================================================
// ジャズ: ii-V-Iを核にした機能和声の連鎖 + セカンダリードミナント
// ============================================================
const JAZZ_TEMPLATES = [
  [1, 4, 0],          // ii - V - I
  [0, 5, 1, 4],        // I - vi - ii - V (ターンアラウンド)
  [0, 3, 1, 4],        // I - IV - ii - V
  [5, 1, 4, 0],        // vi - ii - V - I
  [1, 4],              // ii - V (短い連結)
];

function generateJazzProgression(length = 8) {
  const keyRoot = randInt(12);
  const chords = [];

  while (chords.length < length) {
    const template = pick(JAZZ_TEMPLATES);

    // 3割ほどの確率で、テンプレート先頭の前にセカンダリードミナント
    // (テンプレート先頭コードの完全5度上のドミナント7th)を挿入する
    if (Math.random() < 0.3 && chords.length < length - 1) {
      const target = degreeChord(keyRoot, template[0]);
      const secondaryDominantRoot = (target.root + 7) % 12;
      chords.push({ root: secondaryDominantRoot, quality: "7" });
    }

    for (const degreeIndex of template) {
      if (chords.length >= length) break;
      let quality = MAJOR_DEGREE_QUALITIES[degreeIndex];
      // 色付けのため、V7を13、Imaj7を6に置き換えることがある
      if (degreeIndex === 4 && Math.random() < 0.35) quality = "13";
      if (degreeIndex === 0 && Math.random() < 0.35) quality = "6";
      chords.push(degreeChord(keyRoot, degreeIndex, quality));
    }
  }

  return chords.slice(0, length);
}

// ============================================================
// ネオソウル: クロマチックメディアント的なルート移動 + カラフルな
// コード品質(機能和声よりも音色重視)
// ============================================================
const NEO_SOUL_QUALITIES = ["maj7", "m9", "9sus4", "maj7#11", "m11", "7#9"];
// 3度・4度中心のルート移動(クロマチックメディアント的)にときどき半音進行を混ぜる
const NEO_SOUL_MOVES = [3, 4, -3, -4, 3, -4, 4, -3, 1, -1];

function generateNeoSoulProgression(length = 8) {
  let root = randInt(12);
  const chords = [];

  for (let i = 0; i < length; i++) {
    const quality = pick(NEO_SOUL_QUALITIES);
    chords.push({ root: ((root % 12) + 12) % 12, quality });
    root += pick(NEO_SOUL_MOVES);
  }

  return chords;
}

// ============================================================
// R&B: 2〜4コードのループ・ヴァンプ(機能和声の解決よりも「グルーヴの
// 繰り返し」を重視)
// ============================================================
const RNB_DEGREE_QUALITIES = ["maj9", "m9", "m9", "9", "9", "m9", "m7b5"];
const RNB_VAMP_TEMPLATES = [
  [0, 3],       // I - IV
  [0, 4],       // I - V
  [1, 4],       // ii - V
  [0, 5, 3, 4], // I - vi - IV - V
  [5, 3],       // vi - IV
];

function generateRnbProgression(length = 8) {
  const keyRoot = randInt(12);
  const vamp = pick(RNB_VAMP_TEMPLATES);
  const chords = [];

  for (let i = 0; i < length; i++) {
    const degreeIndex = vamp[i % vamp.length];
    const root = (keyRoot + MAJOR_SCALE_DEGREES[degreeIndex]) % 12;
    const quality = RNB_DEGREE_QUALITIES[degreeIndex];
    chords.push({ root, quality });
  }

  return chords;
}

const GENRES = {
  jazz: { label: "ジャズ", generate: generateJazzProgression },
  neoSoul: { label: "ネオソウル", generate: generateNeoSoulProgression },
  rnb: { label: "R&B", generate: generateRnbProgression },
};

window.ChordFlash = window.ChordFlash || {};
window.ChordFlash.progressions = { GENRES };
