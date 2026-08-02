/*
 * コードの音程定義と、ギター/ウクレレの可動式(movable)ボイシングをフレット
 * 計算で生成するロジック。
 *
 * 【設計方針】特定のルートに対する固定の運指図をハードコードするのではなく、
 * 「最低音の弦にルートを置き、その楽器の演奏する弦の数だけシェル・ボイシング
 * (ルート+特徴的な構成音)を鳴らす」形を半音計算で毎回導出する。こうすること
 * で、12の全ルートに対して常に正しい音程関係のダイアグラムを出せる
 * (記憶違いの運指を埋め込むリスクを避けられる)。
 *
 * ギターは6弦中4本(6-5-4-3弦)を鳴らし2弦・1弦をミュート、ウクレレは
 * 4弦(G-C-E-A、ハイGの開放弦チューニング)を全て鳴らす。どちらも
 * CHORD_QUALITIESの4音シェルボイシングをそのまま使い回せる。
 */

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// 楽器ごとのチューニング定義。openPitchClassesは各弦の開放弦の音を絶対
// ピッチクラス(C=0,...,B=11)で表したもの。添字0が「ルートを置く基準弦」
// (ギターなら6弦=低いE、ウクレレなら4弦=G)。playedCountは実際に鳴らす
// (=ダイアグラムに描く)弦の本数(先頭からplayedCount本)。
const INSTRUMENTS = {
  guitar: {
    label: "🎸 ギター",
    numStrings: 6,
    // 6弦(低E)〜1弦(高e): E=4, A=9, D=2, G=7, B=11, E=4
    openPitchClasses: [4, 9, 2, 7, 11, 4],
    playedCount: 4, // 6-5-4-3弦を鳴らし、2-1弦はミュート
  },
  ukulele: {
    label: "🎵 ウクレレ",
    numStrings: 4,
    // 4弦(G)〜1弦(A)、ハイGの開放弦チューニング: G=7, C=0, E=4, A=9
    openPitchClasses: [7, 0, 4, 9],
    playedCount: 4, // 4弦全て鳴らす(ミュート無し)
  },
};

// コード品質ごとの構成音(ルートからの半音数)。並びは基準弦(ルート)から
// 高い弦へ向けて鳴らす順番(だいたい低音域→高音域の自然な積み方)。
// 表記の意味: R=ルート, 3=長3度, b3=短3度, 5=完全5度, b5=減5度, 6=長6度,
// b7=短7度, 7=長7度, 9=9度(2度+1oct), 11=11度, #11=増11度, 13=13度(6度+1oct)
const CHORD_QUALITIES = {
  "maj7":   { label: "maj7",  intervals: [0, 4, 7, 11] },   // R-3-5-7
  "6":      { label: "6",     intervals: [0, 4, 7, 9] },    // R-3-5-6
  "m7":     { label: "m7",    intervals: [0, 3, 7, 10] },   // R-b3-5-b7
  "m6":     { label: "m6",    intervals: [0, 3, 7, 9] },    // R-b3-5-6
  "7":      { label: "7",     intervals: [0, 4, 7, 10] },   // R-3-5-b7
  "m7b5":   { label: "m7b5",  intervals: [0, 3, 6, 10] },   // R-b3-b5-b7
  "dim7":   { label: "dim7",  intervals: [0, 3, 6, 9] },    // R-b3-b5-bb7
  "sus4":   { label: "7sus4", intervals: [0, 5, 7, 10] },   // R-4-5-b7
  "9":      { label: "9",     intervals: [0, 4, 10, 2] },   // R-3-b7-9
  "m9":     { label: "m9",    intervals: [0, 3, 10, 2] },   // R-b3-b7-9
  "maj9":   { label: "maj9",  intervals: [0, 4, 11, 2] },   // R-3-7-9
  "13":     { label: "13",    intervals: [0, 4, 10, 9] },   // R-3-b7-13
  "maj7#11":{ label: "maj7#11", intervals: [0, 4, 11, 6] }, // R-3-7-#11
  "m11":    { label: "m11",   intervals: [0, 3, 10, 5] },   // R-b3-b7-11
  "9sus4":  { label: "9sus4", intervals: [0, 5, 10, 2] },   // R-4-b7-9
  "7#9":    { label: "7#9",   intervals: [0, 4, 10, 3] },   // R-3-b7-#9
};

