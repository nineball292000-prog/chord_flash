/*
 * ジャンルごとのコード進行ジェネレーター。
 *
 * どのジャンルも generate(length, mood) の形で
 * { chords: [{root, quality}, ...], name: "進行名", loopUnitLength } を返す。
 * root は絶対ピッチクラス(0-11)、quality は chords.js の CHORD_QUALITIES の
 * キー。nameは、生成時に選ばれた名前付きテンプレート(例: "II–V–I")の名称。
 * loopUnitLengthは「実際に繰り返している単位の長さ」(例: 4コードの
 * テンプレートをlength=8まで2回繰り返した場合は4)。ループ構成表示側で、
 * 同じ内容の繰り返しを二重に表示しないために使う(chords自体は引き続き
 * length分すべて入っている、実際の再生はこちらを使う)。
 *
 * mood は0(暗い)〜1(明るい)の雰囲気パラメータ。各コード品質に「明るさ
 * スコア」を付けておき、moodに近い明るさのコード品質・進行パターンほど
 * 選ばれやすくする(QUALITY_BRIGHTNESS参照)。
 *
 * 【テンプレート形式について】各名前付き進行は、キーからの絶対半音数
 * (interval)とコード品質(quality)を直接指定するコードの列として表現する
 * (スケール度数への間接参照はしない)。Backdoor Progression(bVII7)や
 * iii–VI–ii–V–I(VIをセカンダリードミナントの7thにする)のような、
 * ダイアトニックでない借用和音・セカンダリードミナントを含む進行も
 * 同じ形でそのまま表現できるようにするため。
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

/** テンプレートの平均明るさ(構成コードのQUALITY_BRIGHTNESSの平均)。 */
function templateBrightness(template) {
  const scores = template.chords.map((c) => QUALITY_BRIGHTNESS[c.quality]);
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

/**
 * 名前付きテンプレート(絶対半音数+品質のコード列)を、指定のキーで実体化し、
 * 繰り返して長さを埋める。V(7度=7半音、quality "7")やI(0半音、"maj7")の
 * 位置には、moodに応じて6th/13th等への装飾的な置き換えを施すことがある
 * (jazzOrnamentsがtrueの場合のみ)。
 */
function realizeTemplate(template, keyRoot, length, mood, jazzOrnaments) {
  const chords = [];
  while (chords.length < length) {
    for (const c of template.chords) {
      if (chords.length >= length) break;
      let quality = c.quality;
      if (jazzOrnaments) {
        if (c.interval === 7 && quality === "7" && Math.random() < 0.35) quality = "13";
        if (c.interval === 0 && quality === "maj7" && Math.random() < mood * 0.5) quality = "6";
      }
      chords.push({ root: (keyRoot + c.interval) % 12, quality });
    }
  }
  return chords.slice(0, length);
}

// ============================================================
// ジャズ: 名前付きテンプレートを1つ選び、それを繰り返して小節数を埋める
// (セカンダリードミナントの挿入や6th/13th置き換えは装飾として残す)。
// moodが暗め(閾値未満)だと短調テンプレートに切り替わる。
// ============================================================
const JAZZ_MAJOR_TEMPLATES = [
  { name: "II–V–I", chords: [{ interval: 2, quality: "m7" }, { interval: 7, quality: "7" }, { interval: 0, quality: "maj7" }] },
  { name: "I–vi–ii–V (Turnaround)", chords: [{ interval: 0, quality: "maj7" }, { interval: 9, quality: "m7" }, { interval: 2, quality: "m7" }, { interval: 7, quality: "7" }] },
  { name: "I–IV–ii–V", chords: [{ interval: 0, quality: "maj7" }, { interval: 5, quality: "maj7" }, { interval: 2, quality: "m7" }, { interval: 7, quality: "7" }] },
  { name: "vi–ii–V–I", chords: [{ interval: 9, quality: "m7" }, { interval: 2, quality: "m7" }, { interval: 7, quality: "7" }, { interval: 0, quality: "maj7" }] },
  // bVII7 -> Imaj7。ダイアトニックでないbVIIから裏口的にIへ解決する
  { name: "Backdoor Progression", chords: [{ interval: 10, quality: "7" }, { interval: 0, quality: "maj7" }] },
  // iii-7 -> VI7(セカンダリードミナント、ダイアトニックのvi-7ではない) -> ii-7 -> V7 -> Imaj7
  { name: "iii–VI–ii–V–I", chords: [{ interval: 4, quality: "m7" }, { interval: 9, quality: "7" }, { interval: 2, quality: "m7" }, { interval: 7, quality: "7" }, { interval: 0, quality: "maj7" }] },
];

const JAZZ_MINOR_TEMPLATES = [
  { name: "Minor II–V–I", chords: [{ interval: 2, quality: "m7b5" }, { interval: 7, quality: "7" }, { interval: 0, quality: "m6" }] },
  { name: "i–VI–ii°–V", chords: [{ interval: 0, quality: "m6" }, { interval: 8, quality: "maj7" }, { interval: 2, quality: "m7b5" }, { interval: 7, quality: "7" }] },
  { name: "i–iv–ii°–V", chords: [{ interval: 0, quality: "m6" }, { interval: 5, quality: "m7" }, { interval: 2, quality: "m7b5" }, { interval: 7, quality: "7" }] },
];

function generateJazzProgression(length = 8, mood = 0.5) {
  // moodが低い(暗い)ほど短調を選びやすい。0.5前後はどちらも半々。
  const useMinor = Math.random() > mood;
  const templates = useMinor ? JAZZ_MINOR_TEMPLATES : JAZZ_MAJOR_TEMPLATES;
  const keyRoot = randInt(12);
  const template = pick(templates);
  let chords = realizeTemplate(template, keyRoot, length, mood, !useMinor);
  let loopUnitLength = template.chords.length;

  // 3割ほどの確率で、冒頭にセカンダリードミナント(テンプレート先頭コードの
  // 完全5度上のドミナント7th)を挿入する
  if (Math.random() < 0.3 && length > 2) {
    const secondaryDominantRoot = (chords[0].root + 7) % 12;
    chords = [{ root: secondaryDominantRoot, quality: "7" }, ...chords].slice(0, length);
    loopUnitLength += 1;
  }

  return { chords, name: template.name, loopUnitLength: Math.min(loopUnitLength, length) };
}

// ============================================================
// ネオソウル: 3つのモードから選ぶ。「Neo Soul Loop」はクロマチック
// メディアント的なルート移動+カラフルな品質(機能和声によらない)、
// 「Major 9 Vamp」「Minor 11 Vamp」は1つのコードに留まり続ける静的な
// ヴァンプ。moodに応じてどのモードが選ばれやすいかも変わる。
// ============================================================
const NEO_SOUL_QUALITIES = ["maj7", "m9", "9sus4", "maj7#11", "m11", "7#9"];
// 3度・4度中心のルート移動(クロマチックメディアント的)にときどき半音進行を混ぜる
const NEO_SOUL_MOVES = [3, 4, -3, -4, 3, -4, 4, -3, 1, -1];

function generateNeoSoulLoop(length) {
  let root = randInt(12);
  const chords = [];
  for (let i = 0; i < length; i++) {
    // モード内でも品質はランダムに(明るさは呼び出し元でmood考慮済み)
    const quality = pick(NEO_SOUL_QUALITIES);
    chords.push({ root: ((root % 12) + 12) % 12, quality });
    root += pick(NEO_SOUL_MOVES);
  }
  return chords;
}

function generateStaticVamp(length, quality) {
  const root = randInt(12);
  return Array.from({ length }, () => ({ root, quality }));
}

const NEO_SOUL_MODES = [
  { name: "Neo Soul Loop", brightness: 0.5 },
  { name: "Major 9 Vamp", brightness: QUALITY_BRIGHTNESS.maj9 },
  { name: "Minor 11 Vamp", brightness: QUALITY_BRIGHTNESS.m11 },
];

function generateNeoSoulProgression(length = 8, mood = 0.5) {
  const mode = weightedPickByMood(NEO_SOUL_MODES, (m) => m.brightness, mood);
  let chords;
  let loopUnitLength = length; // Neo Soul Loopは全小節が異なりうるので短縮しない
  if (mode.name === "Major 9 Vamp") {
    chords = generateStaticVamp(length, "maj9");
    loopUnitLength = 1; // 全小節同じコードなので1つだけ表示すれば十分
  } else if (mode.name === "Minor 11 Vamp") {
    chords = generateStaticVamp(length, "m11");
    loopUnitLength = 1;
  } else {
    chords = generateNeoSoulLoop(length);
  }
  return { chords, name: mode.name, loopUnitLength };
}

// ============================================================
// R&B: 名前付きヴァンプ・カデンツを1つ選び、繰り返して小節数を埋める
// (機能和声の解決よりも「グルーヴの繰り返し」を重視)。moodに応じて、
// 明るい/暗いテンプレートが選ばれやすくなる。
// ============================================================
const RNB_TEMPLATES = [
  { name: "I–IV", chords: [{ interval: 0, quality: "maj9" }, { interval: 5, quality: "9" }] },
  { name: "I–V", chords: [{ interval: 0, quality: "maj9" }, { interval: 7, quality: "9" }] },
  { name: "II–V", chords: [{ interval: 2, quality: "m9" }, { interval: 7, quality: "9" }] },
  { name: "I–vi–IV–V (Soul Turnaround)", chords: [{ interval: 0, quality: "maj9" }, { interval: 9, quality: "m9" }, { interval: 5, quality: "9" }, { interval: 7, quality: "9" }] },
  { name: "vi–IV", chords: [{ interval: 9, quality: "m9" }, { interval: 5, quality: "9" }] },
  // IV(dominant寄り) -> iv(同じ根音のまま短調に借用) -> I。教会音楽由来のプレイガル進行
  { name: "Gospel Cadence", chords: [{ interval: 5, quality: "9" }, { interval: 5, quality: "m7" }, { interval: 0, quality: "maj9" }] },
  // I -> iv(平行短調から借用したiv)。サビ前などで使われる短調寄りのプレイガル進行
  { name: "Minor IV Progression", chords: [{ interval: 0, quality: "maj9" }, { interval: 5, quality: "m7" }] },
];

function generateRnbProgression(length = 8, mood = 0.5) {
  const keyRoot = randInt(12);
  const template = weightedPickByMood(RNB_TEMPLATES, templateBrightness, mood);
  const chords = realizeTemplate(template, keyRoot, length, mood, false);
  return { chords, name: template.name, loopUnitLength: Math.min(template.chords.length, length) };
}

const GENRES = {
  jazz: { label: "ジャズ", generate: generateJazzProgression },
  neoSoul: { label: "ネオソウル", generate: generateNeoSoulProgression },
  rnb: { label: "R&B", generate: generateRnbProgression },
};

window.ChordFlash = window.ChordFlash || {};
window.ChordFlash.progressions = { GENRES, QUALITY_BRIGHTNESS };
