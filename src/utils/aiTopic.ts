const VANGUARD_HISTORY_KEY = 'vg_topic_history_v1';
const MAX_HISTORY_COUNT = 25;

type TopicResult = { topic: string; trendUsed: string };

// 裏側で先読みしておくキャッシュ（待ち時間ゼロ表示用）
let cachedNormalTopic: TopicResult | null = null;
let isPrefetchingNormal = false;

let cachedVanguardTopic: TopicResult | null = null;
let isPrefetchingVanguard = false;

// 直近のヴァンガードお題履歴を取得・保存するヘルパー
function getVanguardHistory(): string[] {
  try {
    const raw = localStorage.getItem(VANGUARD_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveVanguardHistory(newTopic: string): void {
  try {
    const current = getVanguardHistory().filter((t) => t !== newTopic);
    const updated = [newTopic, ...current].slice(0, MAX_HISTORY_COUNT);
    localStorage.setItem(VANGUARD_HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // ストレージ制限時は無視
  }
}

// 28種類の細分化された切り口（王道〜マイナー・コア層向けまで網羅）
const VANGUARD_ANGLES: { label: string; detail: string }[] = [
  {
    label: '無印〜G期アニメキャラ',
    detail:
      '無印・アジアサーキット・リンクジョーカー・レギオンメイト・Gシリーズの登場人物（メインからサブキャラ、敵役まで幅広く）',
  },
  {
    label: 'overDress〜Divinezキャラ',
    detail:
      'overDress・will+Dress・Divinezシリーズの登場人物（チームメンバー、デラックス出場者、運命者・宿命者の使い手など）',
  },
  {
    label: '初期〜G期の象徴ユニット',
    detail:
      '無印〜G期に登場した代表的なグレード3やGユニット（エースカード、切り札、アニメで印象的だったユニット）',
  },
  {
    label: 'Dシリーズ・運命者/宿命者',
    detail:
      'Dシリーズ（スタンダード）のライドライン主軸ユニット、邂逅ユニット、運命者・宿命者・ドレス系ユニット',
  },
  {
    label: '完全ガード・守護者',
    detail:
      '歴代の完全ガード（守護者）ユニット、イラストや名前が印象的な完全ガード、特殊な完全ガード',
  },
  {
    label: 'トリガーユニット',
    detail:
      'クリティカル・ヒール・ドロートリガー、スタンドトリガー、オーバートリガー（国家別・汎用）のイラストや思い出',
  },
  {
    label: '24クランの個性',
    detail:
      '旧24クラン（ロイヤルパラディン、かげろう、オラクルシンクタンク、スパイクブラザーズ、ぬばたま、バミューダ△など）の特徴やイメージ',
  },
  {
    label: '6大国家の個性',
    detail:
      'ドラゴンエンパイア、ダークステイツ、ブラントゲート、ケテルサンクチュアリ、ストイケイア、リリカルモナステリオの国家イメージ',
  },
  {
    label: '歴代キーワード能力',
    detail:
      'リミットブレイク(LB4)、ブレイクライド、双闘(レギオン)、超越(ストライド)、GB、イマジナリーギフト、オーバードレス、ペルソナライド、ディヴァインスキルなど',
  },
  {
    label: '環境を席巻したデッキ',
    detail:
      '歴代環境（無印環境、G環境、Vスタン、Pスタン、Dスタン）で猛威を振るったデッキタイプや一世を風靡したアーキタイプ',
  },
  {
    label: 'トラウマ・壊れカード',
    detail:
      'ファイターズルール（制限・禁止）にかけられたカードや、対面に出てくると絶望した凶悪・理不尽なカード',
  },
  {
    label: '名セリフ・掛け声',
    detail:
      'アニメのライド口上、ファイト中の決めゼリフ、印象的な叫び声や迷言（「スタンドアップ・ヴァンガード！」「イメージしろ！」など）',
  },
  {
    label: 'アニメOP・ED主題歌',
    detail:
      '歴代アニメのオープニング・エンディング曲、挿入歌、アーティスト（JAM Project、サイキックラバー、ブシロード関連楽曲など）',
  },
  {
    label: 'アニメの伝説回・名シーン',
    detail:
      '歴代アニメで語り草になっている熱いファイト、衝撃の展開、ギャグ回・日常回（水着回、合宿回、学園祭など）',
  },
  {
    label: '種族・イラスト特徴',
    detail:
      'フレイムドラゴン、ヒューマン、エルフ、エンジェル、ワービースト、サイバロイド、マーメイドなどの種族や、武器（剣・槍・銃）を構えたユニット',
  },
  {
    label: '惑星クレイの地域・設定',
    detail:
      'ユナイテッドサンクチュアリ、ドラゴンエンパイア、ダークゾーン、スターゲート、メガラニカ、ズーの地理や、クレイの時代背景・設定',
  },
  {
    label: 'イラストレーター・レアリティ',
    detail:
      'SP、SVR、LSR、DSR、SECなどの高レアリティ仕様や、箔押し・特別イラスト・コラボカード（記録の継承者など）',
  },
  {
    label: '序盤〜中盤の優秀サブカード',
    detail:
      'グレード1・グレード2の優秀なアタッカー、ブースター、サーチ役、コスト回復（CC/SC）要員の定番カード',
  },
  {
    label: 'オーダーカード',
    detail:
      'ノーマルオーダー、ブリッツオーダー、セットオーダー、レガリスピース（四精織り成す清浄の盾など）の印象的なカード',
  },
  {
    label: 'ファーストヴァンガード(FV)',
    detail:
      '歴代のファーストヴァンガード（ういんがる・ぶれいぶ、コンロー、クロノ・ドランなど）や先駆時代の思い出',
  },
  {
    label: 'コラボ・外部作品参戦',
    detail:
      '刀剣乱舞、バンドリ、シャーマンキング、終末のワルキューレ、ぶいすぽっ！、コロコロなどのコラボタイトル・カード',
  },
  {
    label: 'ファイト中の現象・事故',
    detail:
      'Gアシスト、トリガー貫通・6点ヒール、ダメ落ち、ダブクリ、手札事故、先攻3ターン目の殺意などファイト中のドラマ',
  },
  {
    label: 'サプライ・周辺グッズ',
    detail:
      '公式スリーブ（ミニサイズ）、プレイマット、デッキホルダー、ダメカン・ファイターズカウンター、ヴァンガ祭グッズ',
  },
  {
    label: 'ショップ大会・大型大会',
    detail:
      'カードショップの公認大会（ショップファイト）、大ヴァンガ祭、WGP、トリオファイトでのあるあるや思い出',
  },
  {
    label: 'カード名・漢字・ルビ',
    detail:
      '中二病感あふれるカッコいいカード名、読めない難しい漢字のルビ、技名・スキル名のネーミングセンス',
  },
  {
    label: 'コミックス・外伝作品',
    detail:
      '伊藤彰先生の漫画版ヴァンガード、外伝（みにヴぁん、ターナバウト、YouthQuakeなど）のキャラやオリジナルユニット',
  },
  {
    label: 'コスト管理・リソース戦術',
    detail:
      'カウンターブラスト(CB)、ソウルブラスト(SB)、エネルギーブラスト(EB)、バインドゾーン、ドロップ活用などのリソース戦術',
  },
  {
    label: 'デッキ構築・調整のこだわり',
    detail:
      'トリガー配分（前トリガー採用など）、ピン挿しカード、レアリティ統一、プロキシ調整などデッキビルドのこだわり',
  },
];

// 16種類の質問切り込みパターン
const QUESTION_PATTERNS: string[] = [
  '最も王道・代表的なもの（「〜といえば？」）',
  '一番カッコいい・憧れるもの（「一番カッコいい〜といえば？」）',
  'イラストが最高・美しいと思うもの（「イラストが神すぎる〜といえば？」）',
  '一番強い・環境で暴れたと思うもの（「歴代最強クラスの〜といえば？」）',
  '一番印象に残っている名シーン・思い出（「一番記憶に残っている〜といえば？」）',
  '初心者にまずおすすめしたいもの（「初心者に勧めるならこの〜といえば？」）',
  '名前・ネーミングセンスが最高なもの（「名前が一番カッコいい〜といえば？」）',
  '一番トラウマ・相手にしたくないもの（「一番対面したくない〜といえば？」）',
  '実は隠れた名カード・通好みなもの（「通が好む渋い〜といえば？」）',
  '一番かわいい・癒やされるもの（「一番かわいい〜といえば？」）',
  'アニメでの活躍が一番熱かったもの（「アニメで一番アツかった〜といえば？」）',
  '一番お世話になった・愛用した思い出のもの（「一番お世話になった〜といえば？」）',
  '設定や世界観が面白い・深いもの（「設定が魅力的な〜といえば？」）',
  '逆転劇・ドラマが生まれやすいもの（「一番ドラマを生む〜といえば？」）',
  '1枚は持っておきたい・憧れの象徴（「ファイターなら憧れる〜といえば？」）',
  '特徴・クセが一番強いもの（「一番クセが強い〜といえば？」）',
];

async function callGeminiJson(
  apiKey: string,
  prompt: string
): Promise<Record<string, string>> {
  const models = ['gemini-3.5-flash', 'gemini-3.6-flash'];
  let lastError = 'API呼び出しに失敗しました';

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    // 1回目：思考オフ（thinkingBudget: 0）で最速生成を試行
    let response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 1.0,
          maxOutputTokens: 140,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });

    // 万が一 thinkingConfig が 400 エラーになった場合は thinkingConfig なしで即再送
    if (response.status === 400) {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 1.0,
            maxOutputTokens: 140,
          },
        }),
      });
    }

    if (!response.ok) {
      const errText = await response.text();
      lastError = `API Error (${response.status}): ${errText}`;
      if (response.status === 404) {
        continue;
      }
      throw new Error(lastError);
    }

    const data = await response.json();
    const rawText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('AIの返答からJSONを解析できませんでした');
    }
    return JSON.parse(jsonMatch[0]) as Record<string, string>;
  }

  throw new Error(lastError);
}

