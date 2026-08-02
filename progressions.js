/*
 * ジャンルごとのコード進行ジェネレーター。
 *
 * どのジャンルも generate(length, mood) の形で
 * { chords: [{root, quality}, ...], name: "進行名" } を返す。
 * root は絶対ピッチクラス(0-11)、quality は chords.js の CHORD_QUALITIES の
 * キー。nameは、生成時に選ばれた名前付きテンプレート(例: "II–V–I")の名称。
 *
 * mood は0(暗い)〜1(明るい)の雰囲気パラメータ。各コード品質に「明るさ
 * スコア」を付けておき、moodに近い明るさのコード品質・進行パターンほど
 * 選ばれやすくする(QUALITY_BRIGHTNESS参照)。
 */

function randInt(n) {
  return Math.floor(Math.random() * n);
}

function pick(arr) {
  return arr[randInt(arr.length)];
}

// コード品質ごとの「明るさ」スコア(0=暗い・テンション強い、1=明るい・
// 開放的)。感覚的な目安であり厳密な音響指標ではないが、moodスライダーが
// 選ばれやすいコード品質を偏らせるための重み付けに使う。
const QUALITY_BRIGHTNESS = {
  "maj9": 0.95,
  "maj7": 0.9,
  "maj7#11": 0.85,
  "6": 0.8,
  "9sus4": 0.6,
  "13": 0.65,
  "9": 0.7,
  "sus4": 0.5,
  "7": 0.55,
  "m6": 0.4,
  "m7": 0.35,
  "m9": 0.3,
  "m11": 0.25,
  "7#9": 0.25,
  "m7b5": 0.15,
  "dim7": 0.1,
};

