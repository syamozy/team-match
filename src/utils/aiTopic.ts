// 1. アニメ全般の切り口プール（25%）
const ANIME_THEMES = [
  'ここ2〜5年の人気アニメ',
  '2010年代の定番・名作アニメ',
  'ロボット・SF・頭脳戦アニメ',
  '日常系・青春・ラブコメアニメ（けいおん！、かぐや様は告らせたい、五等分の花嫁、リコリコなど）',
  'アニソン・アニメのOP/ED映像の定番あるある（サビで走る、空を見上げるなど）',
  'アニメキャラの定番属性・髪色・口癖・ポジション（幼馴染、ツンデレ、生徒会長、最強キャラなど）',
  'かわいい女性声優',
  '人気女性声優',
  '定番アニソン',
  '国民的アニメ',
];

// 2. 定番ネタ・オールジャンルの切り口プール（35%）
const GENERAL_THEMES = [
  'コンビニ・ファストフード・ファミレスの定番メニューや人気商品',
  '学校の行事・給食・文房具・学生時代の懐かしいあるある',
  '日本の四季・年中行事（お正月、夏祭り、クリスマス、花見など）の定番',
  '国民的ゲーム・RPG・ボードゲーム・テレビ番組の定番ネタ',
  '旅行・観光地・お土産・駅弁・ご当地グルメの定番',
  '日常のちょっとした三択・四択（朝ごはん、おにぎりの具、ラーメンの味、ペットなど）',
  '福島県の名所・特産品・観光地'
];

// 3. カードファイト!! ヴァンガードの切り口プール（40%）
const VANGUARD_THEMES = [
  'カードファイト!! ヴァンガードの歴代看板ユニット・切り札（ブラスター・ブレード、ドラゴニック・オーバーロードなど）',
  'カードファイト!! ヴァンガードの歴代アニメ主人公・ライバル（先導アイチ、櫂トシキ、新導クロノ、明導アキナなど）',
  'カードファイト!! ヴァンガードのクラン・国家やトリガー（クリティカル、ヒール、オーバートリガーなど）',
  'カードファイト!! ヴァンガードのアニメシリーズ（初代、リンクジョーカー編、G、overDress、Divinezなど）',
  'カードファイト!! ヴァンガードのアニメ名セリフ・掛け声・ファイト中の定番シーン',
  'カードファイト!! ヴァンガードDivinezのキャラ',
];