function noteName(pitchClass) {
  return NOTE_NAMES[((pitchClass % 12) + 12) % 12];
}

function fretsForAnchor(rootPc, intervals, anchorFret, openPitchClasses) {
  return intervals.map((interval, stringIdx) => {
    const openPc = openPitchClasses[stringIdx];
    const targetPc = (rootPc + interval) % 12;

    // このピッチクラスは1オクターブごとに複数のフレットで鳴らせる(raw, raw±12)。
    // 弦を移るごとにチューニングの音程差がすでに音程を持ち上げているため、
    // アンカーフレットより低いフレットになるのが自然なことも多い。したがって
    // 「アンカーフレットに一番近い(距離が最小の)、かつ0以上」の候補を選ぶ。
    const raw = ((targetPc - openPc) % 12 + 12) % 12; // 0-11
    const candidates = [raw - 12, raw, raw + 12].filter((f) => f >= 0);
    return candidates.reduce((best, f) =>
      Math.abs(f - anchorFret) < Math.abs(best - anchorFret) ? f : best
    );
  });
}

/**
 * root(0-11のピッチクラス)とqualityキー、楽器キー("guitar"/"ukulele")から、
 * 基準弦にルートを置いたシェル・ボイシングのフレット配置を計算する。
 * 戻り値: { rootFret, frets, instrumentKey } (fretsは演奏する弦それぞれの
 * フレット番号、開放弦は0)
 */
function computeVoicing(root, qualityKey, instrumentKey = "guitar") {
  const instrument = INSTRUMENTS[instrumentKey];
  const quality = CHORD_QUALITIES[qualityKey];
  const rootPc = ((root % 12) + 12) % 12;
  const baseOpenPc = instrument.openPitchClasses[0];
  // 基準弦上でルートが鳴る最も低いフレット(0-11)
  const naturalRootFret = ((rootPc - baseOpenPc) % 12 + 12) % 12;

  // rootFretが低い(0=nut付近)と、他の弦の音を「下に」置く余地が無く、
  // 逆に大きく上へ飛んでしまい運指として不自然に広がることがある
  // (実地検証で発覚)。そのため、自然な位置(0-11フレット)と1オクターブ
  // 上げた位置の両方でフレット幅(最大-最小)を計算し、より狭い(弾きやすい)
  // 方を採用する。
  const candidateAnchors = [naturalRootFret, naturalRootFret + 12];
  let best = null;
  for (const anchor of candidateAnchors) {
    const frets = fretsForAnchor(rootPc, quality.intervals, anchor, instrument.openPitchClasses);
    const span = Math.max(...frets) - Math.min(...frets);
    if (best === null || span < best.span) {
      best = { rootFret: anchor, frets, span };
    }
  }

  return { rootFret: best.rootFret, frets: best.frets, instrumentKey };
}

/**
 * 進行生成側が使うコードオブジェクト {root, quality} から、表示名
 * (例: "Dm9") を作る。
 */
function chordDisplayName(chord) {
  const quality = CHORD_QUALITIES[chord.quality];
  return noteName(chord.root) + quality.label;
}

/**
 * computeVoicing()の結果から弦楽器ダイアグラム(SVG文字列)を作る。
 * 楽器の全弦数を基準弦側から描き、演奏しない弦(ギターの2-1弦)には"x"を表示。
 * ネックの途中から始まる場合は左上に開始フレット番号を表示する。
 */
