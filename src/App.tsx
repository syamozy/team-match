import { useState, useEffect } from 'react';
import { ref, onValue, set, update, remove } from 'firebase/database';
import { db } from './firebase';
import { FlipCanvas } from './components/FlipCanvas';

type AnswerData = {
  name: string;
  image: string;
};

type GamePhase = 'answering' | 'revealed' | 'cleared';

type RoomData = {
  hostId: string;
  hostName: string;
  topic: string;
  phase: GamePhase;
  attempt: number;
  roundId: number;
  answers?: Record<string, AnswerData>;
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
  let id = sessionStorage.getItem('player_id');
  if (!id) {
    id = 'user_' + Math.random().toString(36).slice(2, 9);
    sessionStorage.setItem('player_id', id);
  }
  return id;
};

const getInitialRoomId = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('room') || '';
};

function App() {
  const myId = getPlayerId();

  // プレイヤー名
  const [nickname, setNickname] = useState<string>(
    () => sessionStorage.getItem('player_name') || ''
  );
  const [nameInput, setNameInput] = useState<string>(nickname);
  const [isEditingName, setIsEditingName] = useState<boolean>(!nickname);

  // ルームID管理
  const [roomId, setRoomId] = useState<string>(getInitialRoomId);
  const [roomInput, setRoomInput] = useState<string>(roomId);

  // Firebaseから同期される部屋のデータ
  const [roomData, setRoomData] = useState<RoomData>({
    hostId: '',
    hostName: '',
    topic: PRESET_TOPICS[0],
    phase: 'answering',
    attempt: 1,
    roundId: 1,
    answers: {},
  });

  const [customTopicInput, setCustomTopicInput] = useState<string>('');
  const [isEditingTopic, setIsEditingTopic] = useState<boolean>(false);

  // Firebase Realtime Database の監視
  useEffect(() => {
    if (!roomId || !nickname) return;

    const roomRef = ref(db, `rooms/${roomId}`);
    const unsubscribe = onValue(roomRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        setRoomData({
          hostId: data.hostId || '',
          hostName: data.hostName || 'ホスト',
          topic: data.topic || PRESET_TOPICS[0],
          phase: data.phase || 'answering',
          attempt: data.attempt || 1,
          roundId: data.roundId || 1,
          answers: data.answers || {},
        });
      } else {
        // 部屋がまだ存在しない場合、最初の入室者（自分）をホストとして作成
        set(roomRef, {
          hostId: myId,
          hostName: nickname,
          topic: PRESET_TOPICS[0],
          phase: 'answering',
          attempt: 1,
          roundId: 1,
        });
      }
    });

    return () => unsubscribe();
  }, [roomId, nickname, myId]);

  const isHost = roomData.hostId === myId;
  const answers = roomData.answers || {};
  const isMyLocked = Boolean(answers[myId]);
  const answerCount = Object.keys(answers).length;

  // 部屋に入る処理
  const joinRoom = (targetRoom: string) => {
    const cleaned = targetRoom.trim();
    if (!cleaned) return alert('合言葉（ルームID）を入力してください！');
    setRoomId(cleaned);
    const url = new URL(window.location.href);
    url.searchParams.set('room', cleaned);
    window.history.replaceState({}, '', url.toString());
  };

  // ランダムな4桁の部屋を作る
  const handleCreateRandomRoom = () => {
    const randomCode = Math.floor(1000 + Math.random() * 9000).toString();
    setRoomInput(randomCode);
    joinRoom(randomCode);
  };

  // エントリー確定（名前＋部屋）
  const handleConfirmEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) return alert('ニックネームを入力してください！');
    setNickname(trimmedName);
    sessionStorage.setItem('player_name', trimmedName);
    setIsEditingName(false);

    // すでに部屋にいて名前を変更した場合の同期
    if (roomId) {
      if (answers[myId]) {
        update(ref(db, `rooms/${roomId}/answers/${myId}`), { name: trimmedName });
      }
      if (isHost) {
        update(ref(db, `rooms/${roomId}`), { hostName: trimmedName });
      }
    }
    if (!roomId && roomInput.trim()) {
      joinRoom(roomInput);
    }
  };

  // 招待URLをクリップボードにコピー
  const handleCopyInviteUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    alert(`招待URLをコピーしました！\n友達に送ると同じ部屋（${roomId}）に参加者として入れます。`);
  };

  // ホスト権限の引き継ぎ（ホストが離脱した時の救済用）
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
  const resetRoundInDb = (nextTopic: string, nextAttempt: number) => {
    if (!roomId || !isHost) return;
    update(ref(db, `rooms/${roomId}`), {
      topic: nextTopic,
      phase: 'answering',
      attempt: nextAttempt,
      roundId: (roomData.roundId || 1) + 1,
      answers: null,
    });
  };

  const handleRandomTopic = () => {
    if (!isHost) return;
    const candidates = PRESET_TOPICS.filter((t) => t !== roomData.topic);
    const next = candidates[Math.floor(Math.random() * candidates.length)];
    resetRoundInDb(next, 1);
  };

  const handleSetCustomTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHost) return;
    const trimmed = customTopicInput.trim();
    if (!trimmed) return;
    resetRoundInDb(trimmed, 1);
    setCustomTopicInput('');
    setIsEditingTopic(false);
  };

  const handleReveal = () => {
    if (!isHost) return;
    if (answerCount === 0) return alert('まだ誰も回答をロックしていません！');
    update(ref(db, `rooms/${roomId}`), { phase: 'revealed' });
  };

  const handleJudgeMatch = () => {
    if (!isHost) return;
    update(ref(db, `rooms/${roomId}`), { phase: 'cleared' });
  };

  const handleJudgeMismatch = () => {
    if (!isHost) return;
    resetRoundInDb(roomData.topic, roomData.attempt + 1);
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

  return (
    <div style={{ padding: '16px', maxWidth: '820px', margin: '0 auto' }}>
      {/* ロビー画面 */}
      {showLobby && (
        <div
          style={{
            padding: '32px 24px',
            maxWidth: '420px',
            margin: '32px auto 0',
            textAlign: 'center',
            backgroundColor: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(8px)',
            borderRadius: '20px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.08)',
            border: '1px solid #e2e8f0',
          }}
        >
          <div style={{ fontSize: '36px', marginBottom: '8px' }}>✍️</div>
          <h2 style={{ margin: '0 0 8px', fontSize: '22px' }}>全員一致ゲーム</h2>
          <p style={{ color: '#64748b', fontSize: '14px', margin: '0 0 20px' }}>
            {roomInput
              ? `部屋「${roomInput}」に参加します`
              : '部屋を作るか、合言葉を入力して参加しよう'}
          </p>

          <form onSubmit={handleConfirmEntry} style={{ textAlign: 'left' }}>
            <label style={{ fontSize: '13px', fontWeight: 'bold', color: '#334155' }}>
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
                padding: '12px',
                fontSize: '16px',
                border: '2px solid #cbd5e1',
                borderRadius: '10px',
                marginTop: '4px',
                marginBottom: '16px',
              }}
            />

            <label style={{ fontSize: '13px', fontWeight: 'bold', color: '#334155' }}>
              部屋の合言葉（最初に作った人がホストになります）
            </label>
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px', marginBottom: '20px' }}>
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="例：1234"
                maxLength={16}
                style={{
                  flex: 1,
                  padding: '12px',
                  fontSize: '16px',
                  border: '2px solid #cbd5e1',
                  borderRadius: '10px',
                }}
              />
              <button
                type="button"
                onClick={handleCreateRandomRoom}
                style={{
                  padding: '0 12px',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  backgroundColor: '#f1f5f9',
                  color: '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                新規部屋作成
              </button>
            </div>

            <button
              type="submit"
              style={{
                width: '100%',
                padding: '14px',
                fontSize: '16px',
                backgroundColor: '#2563eb',
                color: '#fff',
                border: 'none',
                borderRadius: '12px',
                fontWeight: 'bold',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)',
                cursor: 'pointer',
              }}
            >
              部屋に入る！
            </button>
          </form>
        </div>
      )}

      {/* ゲーム本編 */}
      <div style={{ display: showLobby ? 'none' : 'block' }}>
        {/* トップバー：役割バッジ・プレイヤー情報・招待 */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            backgroundColor: 'rgba(255, 255, 255, 0.85)',
            backdropFilter: 'blur(6px)',
            padding: '10px 16px',
            borderRadius: '12px',
            marginBottom: '16px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
            border: '1px solid #e2e8f0',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* 役割バッジ（ホストか参加者かを明示） */}
            {isHost ? (
              <span
                style={{
                  backgroundColor: '#fef3c7',
                  color: '#b45309',
                  border: '1px solid #f59e0b',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  fontWeight: 'bold',
                  fontSize: '12px',
                }}
              >
                👑 ホスト（進行役）
              </span>
            ) : (
              <span
                style={{
                  backgroundColor: '#f1f5f9',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  fontWeight: 'bold',
                  fontSize: '12px',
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
                padding: '2px 8px',
                borderRadius: '6px',
                fontWeight: 'bold',
              }}
            >
              部屋：{roomId}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              onClick={handleCopyInviteUrl}
              style={{
                padding: '5px 10px',
                fontSize: '12px',
                fontWeight: 'bold',
                color: '#2563eb',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '8px',
                cursor: 'pointer',
              }}
            >
              🔗 招待URLコピー
            </button>
            <button
              onClick={() => {
                setNameInput(nickname);
                setRoomInput(roomId);
                setIsEditingName(true);
              }}
              style={{
                padding: '5px 10px',
                fontSize: '12px',
                fontWeight: 'bold',
                color: '#475569',
                backgroundColor: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                cursor: 'pointer',
              }}
            >
              設定
            </button>
          </div>
        </header>

        {/* お題ボード */}
        <section
          style={{
            background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
            color: '#fff',
            padding: '20px 16px',
            borderRadius: '18px',
            textAlign: 'center',
            marginBottom: '22px',
            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.15)',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
              color: '#93c5fd',
              padding: '3px 12px',
              borderRadius: '999px',
              fontSize: '12px',
              fontWeight: 'bold',
              marginBottom: '8px',
            }}
          >
            第 {roomData.attempt} 回目の挑戦
          </span>

          <h1
            style={{
              margin: '4px 0 12px',
              fontSize: 'clamp(19px, 4.5vw, 26px)',
              lineHeight: 1.4,
            }}
          >
            {roomData.topic}
          </h1>

          {/* お題操作はホストのみ表示 */}
          {isHost ? (
            <>
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '8px' }}>
                <button
                  onClick={handleRandomTopic}
                  style={{
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    color: '#e2e8f0',
                    border: '1px solid rgba(255,255,255,0.2)',
                    borderRadius: '8px',
                    cursor: 'pointer',
                  }}
                >
                  🎲 お題をランダム変更
                </button>
                <button
                  onClick={() => setIsEditingTopic(!isEditingTopic)}
                  style={{
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    color: '#e2e8f0',
                    border: '1px solid rgba(255,255,255,0.2)',
                    borderRadius: '8px',
                    cursor: 'pointer',
                  }}
                >
                  ✏️ 自由入力
                </button>
              </div>

              {isEditingTopic && (
                <form
                  onSubmit={handleSetCustomTopic}
                  style={{
                    display: 'flex',
                    gap: '8px',
                    justifyContent: 'center',
                    maxWidth: '460px',
                    margin: '14px auto 0',
                  }}
                >
                  <input
                    type="text"
                    value={customTopicInput}
                    onChange={(e) => setCustomTopicInput(e.target.value)}
                    placeholder="新しいお題を入力..."
                    style={{
                      flex: 1,
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      fontSize: '14px',
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      padding: '9px 16px',
                      backgroundColor: '#3b82f6',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '8px',
                      fontWeight: 'bold',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    出題
                  </button>
                </form>
              )}
            </>
          ) : (
            <div style={{ fontSize: '12px', color: '#94a3b8' }}>
              👑 ホスト（{roomData.hostName}）が出題しています
            </div>
          )}
        </section>

        {/* フェーズ1：回答入力エリア（ホストも参加者も全員回答可能） */}
        {roomData.phase === 'answering' && (
          <section style={{ marginBottom: '28px' }}>
            <FlipCanvas
              isLocked={isMyLocked}
              resetTrigger={roomData.roundId}
              onSubmit={handleSaveAnswer}
              onUnlock={handleUnlock}
            />
          </section>
        )}

        {/* フェーズ3：クリア祝福バナー */}
        {roomData.phase === 'cleared' && (
          <section
            style={{
              background: 'linear-gradient(135deg, #fef9c3 0%, #fef08a 100%)',
              border: '3px solid #eab308',
              borderRadius: '18px',
              padding: '28px 20px',
              textAlign: 'center',
              marginBottom: '28px',
              boxShadow: '0 10px 25px rgba(234, 179, 8, 0.25)',
            }}
          >
            <div style={{ fontSize: '44px', lineHeight: 1 }}>🎉</div>
            <h2 style={{ color: '#854d0e', margin: '10px 0 6px', fontSize: '24px' }}>
              全員一致おめでとう！！
            </h2>
            <p style={{ color: '#a16207', fontWeight: 'bold', margin: '0 0 18px', fontSize: '15px' }}>
              「{roomData.topic}」を {roomData.attempt} 回目の挑戦でクリア！
            </p>
            {isHost ? (
              <button
                onClick={handleRandomTopic}
                style={{
                  padding: '12px 28px',
                  backgroundColor: '#ca8a04',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '12px',
                  fontSize: '16px',
                  fontWeight: 'bold',
                  boxShadow: '0 4px 12px rgba(202, 138, 4, 0.35)',
                  cursor: 'pointer',
                }}
              >
                次のお題へ進む →
              </button>
            ) : (
              <div style={{ fontSize: '13px', color: '#854d0e', fontWeight: 'bold' }}>
                👑 ホスト（{roomData.hostName}）が次のお題を選ぶのを待っています...
              </div>
            )}
          </section>
        )}

        {/* みんなのフリップ一覧 */}
        <section
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.8)',
            backdropFilter: 'blur(8px)',
            borderRadius: '18px',
            padding: '18px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 4px 15px rgba(0,0,0,0.03)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '16px', color: '#334155' }}>
              みんなのフリップ（<span style={{ color: '#2563eb' }}>{answerCount}</span>人回答）
            </h3>

            {/* 進行ボタンはホストのみ表示、参加者は待機メッセージを表示 */}
            {isHost ? (
              <>
                {roomData.phase === 'answering' && (
                  <button
                    onClick={handleReveal}
                    style={{
                      padding: '10px 20px',
                      backgroundColor: '#ef4444',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '10px',
                      fontWeight: 'bold',
                      fontSize: '14px',
                      boxShadow: '0 4px 10px rgba(239, 68, 68, 0.3)',
                      cursor: 'pointer',
                    }}
                  >
                    🔥 一斉オープン！
                  </button>
                )}

                {roomData.phase === 'revealed' && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      onClick={handleJudgeMismatch}
                      style={{
                        padding: '10px 16px',
                        backgroundColor: '#475569',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '10px',
                        fontWeight: 'bold',
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      不一致（もう1回！）
                    </button>
                    <button
                      onClick={handleJudgeMatch}
                      style={{
                        padding: '10px 18px',
                        backgroundColor: '#16a34a',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '10px',
                        fontWeight: 'bold',
                        fontSize: '13px',
                        boxShadow: '0 4px 10px rgba(22, 163, 74, 0.3)',
                        cursor: 'pointer',
                      }}
                    >
                      ✨ 全員一致！（クリア）
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 'bold',
                  color: '#64748b',
                  backgroundColor: '#f1f5f9',
                  padding: '6px 12px',
                  borderRadius: '8px',
                }}
              >
                {roomData.phase === 'answering' && `👑 ${roomData.hostName} のオープン待ち...`}
                {roomData.phase === 'revealed' && `👑 ${roomData.hostName} が判定中...`}
                {roomData.phase === 'cleared' && `🎉 クリア！`}
              </div>
            )}
          </div>

          {answerCount === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '32px 16px',
                color: '#94a3b8',
                fontSize: '14px',
                border: '2px dashed #cbd5e1',
                borderRadius: '12px',
              }}
            >
              回答がロックされるとここにフリップが並びます
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))',
                gap: '12px',
              }}
            >
              {Object.entries(answers).map(([uid, data]) => (
                <div
                  key={uid}
                  style={{
                    border: roomData.phase === 'cleared' ? '3px solid #eab308' : '2px solid #cbd5e1',
                    borderRadius: '12px',
                    padding: '8px',
                    backgroundColor: '#fff',
                    textAlign: 'center',
                    boxShadow: '0 3px 8px rgba(0,0,0,0.05)',
                  }}
                >
                  {roomData.phase === 'revealed' || roomData.phase === 'cleared' ? (
                    <img
                      src={data.image}
                      alt={data.name}
                      style={{
                        width: '100%',
                        aspectRatio: '2 / 1',
                        objectFit: 'contain',
                        display: 'block',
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
                        borderRadius: '6px',
                        fontWeight: 'bold',
                        fontSize: '13px',
                        letterSpacing: '0.05em',
                      }}
                    >
                      🔒 回答済み
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 'bold',
                      marginTop: '6px',
                      color: '#1e293b',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {uid === roomData.hostId ? `👑 ${data.name}` : data.name}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 参加者向け：万が一ホストが落ちた時の引き継ぎリンク */}
        {!isHost && (
          <div style={{ textAlign: 'right', marginTop: '12px' }}>
            <button
              onClick={handleTakeOverHost}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                fontSize: '11px',
                textDecoration: 'underline',
                cursor: 'pointer',
              }}
            >
              ホストが不在の場合はこちら（進行役を引き継ぐ）
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;