export async function generateTrendTopic(
  apiKey: string,
  excludeTopic: string
): Promise<{ topic: string; trendUsed: string }> {
  const roll = Math.random();
  let pickedTheme = '';
  let shortLabel = '';
  let targetAudienceHint = '';

  if (roll < 0.25) {
    pickedTheme = ANIME_THEMES[Math.floor(Math.random() * ANIME_THEMES.length)];
    shortLabel = `アニメ枠：${pickedTheme.split('（')[0]}`;
    targetAudienceHint = 'アニメ好きなら「せーの」で答えられそうだけど、人によっては2〜3択に意見が割れる質問';
  } else if (roll < 0.60) {
    pickedTheme = GENERAL_THEMES[Math.floor(Math.random() * GENERAL_THEMES.length)];
    shortLabel = `定番枠：${pickedTheme.split('・')[0]}`;
    targetAudienceHint = 'だれでも直感で答えられそうだけど、意外と意見が2〜3択に割れる王道の質問';
  } else {
    pickedTheme = VANGUARD_THEMES[Math.floor(Math.random() * VANGUARD_THEMES.length)];
    shortLabel = 'ヴァンガード枠';
    targetAudienceHint = 'ヴァンガードプレイヤーなら「せーの」で答えられそうだけど、世代や好みで2〜3択に割れる質問';
  }

  const prompt = `
あなたはパーティーゲーム「全員一致ゲーム」の司会者です。
プレイヤーに投げかける「お題の質問文」を1つだけ作成してください。

【テーマ領域】
${pickedTheme}

【厳守ルール】
1. 上記テーマから連想される、${targetAudienceHint}を1つ作る。
2. 必ず「〜といえば？」「〜は何？」「〜といえば誰？」のように、末尾が「？」で終わる質問文にすること。
3. 「ポーション」「りんご」のような単語だけの出力は絶対に禁止（それは回答側であり、お題ではない）。
4. 直前のお題「${excludeTopic}」とは違う内容にする。
5. 出力は質問文のテキストのみ（カギカッコや前置き・解説は不要）。
6. カードファイト!!ヴァンガードに関するテーマのお題の際は、必ず現実に基づいて問題を作ること。

【良いお題の例】
・RPGの回復アイテムといえば？
・葬送のフリーレンで一番好きなキャラといえば？
・ヴァンガードの歴代切り札ユニットといえば？
・コンビニで買う定番のおにぎりの具といえば？
・かっこいい王道アニソンといえば？
`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey.trim()}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.95,
        },
      }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Gemini APIの呼び出しに失敗しました');
  }

  const json = await res.json();
  let generatedText =
    json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';

  if (!generatedText) {
    throw new Error('お題を生成できませんでした');
  }

  // 余分な記号や改行を除去
  generatedText = generatedText.replace(/^「|」$/g, '').split('\n')[0].trim();

  // 万が一AIが単語だけ返してきた場合の自動補正ガード
  if (!generatedText.endsWith('？') && !generatedText.endsWith('?')) {
    generatedText = `${generatedText}といえば？`;
  }

  return {
    topic: generatedText,
    trendUsed: shortLabel,
  };
}

export async function generateVanguardTopic(
  apiKey: string,
  excludeTopic = ''
): Promise<{ topic: string; trendUsed: string }> {
  const categories = [
    '歴代アニメ主人公・主要キャラ（先導アイチ、櫂トシキ、新導クロノ、近導ユウユ、明導アキナなど）',
    '代表的なユニット・切り札（ブラスター・ブレード、ドラゴニック・オーバーロード、クロノジェット・ドラゴン、ヴェルリーナ、レザエルなど）',
    'クラン・国家（ロイヤルパラディン、かげろう、ケテルサンクチュアリ、ドラゴンエンパイア、ダークステイツなど）',
    'アニメの名セリフ・掛け声・ファイト中の用語（スタンドアップ・ヴァンガード！、トリガーチェック、ライドなど）',
    'ファイターあるある・大会やショップでの定番（スリーブ構成、ダメ落ち、ヒールトリガー、先攻・後攻など）',
  ];
  const selectedCategory =
    categories[Math.floor(Math.random() * categories.length)];

  const prompt = `あなたはパーティーゲーム「全員一致ゲーム」の出題AIです。
「カードファイト!! ヴァンガード」のプレイヤー同士で遊んだときに、答えが割れつつも「それだ！」と盛り上がるお題を1つだけ作成してください。

【今回の切り口】
${selectedCategory}

【ルール】
- 必ず「〜といえば？」で終わる短い疑問文（15〜30文字程度）にすること。
- ヴァンガードの知識がある人なら誰でもパッと思いつく定番要素を含めること（マニアックすぎるマイナーカードは避ける）。
- 除外お題: 「${excludeTopic}」とは別の内容にすること。
- 出力は必ず以下のJSON形式のみとし、余計な解説やマークダウンは付けないこと。
{"topic": "お題の文章", "trendUsed": "ヴァンガード（短いカテゴリ名）"}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 1.0,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API Error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const rawText =
    data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
  const cleaned = rawText.replace(/^```json\s*|```$/g, '').trim();
  const parsed = JSON.parse(cleaned);

  return {
    topic: parsed.topic || 'ブラスター・ブレードの使い手といえば？',
    trendUsed: parsed.trendUsed || 'ヴァンガードオンリー',
  };
}