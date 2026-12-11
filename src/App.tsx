import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ref,
  onValue,
  set,
  update,
  remove,
  onDisconnect,
  runTransaction,
} from 'firebase/database';

import { db } from './firebase';
import { FlipCanvas } from './components/FlipCanvas';
import { generateTrendTopic, generateVanguardTopic } from './utils/aiTopic';

type AnswerData = {
  name: string;
  image: string;
};

type GamePhase = 'answering' | 'revealed' | 'cleared' | 'mismatch' | 'trio';

type MemberData = {
  name: string;
  joinedAt: number;
};

type RoomData = {
  hostId: string;
  hostName: string;
  topic: string;
  trendHint?: string;
  isSelectingTopic?: boolean;
  phase: GamePhase;
  attempt: number;
  roundId: number;
  answers?: Record<string, AnswerData>;
  members?: Record<string, MemberData>;
};

type DraftTopic = {
  topic: string;
  trendHint: string;
  source: 'preset' | 'ai' | 'vanguard-ai';
};

type SoundKey = 'question' | 'allAnswered' | 'reveal' | 'correct' | 'wrong';

// public/sounds/ 配下に配置する音声ファイルパス
const SOUND_PATHS: Record<SoundKey, string> = {
  question: './sounds/news_title3.mp3', // 出題時：ニュースタイトル表示3
  allAnswered: './sounds/all_answered.mp3', // 全員回答完了時（n/n人回答）
  reveal: './sounds/jan.mp3', // 一斉オープン時：ジャン！
  correct: './sounds/quiz_correct1.mp3', // 全員一致時：クイズ正解1
  wrong: './sounds/quiz_wrong1.mp3', // 不一致時：クイズ不正解1
};

const PRESET_TOPICS = [
  '赤い果物といえば？',
  'おにぎりの定番の具といえば？',
  '学校の給食で好きだったメニューといえば？',
  '夏といえば思い浮かぶものは？',
  '動物園の人気者といえば？',
  'コンビニで買う定番の飲み物といえば？',
  'サンタクロースの服の色といえば？（漢字1文字）',
  '日本の有名な山といえば？',
  '朝ごはんの定番といえば？',
  '運動会の花形競技といえば？',
];

const getPlayerId = () => {
  const params = new URLSearchParams(window.location.search);
  const debugSuffix = params.get('debug');
  const storageKey = debugSuffix ? `player_id_debug_${debugSuffix}` : 'player_id_v1';

  let id = localStorage.getItem(storageKey);
  if (!id) {
    id = 'user_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(storageKey, id);
  }
  return id;
};

const getSavedNickname = () => {
  const params = new URLSearchParams(window.location.search);
  const debugSuffix = params.get('debug');
  const storageKey = debugSuffix ? `player_name_debug_${debugSuffix}` : 'player_name_v1';
  return localStorage.getItem(storageKey) || '';
};

const saveNicknameToStorage = (name: string) => {
  const params = new URLSearchParams(window.location.search);
  const debugSuffix = params.get('debug');
  const storageKey = debugSuffix ? `player_name_debug_${debugSuffix}` : 'player_name_v1';
  localStorage.setItem(storageKey, name);
};

const getInitialRoomId = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('room') || '';
};