function renderDiagramSVG(voicing) {
  const instrument = INSTRUMENTS[voicing.instrumentKey || "guitar"];
  const { frets } = voicing;
  const numStrings = instrument.numStrings;
  const minFret = Math.min(...frets);
  const maxFret = Math.max(...frets);
  const startsAtNut = minFret === 0;
  // 表示するフレット窓: 開放を含む場合は0始まり、そうでなければminFret-1から。
  // 常に最低5フレット分は見せて窮屈にしない。
  const windowStart = startsAtNut ? 0 : Math.max(1, minFret - 1);
  const windowSize = Math.max(5, maxFret - windowStart + 1);

  const width = 200;
  const height = 220;
  const marginTop = 34;
  const marginBottom = 26; // 下部に弦番号ラベルを表示するための余白
  const marginX = 20;
  const stringGap = (width - marginX * 2) / (numStrings - 1);
  const fretGap = (height - marginTop - marginBottom) / windowSize;

  // フレット番号ラベル("6fr"等)用に、左側に専用の余白(gutter)をviewBoxに
  // 確保する。これが無いと文字がviewBoxの左端で切れてしまう
  // (marginX=20のすぐ内側にtext-anchor="end"で文字を置くと、文字幅の分だけ
  // x=0より左にはみ出して見えなくなるバグが実機検証で見つかった)。
  const labelGutter = 16;

  const parts = [];
  parts.push(`<svg viewBox="${-labelGutter} 0 ${width + labelGutter} ${height}" xmlns="http://www.w3.org/2000/svg" class="chord-diagram">`);

  // ナット(0フレット)は太線、それ以外は通常線。開始位置がナットで無い場合は
  // 開始フレット番号をラベル表示する。
  if (startsAtNut) {
    parts.push(`<rect x="${marginX}" y="${marginTop}" width="${width - marginX * 2}" height="4" fill="currentColor" />`);
  } else {
    parts.push(`<text x="${marginX - 4}" y="${marginTop + fretGap * 0.75}" font-size="11" fill="currentColor" text-anchor="end">${windowStart}fr</text>`);
  }

  // フレット線(横線)
  for (let i = 0; i <= windowSize; i++) {
    const y = marginTop + i * fretGap;
    parts.push(`<line x1="${marginX}" y1="${y}" x2="${width - marginX}" y2="${y}" stroke="currentColor" stroke-width="1" opacity="0.5" />`);
  }

  // 弦線(縦線)
  for (let s = 0; s < numStrings; s++) {
    const x = marginX + s * stringGap;
    parts.push(`<line x1="${x}" y1="${marginTop}" x2="${x}" y2="${marginTop + windowSize * fretGap}" stroke="currentColor" stroke-width="1" opacity="0.6" />`);
  }

  // 演奏する弦にドット
  frets.forEach((fret, idx) => {
    const x = marginX + idx * stringGap;
    if (fret === 0) {
      parts.push(`<circle cx="${x}" cy="${marginTop - 10}" r="4" fill="none" stroke="currentColor" stroke-width="1.5" />`);
    } else {
      const fretPositionInWindow = fret - windowStart;
      const y = marginTop + fretPositionInWindow * fretGap + fretGap / 2;
      parts.push(`<circle cx="${x}" cy="${y}" r="7" fill="currentColor" />`);
    }
  });
  // 演奏しない弦(ギターの2-1弦)に"x"。ウクレレは全弦鳴らすため無し。
  for (let s = frets.length; s < numStrings; s++) {
    const x = marginX + s * stringGap;
    parts.push(`<text x="${x}" y="${marginTop - 6}" font-size="12" fill="currentColor" text-anchor="middle">x</text>`);
  }

  // 弦番号ラベル(左が基準弦=最も番号が大きい弦、右へ行くほど1弦に近づく)。
  // 「左から1,2,3...」という誤解が実際にあったため、番号を明示する
  // (例: ギターなら左から6,5,4,3,2,1)。
  const labelY = marginTop + windowSize * fretGap + 16;
  for (let s = 0; s < numStrings; s++) {
    const x = marginX + s * stringGap;
    const stringNumber = numStrings - s;
    parts.push(`<text x="${x}" y="${labelY}" font-size="10" fill="currentColor" opacity="0.6" text-anchor="middle">${stringNumber}</text>`);
  }

  parts.push("</svg>");
  return parts.join("");
}

window.ChordFlash = window.ChordFlash || {};
window.ChordFlash.chords = {
  NOTE_NAMES,
  CHORD_QUALITIES,
  INSTRUMENTS,
  noteName,
  computeVoicing,
  chordDisplayName,
  renderDiagramSVG,
};
