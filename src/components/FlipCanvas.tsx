import React, { useEffect, useRef, useState, useCallback } from 'react';
import SignaturePad from 'signature_pad';

type Props = {
  isLocked: boolean;
  resetTrigger: number;
  onSubmit: (imageDataUrl: string) => void;
  onUnlock: () => void;
};

export const FlipCanvas: React.FC<Props> = ({
  isLocked,
  resetTrigger,
  onSubmit,
  onUnlock,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const padRef = useRef<SignaturePad | null>(null);
  const [penSize, setPenSize] = useState<'normal' | 'bold'>('normal');
  const [canUndo, setCanUndo] = useState<boolean>(false);

  // 1つ戻る（Undo）処理
  const handleUndo = useCallback(() => {
    const pad = padRef.current;
    if (!pad || isLocked) return;

    const data = pad.toData();
    if (data && data.length > 0) {
      data.pop(); // 最後の1ストロークを削除
      pad.fromData(data); // 残りの線を再描画
      setCanUndo(data.length > 0);
    }
  }, [isLocked]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    canvas.getContext('2d')?.scale(ratio, ratio);

    const pad = new SignaturePad(canvas, {
      minWidth: 1.8,
      maxWidth: 4,
      penColor: '#1e293b',
    });

    // 1ストローク描き終わるたびに「1つ戻る」ボタンを有効化
    pad.addEventListener('endStroke', () => {
      setCanUndo(!pad.isEmpty());
    });

    padRef.current = pad;

    return () => {
      pad.off();
    };
  }, []);

  // PC用キーボードショートカット（Ctrl+Z / Cmd+Z）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // テキスト入力欄（名前変更やお題入力）にフォーカスがある時はブラウザ標準のUndoを優先
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo]);

  // ペンの太さ切り替え
  useEffect(() => {
    if (!padRef.current) return;
    if (penSize === 'bold') {
      padRef.current.minWidth = 4;
      padRef.current.maxWidth = 8;
    } else {
      padRef.current.minWidth = 1.8;
      padRef.current.maxWidth = 4;
    }
  }, [penSize]);

  // ラウンドリセット時のクリア
  useEffect(() => {
    padRef.current?.clear();
    setCanUndo(false);
  }, [resetTrigger]);

  // ロック状態の切り替え
  useEffect(() => {
    if (!padRef.current) return;
    if (isLocked) {
      padRef.current.off();
    } else {
      padRef.current.on();
      setCanUndo(!padRef.current.isEmpty());
    }
  }, [isLocked]);

  const handleClear = () => {
    padRef.current?.clear();
    setCanUndo(false);
  };

  const handleComplete = () => {
    if (!padRef.current || padRef.current.isEmpty()) {
      alert('フリップに回答を書いてください！');
      return;
    }
    const dataUrl = padRef.current.toDataURL('image/png');
    onSubmit(dataUrl);
  };

  return (
    <div style={{ width: '100%', maxWidth: '460px', margin: '0 auto' }}>
      {/* フリップ本体（白板フレーム） */}
      <div
        style={{
          padding: '10px',
          backgroundColor: isLocked ? '#dcfce7' : '#3b82f6',
          borderRadius: '16px',
          boxShadow: '0 8px 20px rgba(30, 41, 59, 0.12)',
          transition: 'background-color 0.25s ease',
        }}
      >
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            overflow: 'hidden',
            position: 'relative',
            border: isLocked ? '2px solid #22c55e' : '2px solid #93c5fd',
          }}
        >
          <canvas
            ref={canvasRef}
            style={{
              width: '100%',
              height: '210px',
              display: 'block',
              touchAction: 'none',
              cursor: isLocked ? 'default' : 'crosshair',
            }}
          />

          <div
            style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              background: isLocked ? '#16a34a' : 'rgba(241, 245, 249, 0.9)',
              color: isLocked ? '#fff' : '#64748b',
              padding: '3px 10px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: 'bold',
              pointerEvents: 'none',
            }}
          >
            {isLocked ? '🔒 回答ロック済み' : '✏️ 指・マウスで記入'}
          </div>
        </div>
      </div>

      {/* 操作ボタンエリア */}
      <div
        style={{
          marginTop: '14px',
          display: 'flex',
          gap: '8px',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        {!isLocked ? (
          <>
            {/* 左側：ペン太さ・1つ戻る・全消し */}
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={() => setPenSize(penSize === 'normal' ? 'bold' : 'normal')}
                style={{
                  padding: '10px 10px',
                  backgroundColor: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  color: '#334155',
                  cursor: 'pointer',
                }}
              >
                {penSize === 'normal' ? '✒️ 細' : '🖌️ 太'}
              </button>

              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                title="1つ戻る (Ctrl+Z)"
                style={{
                  padding: '10px 12px',
                  backgroundColor: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  color: canUndo ? '#334155' : '#cbd5e1',
                  cursor: canUndo ? 'pointer' : 'not-allowed',
                }}
              >
                ↩️ 戻る
              </button>

              <button
                type="button"
                onClick={handleClear}
                disabled={!canUndo}
                style={{
                  padding: '10px 12px',
                  backgroundColor: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  color: canUndo ? '#ef4444' : '#cbd5e1',
                  cursor: canUndo ? 'pointer' : 'not-allowed',
                }}
              >
                全消し
              </button>
            </div>

            {/* 右側：ロックボタン */}
            <button
              type="button"
              onClick={handleComplete}
              style={{
                flex: 1,
                minWidth: '130px',
                padding: '12px 16px',
                backgroundColor: '#2563eb',
                color: '#fff',
                border: 'none',
                borderRadius: '10px',
                fontSize: '15px',
                fontWeight: 'bold',
                boxShadow: '0 4px 10px rgba(37, 99, 235, 0.3)',
                cursor: 'pointer',
              }}
            >
              回答をロック！
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onUnlock}
            style={{
              width: '100%',
              padding: '11px 20px',
              backgroundColor: '#fff',
              color: '#475569',
              border: '2px solid #cbd5e1',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 'bold',
              cursor: 'pointer',
            }}
          >
            ロック解除して書き直す
          </button>
        )}
      </div>
    </div>
  );
};