/** moodに近い明るさのitemほど選ばれやすい重み付き抽選。 */
function weightedPickByMood(items, brightnessFn, mood) {
  const weights = items.map((item) => Math.max(0.05, 1 - Math.abs(brightnessFn(item) - mood)));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

// メジャースケールの各度数のコード品質(ダイアトニックハーモニー、7thコード)。
// 度数の並びは I, ii, iii, IV, V, vi, vii°
const MAJOR_SCALE_DEGREES = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_DEGREE_QUALITIES = ["maj7", "m7", "m7", "maj7", "7", "m7", "m7b5"];

// ナチュラルマイナースケールの各度数のコード品質。
// 度数の並びは i, ii°, III, iv, V, VI, VII
// (Vはハーモニックマイナー由来のドミナント7thにして、i への解決感を出す)
const MINOR_SCALE_DEGREES = [0, 2, 3, 5, 7, 8, 10];
const MINOR_DEGREE_QUALITIES = ["m6", "m7b5", "maj7", "m7", "7", "maj7", "7"];

function degreeChord(keyRoot, scaleDegrees, degreeQualities, degreeIndex, qualityOverride) {
  const root = (keyRoot + scaleDegrees[degreeIndex]) % 12;
  const quality = qualityOverride || degreeQualities[degreeIndex];
  return { root, quality };
}

// ============================================================
// ジャズ: 名前付きテンプレートを1つ選び、それを繰り返して小節数を埋める
// (セカンダリードミナントの挿入や6th/13th置き換えは装飾として残す)。
// moodが暗め(閾値未満)だと短調テンプレートに切り替わる。
// ============================================================
const JAZZ_MAJOR_TEMPLATES = [
  { name: "II–V–I", degrees: [1, 4, 0] },
  { name: "I–vi–ii–V (Turnaround)", degrees: [0, 5, 1, 4] },
  { name: "I–IV–ii–V", degrees: [0, 3, 1, 4] },
  { name: "vi–ii–V–I", degrees: [5, 1, 4, 0] },
];

const JAZZ_MINOR_TEMPLATES = [
  { name: "Minor II–V–I", degrees: [1, 4, 0] },
  { name: "i–VI–ii°–V", degrees: [0, 5, 1, 4] },
  { name: "i–iv–ii°–V", degrees: [0, 3, 1, 4] },
];

function generateJazzProgression(length = 8, mood = 0.5) {
  // moodが低い(暗い)ほど短調を選びやすい。0.5前後はどちらも半々。
  const useMinor = Math.random() > mood;
  const scaleDegrees = useMinor ? MINOR_SCALE_DEGREES : MAJOR_SCALE_DEGREES;
  const degreeQualities = useMinor ? MINOR_DEGREE_QUALITIES : MAJOR_DEGREE_QUALITIES;
  const templates = useMinor ? JAZZ_MINOR_TEMPLATES : JAZZ_MAJOR_TEMPLATES;
  const tonicDegree = 0;
  const keyRoot = randInt(12);
  const template = pick(templates);
  const chords = [];

  while (chords.length < length) {
    // 3割ほどの確率で、テンプレート先頭の前にセカンダリードミナント
    // (テンプレート先頭コードの完全5度上のドミナント7th)を挿入する
    if (Math.random() < 0.3 && chords.length < length - 1) {
      const target = degreeChord(keyRoot, scaleDegrees, degreeQualities, template.degrees[0]);
      const secondaryDominantRoot = (target.root + 7) % 12;
      chords.push({ root: secondaryDominantRoot, quality: "7" });
    }

    for (const degreeIndex of template.degrees) {
      if (chords.length >= length) break;
      let quality = degreeQualities[degreeIndex];
      // 色付け。明るいmoodほどトニックを6/maj9のような開放的な響きに
      // 置き換えやすくする
      if (degreeIndex === 4 && !useMinor && Math.random() < 0.35) quality = "13";
      if (degreeIndex === tonicDegree && !useMinor && Math.random() < mood * 0.5) quality = "6";
      chords.push(degreeChord(keyRoot, scaleDegrees, degreeQualities, degreeIndex, quality));
    }
  }

  return { chords: chords.slice(0, length), name: template.name };
}

// ============================================================
// ネオソウル: クロマチックメディアント的なルート移動 + カラフルな
// コード品質(機能和声よりも音色重視)。moodに応じて品質の出現比率が
// 明るい系(maj7・maj7#11・9sus4)⇔暗い系(m9・m11・7#9)に偏る。
// ============================================================
const NEO_SOUL_QUALITIES = ["maj7", "m9", "9sus4", "maj7#11", "m11", "7#9"];
// 3度・4度中心のルート移動(クロマチックメディアント的)にときどき半音進行を混ぜる
const NEO_SOUL_MOVES = [3, 4, -3, -4, 3, -4, 4, -3, 1, -1];

function generateNeoSoulProgression(length = 8, mood = 0.5) {
  let root = randInt(12);
  const chords = [];

  for (let i = 0; i < length; i++) {
    const quality = weightedPickByMood(NEO_SOUL_QUALITIES, (q) => QUALITY_BRIGHTNESS[q], mood);
    chords.push({ root: ((root % 12) + 12) % 12, quality });
    root += pick(NEO_SOUL_MOVES);
  }

  return { chords, name: "Neo Soul Loop" };
}

// ============================================================
// R&B: 名前付きヴァンプ(2〜4コードのループ)を1つ選び、繰り返して小節数を
// 埋める(機能和声の解決よりも「グルーヴの繰り返し」を重視)。moodに応じて、
// 明るい/暗いディグリーで構成されたヴァンプが選ばれやすくなる。
// ============================================================
const RNB_DEGREE_QUALITIES = ["maj9", "m9", "m9", "9", "9", "m9", "m7b5"];
const RNB_VAMP_TEMPLATES = [
  { name: "I–IV", degrees: [0, 3] },
  { name: "I–V", degrees: [0, 4] },
  { name: "II–V", degrees: [1, 4] },
  { name: "I–vi–IV–V (Soul Turnaround)", degrees: [0, 5, 3, 4] },
  { name: "vi–IV", degrees: [5, 3] },
];

function vampBrightness(template) {
  const scores = template.degrees.map((degreeIndex) => QUALITY_BRIGHTNESS[RNB_DEGREE_QUALITIES[degreeIndex]]);
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

function generateRnbProgression(length = 8, mood = 0.5) {
  const keyRoot = randInt(12);
  const template = weightedPickByMood(RNB_VAMP_TEMPLATES, vampBrightness, mood);
  const chords = [];

  for (let i = 0; i < length; i++) {
    const degreeIndex = template.degrees[i % template.degrees.length];
    const root = (keyRoot + MAJOR_SCALE_DEGREES[degreeIndex]) % 12;
    const quality = RNB_DEGREE_QUALITIES[degreeIndex];
    chords.push({ root, quality });
  }

  return { chords, name: template.name };
}

const GENRES = {
  jazz: { label: "ジャズ", generate: generateJazzProgression },
  neoSoul: { label: "ネオソウル", generate: generateNeoSoulProgression },
  rnb: { label: "R&B", generate: generateRnbProgression },
};

window.ChordFlash = window.ChordFlash || {};
window.ChordFlash.progressions = { GENRES, QUALITY_BRIGHTNESS };
