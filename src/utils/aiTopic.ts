const VANGUARD_HISTORY_KEY = 'vg_topic_history_v1';
const MAX_HISTORY_COUNT = 25;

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

// 16種類の質問切り込みパターン（毎回異なる角度の質問を作るため）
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

// そのAPIキーで利用可能なFlash系モデルを自動取得するヘルパー
async function discoverAvailableFlashModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey
      )}`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const models = (data?.models || []) as Array<{
      name?: string;
      supportedGenerationMethods?: string[];
    }>;

    return models
      .filter(
        (m) =>
          m.name &&
          m.supportedGenerationMethods?.includes('generateContent') &&
          m.name.toLowerCase().includes('flash')
      )
      .map((m) => m.name!.replace(/^models\//, ''));
  } catch {
    return [];
  }
}

async function callGeminiJson(
  apiKey: string,
  prompt: string
): Promise<Record<string, string>> {
  // まず 3.5-flash を優先し、ダメなら自動取得した有効モデルへフォールバック
  const initialCandidates = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3-flash-preview',
    'gemini-3-flash',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ];

  let lastError = 'API呼び出しに失敗しました';

  const tryGenerate = async (model: string) => {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 1.0,
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      lastError = `API Error (${response.status}): ${errText}`;
      // 404（モデル名不一致）または400の一部は別モデルへフォールバック
      if (response.status === 404) {
        return null;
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
  };

  for (const model of initialCandidates) {
    const result = await tryGenerate(model);
    if (result) return result;
  }

  // 全候補が404だった場合、APIキーが持つ実際の有効モデル一覧を自動取得して再試行
  const discovered = await discoverAvailableFlashModels(apiKey);
  for (const model of discovered) {
    if (initialCandidates.includes(model)) continue;
    const result = await tryGenerate(model);
    if (result) return result;
  }

  throw new Error(lastError);
}

// 通常のAIお題生成
export async function generateTrendTopic(
  apiKey: string,
  excludeTopic = ''
): Promise<{ topic: string; trendUsed: string }> {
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

  const prompt = `あなたはパーティーゲーム「全員一致ゲーム」の出題AIです。
プレイヤー全員が「せーの！」でフリップに答えを書いて一致を目指す、盛り上がるお題を1つだけ作成してください。

【今回のジャンル】
${genre}

【ルール】
- 必ず「〜といえば？」で終わる短い疑問文（15〜32文字程度）にすること。
- 答えが1通りに絞られすぎず、かといってバラバラになりすぎない絶妙なラインにすること。
- 除外お題: 「${excludeTopic}」とは別のお題にすること。
- 出力は必ず以下のJSON形式のみとし、余計な文章は一切含めないこと。
{"topic": "お題の文章", "trendUsed": "${genre}"}`;

  const parsed = await callGeminiJson(apiKey, prompt);
  return {
    topic: parsed.topic || 'おにぎりの定番の具といえば？',
    trendUsed: parsed.trendUsed || genre,
  };
}

// ヴァンガードオンリーAIお題生成（28切り口 × 16質問パターン × 履歴除外）
export async function generateVanguardTopic(
  apiKey: string,
  excludeTopic = ''
): Promise<{ topic: string; trendUsed: string }> {
  const angle =
    VANGUARD_ANGLES[Math.floor(Math.random() * VANGUARD_ANGLES.length)];
  const pattern =
    QUESTION_PATTERNS[Math.floor(Math.random() * QUESTION_PATTERNS.length)];

  const history = getVanguardHistory();
  const excludeList = Array.from(
    new Set([excludeTopic, ...history].filter(Boolean))
  ).slice(0, MAX_HISTORY_COUNT);

  const excludeText =
    excludeList.length > 0
      ? excludeList.map((t, i) => `${i + 1}. ${t}`).join('\n')
      : 'なし';

  const prompt = `あなたは「カードファイト!! ヴァンガード」ガチ勢＆ファン向けのパーティーゲーム「全員一致ゲーム」の出題AIです。
ヴァンガードプレイヤー同士が「わかる！」「いやこっちだろ！」と盛り上がれるお題を1つだけ作成してください。

【今回のテーマ切り口】
・カテゴリ: ${angle.label}
・詳細範囲: ${angle.detail}

【今回の質問の切り込み方】
・${pattern}

【作成ルール】
1. 必ず「〜といえば？」で終わる日本語の疑問文（15〜38文字程度）にすること。
2. 王道ネタだけでなく、ヴァンガード好きならニヤリとするコア・マイナー寄りの切り口や具体的なシチュエーションも積極的に歓迎します（ただし答えが存在しない架空の前提はNG）。
3. プレイヤーがフリップに具体的な「カード名・キャラ名・クラン/国家名・能力名・用語・シチュエーション」を1つ書ける質問にすること。
4. 以下の「過去に出題済みのお題リスト」と内容や質問パターンが被らない、全く新しい切り口のお題にすること。

【過去に出題済みのお題リスト（重複禁止）】
${excludeText}

【出力形式】
必ず以下のJSON形式のみを出力し、マークダウン記号や解説文は一切付けないこと。
{"topic": "生成したお題の文章", "trendUsed": "VG・${angle.label}"}`;

  const parsed = await callGeminiJson(apiKey, prompt);
  const generatedTopic =
    parsed.topic || 'ロイヤルパラディンの代表的なグレード3といえば？';

  saveVanguardHistory(generatedTopic);

  return {
    topic: generatedTopic,
    trendUsed: parsed.trendUsed || `VG・${angle.label}`,
  };
}