const VANGUARD_HISTORY_KEY = 'vg_topic_history_v1';
const MAX_HISTORY_COUNT = 30;
const BATCH_SIZE = 12; // 1回のAPI呼び出しで一括生成する問題数
const REFILL_THRESHOLD = 3; // 残りストックがこの数以下になったら裏で自動補充

type TopicResult = { topic: string; trendUsed: string };

// メモリ上のストックプール（即出し用）
let normalPool: TopicResult[] = [];
let isFetchingNormal = false;

let vanguardPool: TopicResult[] = [];
let isFetchingVanguard = false;

function getVanguardHistory(): string[] {
  try {
    const raw = localStorage.getItem(VANGUARD_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveVanguardHistoryBatch(newTopics: string[]): void {
  try {
    const current = getVanguardHistory();
    const merged = Array.from(new Set([...newTopics, ...current])).slice(
      0,
      MAX_HISTORY_COUNT
    );
    localStorage.setItem(VANGUARD_HISTORY_KEY, JSON.stringify(merged));
  } catch {
    // ストレージ制限時は無視
  }
}

// 28種類の細分化された切り口
const VANGUARD_ANGLES: { label: string; detail: string }[] = [
  { label: '無印〜G期アニメキャラ', detail: '無印〜Gシリーズの登場人物（メイン・サブ・敵役）' },
  { label: 'overDress〜Divinezキャラ', detail: 'overDress・will+Dress・Divinezの登場人物（運命者・宿命者使い手等）' },
  { label: '初期〜G期の象徴ユニット', detail: '無印〜G期の代表的なG3・Gユニット・エースカード' },
  { label: 'Dシリーズ・運命者/宿命者', detail: 'Dシリーズのライドライン主軸・邂逅・運命者・宿命者' },
  { label: '完全ガード・守護者', detail: '歴代の完全ガード（守護者）ユニットや特殊な守護者' },
  { label: 'トリガーユニット', detail: '★・治・引・醒・超トリガーのイラストや思い出' },
  { label: '24クランの個性', detail: '旧24クラン（ロイパラ、かげろう、オラクル、スパイク、バミューダ△等）' },
  { label: '6大国家の個性', detail: 'ドラゴンエンパイア、ダークステイツ、ブラントゲート、ケテル、ストイケイア、リリカル' },
  { label: '歴代キーワード能力', detail: 'LB4、双闘、超越、GB、ギフト、オーバードレス、ペルソナ、ディヴァインスキル等' },
  { label: '環境を席巻したデッキ', detail: '無印・G・Vスタン・Pスタン・Dスタン歴代環境で暴れたデッキタイプ' },
  { label: 'トラウマ・壊れカード', detail: 'ファイターズルール制限カードや対面して絶望した凶悪カード' },
  { label: '名セリフ・掛け声', detail: 'アニメのライド口上、ファイト中の決めゼリフや迷言' },
  { label: 'アニメOP・ED主題歌', detail: '歴代アニメのOP/ED曲、挿入歌、アーティスト' },
  { label: 'アニメの伝説回・名シーン', detail: '歴代アニメの熱いファイト、衝撃展開、ギャグ・日常回' },
  { label: '種族・イラスト特徴', detail: 'ドラゴン、ヒューマン、エルフ、エンジェル、ワービースト、マーメイド、武器等' },
  { label: '惑星クレイの地域・設定', detail: 'クレイの地理、時代背景、ユニット同士の因縁設定' },
  { label: 'イラストレーター・レアリティ', detail: 'SP、SVR、LSR、DSR、SECなどの高レア・特別イラスト' },
  { label: '序盤〜中盤の優秀サブカード', detail: 'G1・G2の優秀なアタッカー、ブースター、サーチ・CC/SC要員' },
  { label: 'オーダーカード', detail: 'ノーマル・ブリッツ・セットオーダー、レガリスピース' },
  { label: 'ファーストヴァンガード(FV)', detail: '歴代のFV（ういんがる・ぶれいぶ、コンロー、クロノ・ドラン等）' },
  { label: 'コラボ・外部作品参戦', detail: '刀剣乱舞、バンドリ、シャーマンキング、終末のワルキューレ、ぶいすぽっ！等' },
  { label: 'ファイト中の現象・事故', detail: 'Gアシスト、6点ヒール、ダメ落ち、ダブクリ、事故、先3殺意' },
  { label: 'サプライ・周辺グッズ', detail: '公式スリーブ、プレイマット、デッキホルダー、ダメカン、ヴァンガ祭グッズ' },
  { label: 'ショップ大会・大型大会', detail: 'ショップファイト、大ヴァンガ祭、WGP、トリオファイトあるある' },
  { label: 'カード名・漢字・ルビ', detail: '中二病感あふれるカッコいいカード名、難読漢字、技名' },
  { label: 'コミックス・外伝作品', detail: '伊藤彰先生漫画版、みにヴぁん、ターナバウト、YouthQuake等' },
  { label: 'コスト管理・リソース戦術', detail: 'CB、SB、EB、バインド、ドロップ活用などのリソース戦術' },
  { label: 'デッキ構築・調整のこだわり', detail: 'トリガー配分、ピン挿し、レアリティ統一、プロキシ調整等' },
];

// 配列をシャッフルして指定個数取り出すヘルパー
function pickRandomItems<T>(arr: T[], count: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

async function callGeminiBatch(
  apiKey: string,
  prompt: string
): Promise<TopicResult[]> {
  const models = ['gemini-3.5-flash', 'gemini-3.6-flash'];
  let lastError = 'API呼び出しに失敗しました';

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    // トークンを多めに確保しつつ思考オフ（thinkingBudget: 0）で一括高速生成
    let response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 1.05,
          maxOutputTokens: 1200,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });

    if (response.status === 400) {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 1.05,
            maxOutputTokens: 1200,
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

    // JSON配列 [...] を抽出
    const arrayMatch = rawText.match(/\[[\s\S]*\]/);
    if (!arrayMatch) {
      throw new Error('AIの返答から問題リストを解析できませんでした');
    }

    const parsed = JSON.parse(arrayMatch[0]) as TopicResult[];
    return parsed.filter((item) => item && typeof item.topic === 'string' && item.topic.trim());
  }

  throw new Error(lastError);
}

// 通常AIのバッチ生成
async function fetchNormalBatch(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult[]> {
  const prompt = `パーティーゲーム「全員一致ゲーム」のお題を${BATCH_SIZE}個まとめて作成してください。
ジャンルは女性声優・アニメ・カードファイト!!ヴァンガード・ゲーム・一般常識などバラバラに散らすこと。
条件:
- すべて「〜といえば？」で終わる15〜40文字の疑問文。
- 「${excludeTopic}」とは被らないこと。
- 以下のJSON配列のみを出力（解説文禁止）:
[{"topic":"お題1","trendUsed":"ジャンル名"},{"topic":"お題2","trendUsed":"ジャンル名"}]`;

  return await callGeminiBatch(apiKey, prompt);
}

// ヴァンガードAIのバッチ生成（12個の異なる切り口で一括作成）
async function fetchVanguardBatch(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult[]> {
  const selectedAngles = pickRandomItems(VANGUARD_ANGLES, BATCH_SIZE);
  const angleListText = selectedAngles
    .map((a, idx) => `${idx + 1}. VG・${a.label}（${a.detail}）`)
    .join('\n');

  const history = getVanguardHistory();
  const excludeList = Array.from(
    new Set([excludeTopic, ...history].filter(Boolean))
  ).slice(0, MAX_HISTORY_COUNT);

  const excludeText =
    excludeList.length > 0 ? excludeList.join(' / ') : 'なし';

  const prompt = `「カードファイト!! ヴァンガード」の全員一致ゲーム用のお題を、以下の${BATCH_SIZE}個の切り口それぞれについて1問ずつ（計${BATCH_SIZE}問）作成してください。

【今回の${BATCH_SIZE}個の切り口】
${angleListText}

【作成ルール】
- すべて「〜といえば？」で終わる15〜38文字の日本語疑問文にすること。
- 王道からコア・マイナーネタ、具体的なシチュエーションまで切り込み方をバラバラにする（「一番カッコいい〜」「イラストが神な〜」「トラウマな〜」「通好みな〜」「初心者に勧めたい〜」など多様に）。
- プレイヤーがフリップに具体的な「カード名・キャラ名・クラン/国家名・能力名・用語・シチュエーション」を1つ書ける質問にすること。
- 既出リストと重複禁止: [${excludeText}]
- 必ず以下のJSON配列のみを出力（マークダウンや解説文は一切不要）:
[{"topic":"お題1","trendUsed":"VG・切り口名"},{"topic":"お題2","trendUsed":"VG・切り口名"}]`;

  const results = await callGeminiBatch(apiKey, prompt);
  saveVanguardHistoryBatch(results.map((r) => r.topic));
  return results;
}

// 裏側でのバックグラウンド補充（通常AI）
function refillNormalInBackground(apiKey: string, excludeTopic = '') {
  if (!apiKey || isFetchingNormal || normalPool.length > REFILL_THRESHOLD) return;
  isFetchingNormal = true;
  fetchNormalBatch(apiKey, excludeTopic)
    .then((items) => {
      normalPool.push(...items);
    })
    .catch(() => {
      // バックグラウンド補充失敗時は無視
    })
    .finally(() => {
      isFetchingNormal = false;
    });
}

// 裏側でのバックグラウンド補充（ヴァンガードAI）
function refillVanguardInBackground(apiKey: string, excludeTopic = '') {
  if (!apiKey || isFetchingVanguard || vanguardPool.length > REFILL_THRESHOLD) return;
  isFetchingVanguard = true;
  fetchVanguardBatch(apiKey, excludeTopic)
    .then((items) => {
      vanguardPool.push(...items);
    })
    .catch(() => {
      // バックグラウンド補充失敗時は無視
    })
    .finally(() => {
      isFetchingVanguard = false;
    });
}

// ★ ホストが部屋に入った瞬間に呼び出して、1問目から待ち時間ゼロにする事前ウォームアップ
export function warmupTopicPools(apiKey: string): void {
  const cleaned = apiKey.trim();
  if (!cleaned) return;
  refillVanguardInBackground(cleaned);
  refillNormalInBackground(cleaned);
}

// 通常のAIお題取得（プールから即取り出し＋残少なら裏で補充）
export async function generateTrendTopic(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult> {
  while (normalPool.length > 0) {
    const next = normalPool.shift()!;
    if (next.topic !== excludeTopic) {
      refillNormalInBackground(apiKey, next.topic);
      return next;
    }
  }

  const batch = await fetchNormalBatch(apiKey, excludeTopic);
  const first = batch.shift() || {
    topic: 'おにぎりの定番の具といえば？',
    trendUsed: '食べ物・グルメ',
  };
  normalPool.push(...batch);
  return first;
}

// ヴァンガードオンリーAIお題取得（プールから即取り出し＋残少なら裏で補充）
export async function generateVanguardTopic(
  apiKey: string,
  excludeTopic = ''
): Promise<TopicResult> {
  while (vanguardPool.length > 0) {
    const next = vanguardPool.shift()!;
    if (next.topic !== excludeTopic) {
      refillVanguardInBackground(apiKey, next.topic);
      return next;
    }
  }

  const batch = await fetchVanguardBatch(apiKey, excludeTopic);
  const first = batch.shift() || {
    topic: 'ロイヤルパラディンの代表的なグレード3といえば？',
    trendUsed: 'VG・初期〜G期の象徴ユニット',
  };
  vanguardPool.push(...batch);
  return first;
}