function App() {
  const myId = getPlayerId();

  // プレイヤー名
  const [nickname, setNickname] = useState<string>(getSavedNickname);
  const [nameInput, setNameInput] = useState<string>(nickname);
  const [isEditingName, setIsEditingName] = useState<boolean>(!nickname);

  // ルームID管理
  const [roomId, setRoomId] = useState<string>(getInitialRoomId);
  const [roomInput, setRoomInput] = useState<string>(roomId);

  // 参加者リストの開閉状態
  const [showMemberList, setShowMemberList] = useState<boolean>(false);

  // ホスト不在検知時の自動引き継ぎ待機状態
  const [isMigratingHost, setIsMigratingHost] = useState<boolean>(false);

  // 効果音 ON / OFF 状態（ブラウザに保存）
  const [isSoundEnabled, setIsSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('game_sound_enabled');
    return saved === null ? true : saved === 'true';
  });

  // 音声インスタンス保持用 & 初回ロード誤爆防止用 ref
  const audioMapRef = useRef<Partial<Record<SoundKey, HTMLAudioElement>>>({});
  const prevSyncStateRef = useRef<{
    initialized: boolean;
    phase: GamePhase;
    roundId: number;
    isSelecting: boolean;
    allAnswered: boolean;
  }>({
    initialized: false,
    phase: 'answering',
    roundId: 1,
    isSelecting: true,
    allAnswered: false,
  });

  // Firebaseから同期される部屋のデータ
  const [roomData, setRoomData] = useState<RoomData>({
    hostId: '',
    hostName: '',
    topic: PRESET_TOPICS[0],
    trendHint: '',
    isSelectingTopic: true,
    phase: 'answering',
    attempt: 1,
    roundId: 1,
    answers: {},
    members: {},
  });

  // ホスト専用：出題前のお題候補プレビュー
  const [draftTopic, setDraftTopic] = useState<DraftTopic | null>(null);

  const [customTopicInput, setCustomTopicInput] = useState<string>('');
  const [isEditingTopic, setIsEditingTopic] = useState<boolean>(false);

  // AIお題生成用の状態
  const [geminiKey, setGeminiKey] = useState<string>(
    () => (localStorage.getItem('gemini_api_key') || '').trim()
  );
  const [isEditingApiKey, setIsEditingApiKey] = useState<boolean>(false);
  const [apiKeyInput, setApiKeyInput] = useState<string>(geminiKey);
  const [isGeneratingTopic, setIsGeneratingTopic] = useState<boolean>(false);
  const [pendingAiMode, setPendingAiMode] = useState<'ai' | 'vanguard-ai'>('ai');

  // 効果音再生関数
  const playSound = useCallback(
    (key: SoundKey) => {
      if (!isSoundEnabled) return;
      try {
        let audio = audioMapRef.current[key];
        if (!audio) {
          audio = new Audio(SOUND_PATHS[key]);
          audio.preload = 'auto';
          audioMapRef.current[key] = audio;
        }
        audio.currentTime = 0;
        audio.play().catch(() => {
          // ブラウザの自動再生ポリシーでブロックされた場合は無視
        });
      } catch {
        // 音声読み込み失敗時は無視
      }
    },
    [isSoundEnabled]
  );

  // 効果音 ON / OFF 切り替え
  const handleToggleSound = () => {
    setIsSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('game_sound_enabled', String(next));
      if (!next) {
        Object.values(audioMapRef.current).forEach((audio) => {
          if (audio) {
            audio.pause();
            audio.currentTime = 0;
          }
        });
      }
      return next;
    });
  };

  // 1. Firebase Realtime Database の部屋データ監視
  useEffect(() => {
    if (!roomId || !nickname || isEditingName) return;

    prevSyncStateRef.current.initialized = false;

    const roomRef = ref(db, `rooms/${roomId}`);
    const unsubscribe = onValue(roomRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const currentMembers = data.members || {};
        const activeMemberIds = Object.keys(currentMembers);
        const othersPresent = activeMemberIds.filter((id) => id !== myId);

        if (othersPresent.length === 0 && data.hostId !== myId) {
          set(roomRef, {
            hostId: myId,
            hostName: nickname,
            topic: PRESET_TOPICS[0],
            trendHint: '',
            isSelectingTopic: true,
            phase: 'answering',
            attempt: 1,
            roundId: 1,
            members: {
              [myId]: {
                name: nickname,
                joinedAt: Date.now(),
              },
            },
          });
          return;
        }

        setRoomData({
          hostId: data.hostId || '',
          hostName: data.hostName || 'ホスト',
          topic: data.topic || PRESET_TOPICS[0],
          trendHint: data.trendHint || '',
          isSelectingTopic: Boolean(data.isSelectingTopic),
          phase: data.phase || 'answering',
          attempt: data.attempt || 1,
          roundId: data.roundId || 1,
          answers: data.answers || {},
          members: currentMembers,
        });
      } else {
        set(roomRef, {
          hostId: myId,
          hostName: nickname,
          topic: PRESET_TOPICS[0],
          trendHint: '',
          isSelectingTopic: true,
          phase: 'answering',
          attempt: 1,
          roundId: 1,
          members: {
            [myId]: {
              name: nickname,
              joinedAt: Date.now(),
            },
          },
        });
      }
    });

    return () => unsubscribe();
  }, [roomId, nickname, myId, isEditingName]);

  // 2. リアルタイム入退室（プレゼンス）管理
  useEffect(() => {
    if (!roomId || !nickname || isEditingName) return;

    const myMemberRef = ref(db, `rooms/${roomId}/members/${myId}`);
    const connectedRef = ref(db, '.info/connected');

    const unsubscribe = onValue(connectedRef, (snap) => {
      if (snap.val() === true) {
        onDisconnect(myMemberRef).remove();
        set(myMemberRef, {
          name: nickname,
          joinedAt: Date.now(),
        });
      }
    });

    return () => {
      unsubscribe();
      remove(myMemberRef);
    };
  }, [roomId, nickname, myId, isEditingName]);

  const isHost = roomData.hostId === myId;
  const answers = roomData.answers || {};
  const members = roomData.members || {};
  const memberEntries = Object.entries(members).sort(
    ([, a], [, b]) => (a.joinedAt || 0) - (b.joinedAt || 0)
  );
  const memberCount = memberEntries.length;
  const isMyLocked = Boolean(answers[myId]);
  const answerCount = Object.keys(answers).length;

  // 3. ゲーム進行イベント（出題・全員回答完了・一斉オープン・全員一致・不一致）に応じた効果音再生
  useEffect(() => {
    if (!roomId || !nickname || isEditingName) return;

    const currentSelecting = Boolean(roomData.isSelectingTopic);
    const isAllAnsweredNow =
      roomData.phase === 'answering' &&
      !currentSelecting &&
      memberCount > 0 &&
      answerCount >= memberCount;

    const prev = prevSyncStateRef.current;

    // 初回データ受信時は状態を記録するだけで音は鳴らさない
    if (!prev.initialized) {
      prevSyncStateRef.current = {
        initialized: true,
        phase: roomData.phase,
        roundId: roomData.roundId,
        isSelecting: currentSelecting,
        allAnswered: isAllAnsweredNow,
      };
      return;
    }

    // ① 出題時（新しいラウンドが確定して回答フェーズに入った瞬間）
    const isNewRoundStarted =
      roomData.phase === 'answering' &&
      !currentSelecting &&
      (prev.roundId !== roomData.roundId || prev.isSelecting);

    if (isNewRoundStarted) {
      playSound('question');
    } else if (isAllAnsweredNow && !prev.allAnswered) {
      // ② 全員の回答が揃った瞬間（n/n人回答）
      playSound('allAnswered');
    } else if (prev.phase !== roomData.phase) {
      // ③ フェーズ遷移時の効果音
      if (roomData.phase === 'revealed') {
        playSound('reveal'); // 一斉オープン時：ジャン！
      } else if (roomData.phase === 'cleared') {
        playSound('correct'); // 全員一致時：クイズ正解1
      } else if (roomData.phase === 'mismatch') {
        playSound('wrong'); // 不一致時：クイズ不正解1
      }
    }

    prevSyncStateRef.current = {
      initialized: true,
      phase: roomData.phase,
      roundId: roomData.roundId,
      isSelecting: currentSelecting,
      allAnswered: isAllAnsweredNow,
    };
  }, [
    roomId,
    nickname,
    isEditingName,
    roomData.phase,
    roomData.roundId,
    roomData.isSelectingTopic,
    memberCount,
    answerCount,
    playSound,
  ]);

  // ホスト離脱時の「5秒猶予付き自動引き継ぎ」
  useEffect(() => {
    if (!roomId || !nickname || isEditingName) return;
    if (!roomData.hostId || memberEntries.length === 0) return;

    const isCurrentHostPresent = Boolean(members[roomData.hostId]);
    if (isCurrentHostPresent) {
      setIsMigratingHost(false);
      return;
    }

    if (roomData.hostId === myId) return;

    const [nextHostId, nextHostInfo] = memberEntries[0];
    setIsMigratingHost(true);

    const timer = setTimeout(() => {
      if (nextHostId === myId) {
        const roomRef = ref(db, `rooms/${roomId}`);
        runTransaction(roomRef, (currentRoom) => {
          if (!currentRoom) return currentRoom;
          if (currentRoom.members && currentRoom.members[currentRoom.hostId]) {
            return;
          }
          return {
            ...currentRoom,
            hostId: myId,
            hostName: nextHostInfo?.name || nickname,
          };
        }).finally(() => {
          setIsMigratingHost(false);
        });
      }
    }, 5000);

    return () => {
      clearTimeout(timer);
    };
  }, [roomId, nickname, isEditingName, roomData.hostId, members, memberEntries, myId]);

  const joinRoom = (targetRoom: string) => {
    const cleaned = targetRoom.trim();
    if (!cleaned) return alert('合言葉（ルームID）を入力してください！');
    setRoomId(cleaned);
    const url = new URL(window.location.href);
    url.searchParams.set('room', cleaned);
    window.history.replaceState({}, '', url.toString());
  };

  const handleCreateRandomRoom = () => {
    const randomCode = Math.floor(1000 + Math.random() * 9000).toString();
    setRoomInput(randomCode);
  };

  const handleConfirmEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) return alert('ニックネームを入力してください！');

    const prevRoomId = roomId;
    const nextRoomId = roomInput.trim();
    if (!nextRoomId) return alert('部屋の合言葉を入力してください！');

    if (prevRoomId && prevRoomId !== nextRoomId) {
      remove(ref(db, `rooms/${prevRoomId}/members/${myId}`));
    }

    setNickname(trimmedName);
    saveNicknameToStorage(trimmedName);
    setIsEditingName(false);
    setShowMemberList(false);

    if (nextRoomId !== prevRoomId) {
      joinRoom(nextRoomId);
    } else if (roomId) {
      if (answers[myId]) {
        update(ref(db, `rooms/${roomId}/answers/${myId}`), { name: trimmedName });
      }
      if (isHost) {
        update(ref(db, `rooms/${roomId}`), { hostName: trimmedName });
      }
    }
  };

  const handleCopyInviteUrl = () => {
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.delete('debug');
    navigator.clipboard.writeText(shareUrl.toString());
    alert(`招待URLをコピーしました！\n友達に送ると同じ部屋（${roomId}）に参加者として入れます。`);
  };

  const handleOpenDebugGuestTab = () => {
    const debugUrl = new URL(window.location.href);
    debugUrl.searchParams.set('debug', String(Math.floor(10 + Math.random() * 90)));
    window.open(debugUrl.toString(), '_blank');
  };

  const handleTransferHost = (targetUid: string, targetName: string) => {
    if (!roomId || !isHost || targetUid === myId) return;
    if (window.confirm(`「${targetName}」さんにホスト（進行役）を渡しますか？`)) {
      setDraftTopic(null);
      setIsEditingTopic(false);
      update(ref(db, `rooms/${roomId}`), {
        hostId: targetUid,
        hostName: targetName,
      });
    }
  };

  const handleTakeOverHost = () => {
    if (!roomId) return;
    if (window.confirm('この部屋のホスト（進行役）を引き継ぎますか？')) {
      update(ref(db, `rooms/${roomId}`), {
        hostId: myId,
        hostName: nickname,
      });
    }
  };

  // --- ホスト専用のゲーム操作書き込み ---
  const setSelectingState = (selecting: boolean) => {
    if (!roomId || !isHost) return;
    update(ref(db, `rooms/${roomId}`), { isSelectingTopic: selecting });
  };

  const startNewRoundInDb = (nextTopic: string, nextAttempt: number, trendHint = '') => {
    if (!roomId || !isHost) return;
    update(ref(db, `rooms/${roomId}`), {
      topic: nextTopic,
      trendHint,
      isSelectingTopic: false,
      phase: 'answering',
      attempt: nextAttempt,
      roundId: (roomData.roundId || 1) + 1,
      answers: null,
    });
    setDraftTopic(null);
  };

  const handleRollPresetTopic = () => {
    if (!isHost) return;
    setSelectingState(true);
    const currentExclude = draftTopic?.topic || roomData.topic;
    const candidates = PRESET_TOPICS.filter((t) => t !== currentExclude);
    const next = candidates[Math.floor(Math.random() * candidates.length)];
    setDraftTopic({
      topic: next,
      trendHint: '定番プリセット',
      source: 'preset',
    });
    setIsEditingTopic(false);
    setIsEditingApiKey(false);
  };

  const executeAiTopicGeneration = async (
    mode: 'ai' | 'vanguard-ai',
    keyToUse: string
  ) => {
    const cleanedKey = keyToUse.trim();
    if (!cleanedKey) {
      setPendingAiMode(mode);
      setIsEditingApiKey(true);
      setIsEditingTopic(false);
      return;
    }

    setSelectingState(true);
    setIsGeneratingTopic(true);
    setIsEditingTopic(false);
    setIsEditingApiKey(false);

    try {
      const currentExclude = draftTopic?.topic || roomData.topic;
      const generator =
        mode === 'vanguard-ai' ? generateVanguardTopic : generateTrendTopic;
      const { topic: aiTopic, trendUsed } = await generator(
        cleanedKey,
        currentExclude
      );

      setDraftTopic({
        topic: aiTopic,
        trendHint: trendUsed,
        source: mode,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'エラーが発生しました';
      alert(
        `AIお題生成に失敗しました：\n${msg}\n\nAPIキーが正しいか確認して再入力してください。`
      );
      setPendingAiMode(mode);
      setApiKeyInput(cleanedKey);
      setIsEditingApiKey(true);
    } finally {
      setIsGeneratingTopic(false);
    }
  };

  const handleRollAiTopic = () => {
    if (!isHost || isGeneratingTopic) return;
    executeAiTopicGeneration('ai', geminiKey);
  };

  const handleRollVanguardAiTopic = () => {
    if (!isHost || isGeneratingTopic) return;
    executeAiTopicGeneration('vanguard-ai', geminiKey);
  };

  const handleCancelDraft = () => {
    setDraftTopic(null);
    if (roomData.phase === 'answering') {
      setSelectingState(false);
    }
  };

  const handleConfirmDraftTopic = () => {
    if (!draftTopic || !isHost) return;
    const hintToSave =
      draftTopic.source === 'ai' || draftTopic.source === 'vanguard-ai'
        ? draftTopic.trendHint
        : '';
    const nextAttempt =
      roomData.phase === 'cleared' || roomData.phase === 'trio'
        ? 1
        : roomData.phase === 'mismatch'
        ? roomData.attempt + 1
        : roomData.attempt;

    startNewRoundInDb(draftTopic.topic, nextAttempt, hintToSave);
  };

  const handleReplaySameTopic = () => {
    if (!isHost) return;
    const nextAttempt =
      roomData.phase === 'mismatch' ? roomData.attempt + 1 : roomData.attempt;
    startNewRoundInDb(roomData.topic, nextAttempt, roomData.trendHint || '');
  };

  const handleSetCustomTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHost) return;
    const trimmed = customTopicInput.trim();
    if (!trimmed) return;
    const nextAttempt =
      roomData.phase === 'cleared' || roomData.phase === 'trio'
        ? 1
        : roomData.phase === 'mismatch'
        ? roomData.attempt + 1
        : roomData.attempt;

    startNewRoundInDb(trimmed, nextAttempt, '');
    setCustomTopicInput('');
    setIsEditingTopic(false);
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      alert('APIキーを入力してください');
      return;
    }
    localStorage.setItem('gemini_api_key', trimmed);
    setGeminiKey(trimmed);
    setIsEditingApiKey(false);
    executeAiTopicGeneration(pendingAiMode, trimmed);
  };

  const handleReveal = () => {
    if (!isHost) return;
    if (answerCount === 0) return alert('まだ誰も回答をロックしていません！');
    update(ref(db, `rooms/${roomId}`), { phase: 'revealed' });
  };

  const handleJudgeMatch = () => {
    if (!isHost) return;
    update(ref(db, `rooms/${roomId}`), {
      phase: 'cleared',
      isSelectingTopic: true,
    });
    setDraftTopic(null);
  };

  const handleJudgeMismatch = () => {
    if (!isHost) return;
    update(ref(db, `rooms/${roomId}`), {
      phase: 'mismatch',
      isSelectingTopic: true,
    });
    setDraftTopic(null);
  };

  const handleJudgeTrio = () => {
    if (!isHost) return;
    update(ref(db, `rooms/${roomId}`), {
      phase: 'trio',
      isSelectingTopic: true,
    });
    setDraftTopic(null);
  };

  // --- 全員（ホスト＆参加者）の回答操作 ---
  const handleSaveAnswer = (imageDataUrl: string) => {
    if (!roomId) return;
    set(ref(db, `rooms/${roomId}/answers/${myId}`), {
      name: nickname,
      image: imageDataUrl,
    });
  };

  const handleUnlock = () => {
    if (!roomId) return;
    remove(ref(db, `rooms/${roomId}/answers/${myId}`));
  };

  const showLobby = isEditingName || !roomId;
  const isSelecting = Boolean(roomData.isSelectingTopic);
  const isResultPhase =
    roomData.phase === 'cleared' ||
    roomData.phase === 'mismatch' ||
    roomData.phase === 'trio';
  const isInitialSelectingForGuest =
    !isHost && roomData.phase === 'answering' && isSelecting;

  // 1. ロビー画面
  if (showLobby) {
    return (
      <div className="game-layout">
        <div
          className="lobby-panel"
          style={{
            textAlign: 'center',
            backgroundColor: 'rgba(255, 255, 255, 0)',
            backdropFilter: 'blur(0.5rem)',
            borderRadius: '1.25rem',
            boxShadow: '0 0.625rem 1.5625rem rgba(0,0,0,0.08)',
            border: '0.0625rem solid #e2e8f0',
          }}
        >
          <div style={{ fontSize: '2.25rem', marginBottom: '0.5rem' }}>✍️</div>
          <h2 style={{ color: '#35281f', margin: '0 0 0.5rem', fontSize: '1.375rem' }}>全員一致ゲーム</h2>
          <p style={{ color: '#333333', fontSize: '0.875rem', margin: '0 0 1.25rem' }}>
            {roomInput
              ? `部屋「${roomInput}」に入室します`
              : '部屋を作るか、合言葉を入力して参加しよう'}
          </p>

          <form onSubmit={handleConfirmEntry} style={{ textAlign: 'left' }}>
            <label style={{ fontSize: '0.8125rem', fontWeight: 'bold', color: '#334155' }}>
              ニックネーム
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="例：たろう"
              maxLength={12}
              autoFocus
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.75rem',
                fontSize: '1rem',
                border: '0.125rem solid #cbd5e1',
                borderRadius: '0.625rem',
                marginTop: '0.25rem',
                marginBottom: '1rem',
              }}
            />

            <label style={{ fontSize: '0.8125rem', fontWeight: 'bold', color: '#334155' }}>
              部屋の合言葉
            </label>
            <div className="form-row" style={{ gap: '0.5rem', marginTop: '0.25rem', marginBottom: '1.25rem' }}>
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="例：1234"
                maxLength={16}
                style={{
                  padding: '0.75rem',
                  fontSize: '1rem',
                  border: '0.125rem solid #cbd5e1',
                  borderRadius: '0.625rem',
                }}
              />
              <button
                type="button"
                onClick={handleCreateRandomRoom}
                style={{
                  padding: '0.625rem 0.75rem',
                  fontSize: '0.75rem',
                  fontWeight: 'bold',
                  backgroundColor: '#f1f5f9',
                  color: '#334155',
                  border: '0.0625rem solid #cbd5e1',
                  borderRadius: '0.625rem',
                  cursor: 'pointer',
                }}
              >
                ランダム番号
              </button>
            </div>

            <button
              type="submit"
              style={{
                width: '100%',
                padding: '0.875rem',
                fontSize: '1rem',
                backgroundColor: '#2563eb',
                color: '#fff',
                border: 'none',
                borderRadius: '0.75rem',
                fontWeight: 'bold',
                boxShadow: '0 0.25rem 0.75rem rgba(37, 99, 235, 0.3)',
                cursor: 'pointer',
              }}
            >
              部屋に入る
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 2. ゲーム本編
  return (
    <div className="game-layout">
      {/* 禍々しい虹色アニメーション定義 */}
      <style>{`
        @keyframes ominousRainbowFlow {
          0% {
            background-position: 0% 50%;
            filter: hue-rotate(0deg) saturate(1.4) contrast(1.15);
          }
          50% {
            background-position: 100% 50%;
            filter: hue-rotate(180deg) saturate(1.8) contrast(1.25);
          }
          100% {
            background-position: 0% 50%;
            filter: hue-rotate(360deg) saturate(1.4) contrast(1.15);
          }
        }
        @keyframes ominousPulseShadow {
          0%, 100% {
            box-shadow: 0 0 1.375rem rgba(220, 38, 38, 0.65), inset 0 0 1.125rem rgba(88, 28, 135, 0.65);
          }
          33% {
            box-shadow: 0 0 1.75rem rgba(124, 58, 237, 0.8), inset 0 0 1.375rem rgba(16, 185, 129, 0.55);
          }
          66% {
            box-shadow: 0 0 1.625rem rgba(234, 179, 8, 0.75), inset 0 0 1.25rem rgba(190, 24, 93, 0.65);
          }
        }
        .ominous-rainbow-bg {
          background: linear-gradient(
            125deg,
            #2e0219,
            #991b1b,
            #9a3412,
            #3f6212,
            #065f46,
            #1e3a8a,
            #581c87,
            #111827,
            #881337
          );
          background-size: 400% 400%;
          animation: ominousRainbowFlow 3.5s ease-in-out infinite, ominousPulseShadow 2.2s ease-in-out infinite;
        }
        .ominous-rainbow-card {
          background: linear-gradient(
            135deg,
            #450a0a,
            #4c1d95,
            #064e3b,
            #78350f,
            #1e1b4b
          );
          background-size: 300% 300%;
          animation: ominousRainbowFlow 2.8s linear infinite;
        }
      `}</style>

      {/* ホスト離脱時の自動引き継ぎ中バナー */}
      {isMigratingHost && !isHost && (
        <div
          style={{
            backgroundColor: '#fef3c7',
            border: '0.0625rem solid #f59e0b',
            color: '#92400e',
            padding: '0.5rem 0.875rem',
            borderRadius: '0.625rem',
            fontSize: '0.75rem',
            fontWeight: 'bold',
            textAlign: 'center',
            marginBottom: '0.75rem',
          }}
        >
          ⏳ ホストの接続が切れました。5秒以内に戻らない場合、自動で次のホストへ引き継がれます...
        </div>
      )}

      {/* トップバー */}
      <header
        style={{
          position: 'relative',
          backgroundColor: 'rgba(255, 255, 255, 0.9)',
          backdropFilter: 'blur(0.375rem)',
          padding: '0.625rem 1rem',
          borderRadius: '0.75rem',
          marginBottom: '1rem',
          boxShadow: '0 0.125rem 0.5rem rgba(0,0,0,0.04)',
          border: '0.0625rem solid #e2e8f0',
          fontSize: '0.8125rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isHost ? (
              <span
                style={{
                  backgroundColor: '#fef3c7',
                  color: '#b45309',
                  border: '0.0625rem solid #f59e0b',
                  padding: '0.125rem 0.5rem',
                  borderRadius: '0.375rem',
                  fontWeight: 'bold',
                  fontSize: '0.75rem',
                }}
              >
                👑 ホスト
              </span>
            ) : (
              <span
                style={{
                  backgroundColor: '#f1f5f9',
                  color: '#475569',
                  border: '0.0625rem solid #cbd5e1',
                  padding: '0.125rem 0.5rem',
                  borderRadius: '0.375rem',
                  fontWeight: 'bold',
                  fontSize: '0.75rem',
                }}
              >
                🙋 参加者
              </span>
            )}

            <span>
              <strong>{nickname}</strong>
            </span>

            <span
              style={{
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                padding: '0.125rem 0.5rem',
                borderRadius: '0.375rem',
                fontWeight: 'bold',
              }}
            >
              部屋：{roomId}
            </span>

            <button
              type="button"
              onClick={() => setShowMemberList((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                backgroundColor: showMemberList ? '#dcfce7' : '#f0fdf4',
                color: '#15803d',
                border: '0.0625rem solid #86efac',
                padding: '0.1875rem 0.625rem',
                borderRadius: '62.4375rem',
                fontWeight: 'bold',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              <span>👥 {memberCount}人参加中</span>
              <span style={{ fontSize: '0.625rem' }}>{showMemberList ? '▲' : '▼'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
            {/* 効果音 ON / OFF ボタン */}
            <button
              type="button"
              onClick={handleToggleSound}
              style={{
                padding: '0.3125rem 0.625rem',
                fontSize: '0.75rem',
                fontWeight: 'bold',
                color: isSoundEnabled ? '#047857' : '#64748b',
                backgroundColor: isSoundEnabled ? '#ecfdf5' : '#f1f5f9',
                border: isSoundEnabled
                  ? '0.0625rem solid #6ee7b7'
                  : '0.0625rem solid #cbd5e1',
                borderRadius: '0.5rem',
                cursor: 'pointer',
              }}
            >
              {isSoundEnabled ? '🔊 効果音ON' : '🔇 効果音OFF'}
            </button>

            <button
              onClick={handleCopyInviteUrl}
              style={{
                padding: '0.3125rem 0.625rem',
                fontSize: '0.75rem',
                fontWeight: 'bold',
                color: '#2563eb',
                backgroundColor: '#eff6ff',
                border: '0.0625rem solid #bfdbfe',
                borderRadius: '0.5rem',
                cursor: 'pointer',
              }}
            >
              🔗 招待URL
            </button>
            <button
              onClick={() => {
                setNameInput(nickname);
                setRoomInput(roomId);
                setIsEditingName(true);
              }}
              style={{
                padding: '0.3125rem 0.625rem',
                fontSize: '0.75rem',
                fontWeight: 'bold',
                color: '#475569',
                backgroundColor: '#f8fafc',
                border: '0.0625rem solid #cbd5e1',
                borderRadius: '0.5rem',
                cursor: 'pointer',
              }}
            >
              設定
            </button>
          </div>
        </div>

        {/* リアルタイム参加者リスト */}
        {showMemberList && (
          <div
            style={{
              marginTop: '0.625rem',
              paddingTop: '0.625rem',
              borderTop: '0.0625rem solid #e2e8f0',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.375rem',
              }}
            >
              <span style={{ fontSize: '0.6875rem', color: '#64748b', fontWeight: 'bold' }}>
                現在入室中のメンバー（{memberCount}人）
                {isHost && memberCount > 1 && ' ※「👑 渡す」で進行役を交代できます'}
              </span>

              <button
                type="button"
                onClick={handleOpenDebugGuestTab}
                style={{
                  background: 'none',
                  border: '0.0625rem solid #cbd5e1',
                  borderRadius: '0.375rem',
                  padding: '0.125rem 0.5rem',
                  fontSize: '0.625rem',
                  color: '#64748b',
                  cursor: 'pointer',
                }}
              >
                + 別ユーザー(テスト用タブ)を開く
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
              {memberEntries.map(([uid, info]) => {
                const isMemberHost = uid === roomData.hostId;
                const isMe = uid === myId;
                const hasAnswered = Boolean(answers[uid]);

                return (
                  <span
                    key={uid}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3125rem',
                      padding: '0.25rem 0.625rem',
                      borderRadius: '0.5rem',
                      fontSize: '0.75rem',
                      fontWeight: 'bold',
                      backgroundColor: isMemberHost ? '#fef3c7' : '#f8fafc',
                      color: isMemberHost ? '#92400e' : '#334155',
                      border: isMe ? '0.09375rem solid #3b82f6' : '0.0625rem solid #cbd5e1',
                    }}
                  >
                    {isMemberHost && <span>👑</span>}
                    <span>{info.name}</span>
                    {isMe && (
                      <span style={{ fontSize: '0.625rem', color: '#2563eb' }}>（あなた）</span>
                    )}
                    {hasAnswered && (
                      <span title="回答ロック済み" style={{ fontSize: '0.6875rem' }}>
                        🔒
                      </span>
                    )}

                    {isHost && !isMe && (
                      <button
                        type="button"
                        onClick={() => handleTransferHost(uid, info.name)}
                        style={{
                          marginLeft: '0.25rem',
                          padding: '0.125rem 0.375rem',
                          fontSize: '0.625rem',
                          fontWeight: 'bold',
                          backgroundColor: '#fffbeb',
                          color: '#b45309',
                          border: '0.0625rem solid #f59e0b',
                          borderRadius: '0.3125rem',
                          cursor: 'pointer',
                        }}
                      >
                        👑 渡す
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* お題ボード */}
      <section
        style={{
          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
          color: '#fff',
          padding: '1.25rem 1rem',
          borderRadius: '1.125rem',
          textAlign: 'center',
          marginBottom: '1.375rem',
          boxShadow: '0 0.625rem 1.5625rem rgba(15, 23, 42, 0.15)',
        }}
      >
        <span
          style={{
            display: 'inline-block',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            color: '#93c5fd',
            padding: '0.1875rem 0.75rem',
            borderRadius: '62.4375rem',
            fontSize: '0.75rem',
            fontWeight: 'bold',
            marginBottom: '0.5rem',
          }}
        >
          第 {roomData.attempt} 回目の挑戦
        </span>

        <div
          style={{
            minHeight: '3.2em',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0.25rem 0 0.5rem',
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: 'clamp(1.125rem, 0.875rem + 1.3vw, 1.5rem)',
              lineHeight: 1.4,
              color: isInitialSelectingForGuest ? '#94a3b8' : '#ffffff',
            }}
          >
            {isInitialSelectingForGuest ? '（お題出題中...）' : roomData.topic}
          </h1>
        </div>

        <div style={{ minHeight: '1.5rem', marginBottom: '0.5rem' }}>
          {!isInitialSelectingForGuest && roomData.trendHint && (
            <span
              style={{
                fontSize: '0.6875rem',
                backgroundColor: 'rgba(168, 85, 247, 0.25)',
                color: '#e9d5ff',
                border: '0.0625rem solid rgba(192, 132, 252, 0.4)',
                padding: '0.125rem 0.625rem',
                borderRadius: '62.4375rem',
              }}
            >
              🔥 {roomData.trendHint}
            </span>
          )}
        </div>

        {isHost ? (
          <>
            {isSelecting && !draftTopic && (
              <div
                style={{
                  fontSize: '0.75rem',
                  color: '#fde047',
                  fontWeight: 'bold',
                  marginBottom: '0.625rem',
                }}
              >
                {isResultPhase
                  ? '👇 結果発表中！次のお題を抽選して確定すると全員の回答画面へ進みます'
                  : '👇 次のお題を抽選して確定してください（参加者には「お題出題中...」と表示中）'}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                onClick={handleRollPresetTopic}
                style={{
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.75rem',
                  fontWeight: 'bold',
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  color: '#e2e8f0',
                  border: '0.0625rem solid rgba(255,255,255,0.2)',
                  borderRadius: '0.5rem',
                  cursor: 'pointer',
                }}
              >
                🎲 定番候補を引く
              </button>

              <button
                onClick={handleRollAiTopic}
                disabled={isGeneratingTopic}
                style={{
                  padding: '0.5rem 0.875rem',
                  fontSize: '0.75rem',
                  fontWeight: 'bold',
                  background: 'linear-gradient(135deg, #7c3aed 0%, #2563eb 100%)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '0.5rem',
                  cursor: isGeneratingTopic ? 'wait' : 'pointer',
                  boxShadow: '0 0.125rem 0.5rem rgba(124, 58, 237, 0.4)',
                }}
              >
                {isGeneratingTopic ? '⏳ 候補を生成中...' : '✨ AIお題候補を引く'}
              </button>

              <button
                onClick={handleRollVanguardAiTopic}
                disabled={isGeneratingTopic}
                style={{
                  padding: '0.5rem 0.875rem',
                  fontSize: '0.75rem',
                  fontWeight: 'bold',
                  background: 'linear-gradient(135deg, #dc2626 0%, #d97706 100%)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '0.5rem',
                  cursor: isGeneratingTopic ? 'wait' : 'pointer',
                  boxShadow: '0 0.125rem 0.5rem rgba(220, 38, 38, 0.4)',
                }}
              >
                {isGeneratingTopic ? '⏳ 候補を生成中...' : '🃏 ヴァンガードオンリーAIお題候補を引く'}
              </button>

              <button
                onClick={() => {
                  const nextOpen = !isEditingTopic;
                  setIsEditingTopic(nextOpen);
                  setIsEditingApiKey(false);
                  setDraftTopic(null);
                  if (roomData.phase === 'answering') {
                    setSelectingState(nextOpen);
                  }
                }}
                style={{
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.75rem',
                  fontWeight: 'bold',
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  color: '#e2e8f0',
                  border: '0.0625rem solid rgba(255,255,255,0.2)',
                  borderRadius: '0.5rem',
                  cursor: 'pointer',
                }}
              >
                ✏️ 自由入力
              </button>

              {isSelecting && (
                <button
                  onClick={handleReplaySameTopic}
                  style={{
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.75rem',
                    fontWeight: 'bold',
                    backgroundColor: '#0284c7',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '0.5rem',
                    cursor: 'pointer',
                  }}
                >
                  🔁 同じお題で次へ
                </button>
              )}

              <button
                onClick={() => {
                  setApiKeyInput(geminiKey);
                  setIsEditingApiKey(!isEditingApiKey);
                  setIsEditingTopic(false);
                }}
                title="Gemini APIキー設定"
                style={{
                  padding: '0.5rem 0.625rem',
                  fontSize: '0.75rem',
                  backgroundColor: geminiKey
                    ? 'rgba(255,255,255,0.06)'
                    : 'rgba(234, 179, 8, 0.2)',
                  color: geminiKey ? '#94a3b8' : '#fde047',
                  border: '0.0625rem solid rgba(255,255,255,0.15)',
                  borderRadius: '0.5rem',
                  cursor: 'pointer',
                }}
              >
                🔑{!geminiKey && ' APIキー'}
              </button>
            </div>

            {/* ホスト専用：お題候補プレビューカード */}
            {draftTopic && (
              <div
                style={{
                  maxWidth: '32.5rem',
                  margin: '1rem auto 0',
                  padding: '0.875rem 1rem',
                  backgroundColor: 'rgba(30, 41, 59, 0.95)',
                  border:
                    draftTopic.source === 'vanguard-ai'
                      ? '0.125rem solid #f59e0b'
                      : '0.125rem solid #8b5cf6',
                  borderRadius: '0.875rem',
                  boxShadow: '0 0.5rem 1.25rem rgba(0, 0, 0, 0.3)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.375rem',
                    fontSize: '0.6875rem',
                  }}
                >
                  <span
                    style={{
                      color:
                        draftTopic.source === 'vanguard-ai' ? '#fcd34d' : '#c4b5fd',
                      fontWeight: 'bold',
                    }}
                  >
                    {draftTopic.source === 'vanguard-ai'
                      ? '🃏 ヴァンガードお題候補（確定すると全員の回答入力画面に切り替わります）'
                      : '👀 次のお題候補（確定すると全員の回答入力画面に切り替わります）'}
                  </span>
                  <button
                    onClick={handleCancelDraft}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#94a3b8',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                    }}
                  >
                    ✕
                  </button>
                </div>

                <div
                  style={{
                    minHeight: '3.0em',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.0625rem',
                    fontWeight: 'bold',
                    color: '#fff',
                    padding: '0.375rem 0.25rem',
                    lineHeight: 1.4,
                  }}
                >
                  {draftTopic.topic}
                </div>

                {draftTopic.trendHint && (
                  <div style={{ marginBottom: '0.75rem' }}>
                    <span
                      style={{
                        fontSize: '0.6875rem',
                        backgroundColor: 'rgba(168, 85, 247, 0.25)',
                        color: '#e9d5ff',
                        border: '0.0625rem solid rgba(192, 132, 252, 0.4)',
                        padding: '0.125rem 0.625rem',
                        borderRadius: '62.4375rem',
                      }}
                    >
                      🔥 {draftTopic.trendHint}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    onClick={() => {
                      if (draftTopic.source === 'vanguard-ai') {
                        handleRollVanguardAiTopic();
                      } else if (draftTopic.source === 'ai') {
                        handleRollAiTopic();
                      } else {
                        handleRollPresetTopic();
                      }
                    }}
                    disabled={isGeneratingTopic}
                    style={{
                      padding: '0.5rem 0.875rem',
                      fontSize: '0.75rem',
                      fontWeight: 'bold',
                      backgroundColor: '#334155',
                      color: '#e2e8f0',
                      border: '0.0625rem solid #475569',
                      borderRadius: '0.5rem',
                      cursor: isGeneratingTopic ? 'wait' : 'pointer',
                    }}
                  >
                    {isGeneratingTopic
                      ? '⏳ 引き直し中...'
                      : draftTopic.source === 'vanguard-ai'
                      ? '🔄 別のヴァンガード候補を引く'
                      : '🔄 別の候補を引く'}
                  </button>

                  <button
                    onClick={handleConfirmDraftTopic}
                    disabled={isGeneratingTopic}
                    style={{
                      padding: '0.5rem 1.125rem',
                      fontSize: '0.8125rem',
                      fontWeight: 'bold',
                      backgroundColor: '#16a34a',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '0.5rem',
                      boxShadow: '0 0.125rem 0.5rem rgba(22, 163, 74, 0.4)',
                      cursor: 'pointer',
                    }}
                  >
                    ✅ このお題で出題する！
                  </button>
                </div>
              </div>
            )}

            {/* 自由入力フォーム */}
            {isEditingTopic && (
              <form
                onSubmit={handleSetCustomTopic}
                className="form-row"
                style={{
                  gap: '0.5rem',
                  justifyContent: 'center',
                  maxWidth: '28.75rem',
                  margin: '0.875rem auto 0',
                }}
              >
                <input
                  type="text"
                  value={customTopicInput}
                  onChange={(e) => setCustomTopicInput(e.target.value)}
                  placeholder="新しいお題を入力..."
                  style={{
                    padding: '0.5625rem 0.75rem',
                    borderRadius: '0.5rem',
                    border: 'none',
                    fontSize: '0.875rem',
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: '0.5625rem 1rem',
                    backgroundColor: '#3b82f6',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '0.5rem',
                    fontWeight: 'bold',
                    fontSize: '0.8125rem',
                    cursor: 'pointer',
                  }}
                >
                  出題
                </button>
              </form>
            )}

            {/* Gemini APIキー入力フォーム */}
            {isEditingApiKey && (
              <form
                onSubmit={handleSaveApiKey}
                style={{
                  maxWidth: '28.75rem',
                  margin: '0.875rem auto 0',
                  padding: '0.75rem',
                  backgroundColor: 'rgba(15, 23, 42, 0.8)',
                  borderRadius: '0.625rem',
                  border: '0.0625rem solid #334155',
                  textAlign: 'left',
                }}
              >
                <div style={{ fontSize: '0.6875rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                  Google AI Studio の Gemini APIキーを入力（{pendingAiMode === 'vanguard-ai' ? 'ヴァンガードお題' : 'AIお題'}を引きます）
                </div>
                <div className="form-row" style={{ gap: '0.375rem' }}>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="AIzaSy..."
                    style={{
                      padding: '0.5rem 0.625rem',
                      borderRadius: '0.375rem',
                      border: 'none',
                      fontSize: '0.8125rem',
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      padding: '0.5rem 0.875rem',
                      backgroundColor: pendingAiMode === 'vanguard-ai' ? '#d97706' : '#7c3aed',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '0.375rem',
                      fontWeight: 'bold',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    保存して候補を引く
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            {isResultPhase
              ? `👑 ホスト（${roomData.hostName}）が次のお題を抽選中...`
              : isInitialSelectingForGuest
              ? `👑 ホスト（${roomData.hostName}）がお題を選んでいます...`
              : `👑 ホスト（${roomData.hostName}）が出題しています`}
          </div>
        )}
      </section>

      {/* フェーズ1：回答入力エリア */}
      {roomData.phase === 'answering' && (
        <section style={{ marginBottom: '1.75rem' }}>
          {isInitialSelectingForGuest ? (
            <div
              style={{
                width: '100%',
                maxWidth: '40rem',
                margin: '0 auto',
                padding: '3rem 1.25rem',
                textAlign: 'center',
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                borderRadius: '1.125rem',
                border: '0.125rem dashed #cbd5e1',
                color: '#64748b',
                fontSize: '0.875rem',
                fontWeight: 'bold',
              }}
            >
              お題が確定するとフリップが表示されます...
            </div>
          ) : (
            <FlipCanvas
              isLocked={isMyLocked}
              resetTrigger={roomData.roundId}
              onSubmit={handleSaveAnswer}
              onUnlock={handleUnlock}
            />
          )}
        </section>
      )}

      {/* 正解発表バナー（phase === 'cleared'：赤基調） */}
      {roomData.phase === 'cleared' && (
        <section
          style={{
            background: 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
            border: '0.1875rem solid #ef4444',
            borderRadius: '1.125rem',
            padding: '1.5rem 1.25rem',
            textAlign: 'center',
            marginBottom: '1.5rem',
            boxShadow: '0 0.625rem 1.5625rem rgba(239, 68, 68, 0.22)',
          }}
        >
          <div style={{ fontSize: '2.625rem', lineHeight: 1 }}>⭕🎉</div>
          <h2 style={{ color: '#991b1b', margin: '0.5rem 0 0.375rem', fontSize: '1.5rem' }}>
            正解！全員一致おめでとう！！
          </h2>
          <p style={{ color: '#b91c1c', fontWeight: 'bold', margin: '0 0 0.75rem', fontSize: '0.9375rem' }}>
            「{roomData.topic}」を {roomData.attempt} 回目の挑戦でクリア！
          </p>
          <div style={{ fontSize: '0.8125rem', color: '#7f1d1d', fontWeight: 'bold' }}>
            {isHost
              ? '👆 上のお題ボードから次のお題を抽選して「出題する」を押してください'
              : `👑 ホスト（${roomData.hostName}）が次のお題を抽選しています...`}
          </div>
        </section>
      )}

      {/* 不正解発表バナー（phase === 'mismatch'：青基調） */}
      {roomData.phase === 'mismatch' && (
        <section
          style={{
            background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
            border: '0.1875rem solid #3b82f6',
            borderRadius: '1.125rem',
            padding: '1.5rem 1.25rem',
            textAlign: 'center',
            marginBottom: '1.5rem',
            boxShadow: '0 0.625rem 1.5625rem rgba(59, 130, 246, 0.22)',
          }}
        >
          <div style={{ fontSize: '2.625rem', lineHeight: 1 }}>❌💦</div>
          <h2 style={{ color: '#1e40af', margin: '0.5rem 0 0.375rem', fontSize: '1.5rem' }}>
            不正解！全員一致ならず…
          </h2>
          <p style={{ color: '#1d4ed8', fontWeight: 'bold', margin: '0 0 0.75rem', fontSize: '0.9375rem' }}>
            次は第 {roomData.attempt + 1} 回目の挑戦！
          </p>
          <div style={{ fontSize: '0.8125rem', color: '#1e3a8a', fontWeight: 'bold' }}>
            {isHost
              ? '👆 上のお題ボードから次のお題を抽選して「出題する」を押してください'
              : `👑 ホスト（${roomData.hostName}）が次のお題を抽選しています...`}
          </div>
        </section>
      )}

      {/* 隠しボタン[T]結果バナー（phase === 'trio'：禍々しい虹色演出） */}
      {roomData.phase === 'trio' && (
        <section
          className="ominous-rainbow-bg"
          style={{
            border: '0.1875rem solid #f43f5e',
            borderRadius: '1.125rem',
            padding: '1.75rem 1.25rem',
            textAlign: 'center',
            marginBottom: '1.5rem',
            color: '#ffffff',
          }}
        >
          <div style={{ fontSize: '2.75rem', lineHeight: 1, textShadow: '0 0 0.75rem #000' }}>
            🌈👁️🃏
          </div>
          <h2
            style={{
              color: '#fef08a',
              margin: '0.75rem 0 0.625rem',
              fontSize: 'clamp(1.25rem, 0.9375rem + 1.6vw, 1.6875rem)',
              lineHeight: 1.4,
              textShadow: '0 0.125rem 0.625rem rgba(0,0,0,0.95), 0 0 1.25rem rgba(239,68,68,0.9)',
            }}
          >
            おめでとう！新春ヴァンガ祭はこれでトリオに出るよ！
          </h2>
          <div
            style={{
              fontSize: '0.8125rem',
              color: '#f8fafc',
              fontWeight: 'bold',
              textShadow: '0 0.0625rem 0.375rem rgba(0,0,0,0.9)',
            }}
          >
            {isHost
              ? '👆 上のお題ボードから次のお題を抽選して「出題する」を押してください'
              : `👑 ホスト（${roomData.hostName}）が次のお題を抽選しています...`}
          </div>
        </section>
      )}

      {/* みんなのフリップ一覧 */}
      <section
        className={roomData.phase === 'trio' ? 'ominous-rainbow-bg' : undefined}
        style={{
          backgroundColor:
            roomData.phase === 'cleared'
              ? 'rgba(254, 226, 226, 0.85)'
              : roomData.phase === 'mismatch'
              ? 'rgba(219, 234, 254, 0.85)'
              : roomData.phase === 'trio'
              ? undefined
              : 'rgba(255, 255, 255, 0.85)',
          backdropFilter: 'blur(0.5rem)',
          borderRadius: '1.125rem',
          padding: '1.125rem',
          border:
            roomData.phase === 'cleared'
              ? '0.125rem solid #ef4444'
              : roomData.phase === 'mismatch'
              ? '0.125rem solid #3b82f6'
              : roomData.phase === 'trio'
              ? '0.1875rem solid #e879f9'
              : '0.0625rem solid #e2e8f0',
          boxShadow: '0 0.25rem 0.9375rem rgba(0,0,0,0.04)',
          transition: 'background-color 0.3s ease, border-color 0.3s ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: '1rem',
              color: roomData.phase === 'trio' ? '#ffffff' : '#1e293b',
              textShadow: roomData.phase === 'trio' ? '0 0.0625rem 0.375rem rgba(0,0,0,0.9)' : 'none',
            }}
          >
            みんなのフリップ（
            <span style={{ color: roomData.phase === 'trio' ? '#fde047' : '#2563eb' }}>
              {answerCount}
            </span>{' '}
            / {memberCount}人回答）
          </h3>

          {isHost ? (
            <>
              {roomData.phase === 'answering' && !isSelecting && (
                <button
                  onClick={handleReveal}
                  style={{
                    padding: '0.625rem 1.25rem',
                    backgroundColor: '#ef4444',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '0.625rem',
                    fontWeight: 'bold',
                    fontSize: '0.875rem',
                    boxShadow: '0 0.25rem 0.625rem rgba(239, 68, 68, 0.3)',
                    cursor: 'pointer',
                  }}
                >
                  🔥 一斉オープン！
                </button>
              )}

              {roomData.phase === 'revealed' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    onClick={handleJudgeMismatch}
                    style={{
                      padding: '0.625rem 1rem',
                      backgroundColor: '#2563eb',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '0.625rem',
                      fontWeight: 'bold',
                      fontSize: '0.8125rem',
                      boxShadow: '0 0.25rem 0.625rem rgba(37, 99, 235, 0.3)',
                      cursor: 'pointer',
                    }}
                  >
                    ❌ 不一致（青）
                  </button>
                  <button
                    onClick={handleJudgeMatch}
                    style={{
                      padding: '0.625rem 1.125rem',
                      backgroundColor: '#dc2626',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '0.625rem',
                      fontWeight: 'bold',
                      fontSize: '0.8125rem',
                      boxShadow: '0 0.25rem 0.625rem rgba(220, 38, 38, 0.3)',
                      cursor: 'pointer',
                    }}
                  >
                    ⭕ 全員一致！（赤）
                  </button>
                  <button
                    type="button"
                    onClick={handleJudgeTrio}
                    aria-label="T"
                    style={{
                      padding: '0.25rem 0.375rem',
                      backgroundColor: 'transparent',
                      color: 'rgba(148, 163, 184, 0.35)',
                      border: '0.0625rem solid transparent',
                      borderRadius: '0.375rem',
                      fontSize: '0.6875rem',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                  >
                    [T]
                  </button>
                </div>
              )}
            </>
          ) : (
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 'bold',
                color:
                  roomData.phase === 'cleared'
                    ? '#991b1b'
                    : roomData.phase === 'mismatch'
                    ? '#1e40af'
                    : roomData.phase === 'trio'
                    ? '#701a75'
                    : '#64748b',
                backgroundColor: 'rgba(255,255,255,0.85)',
                padding: '0.375rem 0.75rem',
                borderRadius: '0.5rem',
              }}
            >
              {isInitialSelectingForGuest && `🎲 ${roomData.hostName} がお題を選定中...`}
              {!isInitialSelectingForGuest && roomData.phase === 'answering' && `👑 ${roomData.hostName} のオープン待ち...`}
              {roomData.phase === 'revealed' && `👑 ${roomData.hostName} が判定中...`}
              {roomData.phase === 'cleared' && `⭕ 全員一致！（次のお題待ち）`}
              {roomData.phase === 'mismatch' && `❌ 不一致！（次のお題待ち）`}
              {roomData.phase === 'trio' && `🌈 トリオ決定！（次のお題待ち）`}
            </div>
          )}
        </div>

        {answerCount === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '2rem 1rem',
              color: '#94a3b8',
              fontSize: '0.875rem',
              border: '0.125rem dashed #cbd5e1',
              borderRadius: '0.75rem',
            }}
          >
            回答がロックされるとここにフリップが並びます
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 9rem), 1fr))',
              gap: '0.75rem',
            }}
          >
            {Object.entries(answers).map(([uid, data]) => {
              const isRevealedAll =
                roomData.phase === 'revealed' ||
                roomData.phase === 'cleared' ||
                roomData.phase === 'mismatch' ||
                roomData.phase === 'trio';

              return (
                <div
                  key={uid}
                  className={roomData.phase === 'trio' ? 'ominous-rainbow-card' : undefined}
                  style={{
                    border:
                      roomData.phase === 'cleared'
                        ? '0.1875rem solid #ef4444'
                        : roomData.phase === 'mismatch'
                        ? '0.1875rem solid #3b82f6'
                        : roomData.phase === 'trio'
                        ? '0.1875rem solid #fde047'
                        : '0.125rem solid #cbd5e1',
                    borderRadius: '0.75rem',
                    padding: '0.5rem',
                    backgroundColor:
                      roomData.phase === 'cleared'
                        ? '#fef2f2'
                        : roomData.phase === 'mismatch'
                        ? '#eff6ff'
                        : roomData.phase === 'trio'
                        ? undefined
                        : '#ffffff',
                    textAlign: 'center',
                    boxShadow: '0 0.1875rem 0.5rem rgba(0,0,0,0.05)',
                    transition: 'background-color 0.3s ease, border-color 0.3s ease',
                  }}
                >
                  {isRevealedAll ? (
                    <img
                      src={data.image}
                      alt={data.name}
                      style={{
                        width: '100%',
                        aspectRatio: '2 / 1',
                        objectFit: 'contain',
                        display: 'block',
                        backgroundColor: '#ffffff',
                        borderRadius: '0.375rem',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        aspectRatio: '2 / 1',
                        background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '0.375rem',
                        fontWeight: 'bold',
                        fontSize: '0.8125rem',
                        letterSpacing: '0.05em',
                      }}
                    >
                      🔒 回答済み
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      fontWeight: 'bold',
                      marginTop: '0.375rem',
                      color:
                        roomData.phase === 'cleared'
                          ? '#991b1b'
                          : roomData.phase === 'mismatch'
                          ? '#1e40af'
                          : roomData.phase === 'trio'
                          ? '#fef08a'
                          : '#1e293b',
                      textShadow:
                        roomData.phase === 'trio' ? '0 0.0625rem 0.25rem rgba(0,0,0,0.9)' : 'none',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {uid === roomData.hostId ? `👑 ${data.name}` : data.name}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 緊急用：ホストが画面を開いたまま離席した時の手動引き継ぎリンク */}
      {!isHost && (
        <div style={{ textAlign: 'right', marginTop: '0.75rem' }}>
          <button
            onClick={handleTakeOverHost}
            style={{
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              fontSize: '0.6875rem',
              textDecoration: 'none',
              cursor: 'default',
            }}
          >'
          </button>
        </div>
      )}
    </div>
  );
}

export default App;