// 通常AIの実生成ロジック
async function fetchNormalTopicFromApi(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult> {
  const genres = [
    '食べ物・グルメ・スイーツ',
    '学校・青春・学生生活',
    'アニメ・マンガ・ゲーム全般',
    '季節のイベント・旅行・休日',
    'コンビニ・スーパー・日用品',
    'スポーツ・部活・運動会',
    '動物・生き物・自然',
    '職業・アルバイト・大人の日常',
  ];
  const genre = genres[Math.floor(Math.random() * genres.length)];

  const prompt = `パーティーゲーム「全員一致ゲーム」のお題を1つ作成。
ジャンル:${genre}
条件:「〜といえば？」で終わる15〜30文字の疑問文。「${excludeTopic}」は除外。
JSONのみ出力:{"topic":"お題","trendUsed":"${genre}"}`;

  const parsed = await callGeminiJson(apiKey, prompt);
  return {
    topic: parsed.topic || 'おにぎりの定番の具といえば？',
    trendUsed: parsed.trendUsed || genre,
  };
}

// 裏側で次の通常AIお題を1問先読みしておく
function triggerNormalPrefetch(apiKey: string, excludeTopic: string) {
  if (isPrefetchingNormal || cachedNormalTopic) return;
  isPrefetchingNormal = true;
  fetchNormalTopicFromApi(apiKey, excludeTopic)
    .then((res) => {
      cachedNormalTopic = res;
    })
    .catch(() => {
      // 先読み失敗時は無視（次回ボタン押下時に通常取得）
    })
    .finally(() => {
      isPrefetchingNormal = false;
    });
}

// 通常のAIお題生成（キャッシュがあれば即返却＆裏で次を先読み）
export async function generateTrendTopic(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult> {
  if (cachedNormalTopic && cachedNormalTopic.topic !== excludeTopic) {
    const hit = cachedNormalTopic;
    cachedNormalTopic = null;
    triggerNormalPrefetch(apiKey, hit.topic);
    return hit;
  }

  cachedNormalTopic = null;
  const result = await fetchNormalTopicFromApi(apiKey, excludeTopic);
  triggerNormalPrefetch(apiKey, result.topic);
  return result;
}

// ヴァンガードAIの実生成ロジック
async function fetchVanguardTopicFromApi(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult> {
  const angle =
    VANGUARD_ANGLES[Math.floor(Math.random() * VANGUARD_ANGLES.length)];
  const pattern =
    QUESTION_PATTERNS[Math.floor(Math.random() * QUESTION_PATTERNS.length)];

  const history = getVanguardHistory();
  const excludeList = Array.from(
    new Set([excludeTopic, ...history].filter(Boolean))
  ).slice(0, MAX_HISTORY_COUNT);

  const excludeText =
    excludeList.length > 0 ? excludeList.join(' / ') : 'なし';

  const prompt = `「カードファイト!! ヴァンガード」の全員一致ゲームのお題を1つ作成。
切り口:${angle.label}（${angle.detail}）
質問の型:${pattern}
ルール:
- 「〜といえば？」で終わる15〜38文字の日本語疑問文。
- コア・マイナーネタ歓迎。フリップに単語・カード名・キャラ名・用語等を1つ書ける質問にする。
- 既出と重複禁止:[${excludeText}]
JSONのみ出力:{"topic":"お題","trendUsed":"VG・${angle.label}"}`;

  const parsed = await callGeminiJson(apiKey, prompt);
  const generatedTopic =
    parsed.topic || 'ロイヤルパラディンの代表的なグレード3といえば？';

  saveVanguardHistory(generatedTopic);

  return {
    topic: generatedTopic,
    trendUsed: parsed.trendUsed || `VG・${angle.label}`,
  };
}

// 裏側で次のヴァンガードお題を1問先読みしておく
function triggerVanguardPrefetch(apiKey: string, excludeTopic: string) {
  if (isPrefetchingVanguard || cachedVanguardTopic) return;
  isPrefetchingVanguard = true;
  fetchVanguardTopicFromApi(apiKey, excludeTopic)
    .then((res) => {
      cachedVanguardTopic = res;
    })
    .catch(() => {
      // 先読み失敗時は無視
    })
    .finally(() => {
      isPrefetchingVanguard = false;
    });
}

// ヴァンガードオンリーAIお題生成（キャッシュがあれば即返却＆裏で次を先読み）
export async function generateVanguardTopic(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult> {
  if (cachedVanguardTopic && cachedVanguardTopic.topic !== excludeTopic) {
    const hit = cachedVanguardTopic;
    cachedVanguardTopic = null;
    triggerVanguardPrefetch(apiKey, hit.topic);
    return hit;
  }

  cachedVanguardTopic = null;
  const result = await fetchVanguardTopicFromApi(apiKey, excludeTopic);
  triggerVanguardPrefetch(apiKey, result.topic);
  return result;
}