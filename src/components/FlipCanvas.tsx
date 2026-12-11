import { useRef, useState, useEffect, useCallback } from 'react';

type FlipCanvasProps = {
  isLocked: boolean;
  resetTrigger: number;
  onSubmit: (imageDataUrl: string) => void;
  onUnlock: () => void;
};

type InputMode = 'draw' | 'text';

const CANVAS_WIDTH = 640;
const CANVAS_HEIGHT = 320;

export function FlipCanvas({
  isLocked,
  resetTrigger,
  onSubmit,
  onUnlock,
}: FlipCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>('draw');
  const [textValue, setTextValue] = useState<string>('');
  const [penColor, setPenColor] = useState<string>('#1e293b');
  const [penWidth, setPenWidth] = useState<number>(6);
  const isDrawingRef = useRef<boolean>(false);

  // 白背景でキャンバスを初期化
  const clearCanvasBackground = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }, []);

  // 手入力テキストを文字数に応じて自動スケーリング描画
  const renderTextToCanvas = useCallback(
    (rawText: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      clearCanvasBackground();

      const trimmed = rawText.trim();
      if (!trimmed) return;

      ctx.save();
      ctx.fillStyle = penColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const maxWidth = CANVAS_WIDTH - 64; // 左右余白 32px ずつ
      const maxHeight = CANVAS_HEIGHT - 48; // 上下余白 24px ずつ

      // 改行がある場合はそのまま行分割、ない場合でも長文なら自動折り返しを検討
      const explicitLines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      // 文字数に応じた初期フォントサイズ計算
      const totalChars = trimmed.replace(/\n/g, '').length;
      let fontSize = 112;
      if (totalChars <= 2) fontSize = 128;
      else if (totalChars <= 4) fontSize = 104;
      else if (totalChars <= 7) fontSize = 78;
      else if (totalChars <= 12) fontSize = 58;
      else if (totalChars <= 20) fontSize = 44;
      else fontSize = 34;

      const fontFamily =
        '"Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';

      // 指定フォントサイズで行配列を作り、幅・高さが収まるまで縮小調整する関数
      const wrapLines = (size: number): string[] => {
        ctx.font = `900 ${size}px ${fontFamily}`;
        const result: string[] = [];

        for (const baseLine of explicitLines) {
          if (ctx.measureText(baseLine).width <= maxWidth) {
            result.push(baseLine);
            continue;
          }
          // 1行が幅を超える場合は文字単位で折り返し
          let current = '';
          for (const ch of baseLine) {
            const test = current + ch;
            if (ctx.measureText(test).width > maxWidth && current.length > 0) {
              result.push(current);
              current = ch;
            } else {
              current = test;
            }
          }
          if (current) result.push(current);
        }
        return result;
      };

      let lines = wrapLines(fontSize);
      const minFontSize = 22;

      while (fontSize > minFontSize) {
        ctx.font = `900 ${fontSize}px ${fontFamily}`;
        const lineHeight = fontSize * 1.25;
        const totalHeight = lines.length * lineHeight;
        const widestLine = Math.max(
          ...lines.map((line) => ctx.measureText(line).width)
        );

        if (widestLine <= maxWidth && totalHeight <= maxHeight) {
          break;
        }
        fontSize -= 2;
        lines = wrapLines(fontSize);
      }

      ctx.font = `900 ${fontSize}px ${fontFamily}`;
      const lineHeight = fontSize * 1.25;
      const startY =
        CANVAS_HEIGHT / 2 - ((lines.length - 1) * lineHeight) / 2;

      lines.forEach((line, idx) => {
        ctx.fillText(line, CANVAS_WIDTH / 2, startY + idx * lineHeight);
      });

      ctx.restore();
    },
    [clearCanvasBackground, penColor]
  );

  // 新しいラウンド開始時にリセット
  useEffect(() => {
    setTextValue('');
    clearCanvasBackground();
  }, [resetTrigger, clearCanvasBackground]);

  // 手入力モード中は文字や色が変わるたびに即座にフリップへ反映
  useEffect(() => {
    if (inputMode === 'text') {
      renderTextToCanvas(textValue);
    }
  }, [inputMode, textValue, penColor, renderTextToCanvas]);

  // モード切替ハンドラ
  const handleSwitchMode = (nextMode: InputMode) => {
    if (isLocked || nextMode === inputMode) return;
    setInputMode(nextMode);
    if (nextMode === 'draw') {
      // 手書きモードへ戻すときは白紙から描き直せるようクリア
      clearCanvasBackground();
    } else {
      renderTextToCanvas(textValue);
    }
  };

  const handleClear = () => {
    if (isLocked) return;
    if (inputMode === 'text') {
      setTextValue('');
    }
    clearCanvasBackground();
  };

  // ポインター座標をキャンバス解像度（640x320）へ変換
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // 手入力モード中またはロック中は手書きを無効化
    if (isLocked || inputMode !== 'draw') return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;

    const { x, y } = getCanvasPoint(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    // 点打ち対応
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || isLocked || inputMode !== 'draw') return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCanvasPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleConfirmSubmit = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (inputMode === 'text' && !textValue.trim()) {
      alert('フリップに書く文字を入力してください！');
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    onSubmit(dataUrl);
  };

  return (
    <div
      style={{
        width: '100%',
        maxWidth: '40rem',
        margin: '0 auto',
        backgroundColor: 'rgba(255, 255, 255, 0.92)',
        backdropFilter: 'blur(0.5rem)',
        borderRadius: '1.125rem',
        padding: '1rem',
        boxShadow: '0 0.5rem 1.5rem rgba(15, 23, 42, 0.08)',
        border: '0.0625rem solid #e2e8f0',
      }}
    >
      {/* 上部ツールバー：手書き / 手入力 切替 ＆ ペン色・消去 */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginBottom: '0.75rem',
        }}
      >
        {/* モード切替タブ */}
        <div
          style={{
            display: 'inline-flex',
            backgroundColor: '#f1f5f9',
            padding: '0.25rem',
            borderRadius: '0.625rem',
            border: '0.0625rem solid #cbd5e1',
          }}
        >
          <button
            type="button"
            disabled={isLocked}
            onClick={() => handleSwitchMode('draw')}
            style={{
              padding: '0.375rem 0.75rem',
              fontSize: '0.75rem',
              fontWeight: 'bold',
              border: 'none',
              borderRadius: '0.4375rem',
              cursor: isLocked ? 'not-allowed' : 'pointer',
              backgroundColor: inputMode === 'draw' ? '#2563eb' : 'transparent',
              color: inputMode === 'draw' ? '#ffffff' : '#475569',
              transition: 'all 0.15s ease',
            }}
          >
            ✏️ 手書き
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={() => handleSwitchMode('text')}
            style={{
              padding: '0.375rem 0.75rem',
              fontSize: '0.75rem',
              fontWeight: 'bold',
              border: 'none',
              borderRadius: '0.4375rem',
              cursor: isLocked ? 'not-allowed' : 'pointer',
              backgroundColor: inputMode === 'text' ? '#2563eb' : 'transparent',
              color: inputMode === 'text' ? '#ffffff' : '#475569',
              transition: 'all 0.15s ease',
            }}
          >
            ⌨️ 手入力
          </button>
        </div>

        {/* カラー選択・太さ・クリア */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
          {[
            { label: '黒', value: '#1e293b' },
            { label: '赤', value: '#dc2626' },
            { label: '青', value: '#2563eb' },
          ].map((c) => (
            <button
              key={c.value}
              type="button"
              disabled={isLocked}
              onClick={() => setPenColor(c.value)}
              aria-label={c.label}
              style={{
                width: '1.625rem',
                height: '1.625rem',
                borderRadius: '50%',
                backgroundColor: c.value,
                border:
                  penColor === c.value
                    ? '0.1875rem solid #f59e0b'
                    : '0.125rem solid #cbd5e1',
                cursor: isLocked ? 'not-allowed' : 'pointer',
                padding: 0,
              }}
            />
          ))}

          {inputMode === 'draw' && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => setPenWidth((w) => (w === 6 ? 12 : 6))}
              style={{
                padding: '0.25rem 0.5rem',
                fontSize: '0.75rem',
                fontWeight: 'bold',
                backgroundColor: '#f8fafc',
                color: '#334155',
                border: '0.0625rem solid #cbd5e1',
                borderRadius: '0.5rem',
                cursor: isLocked ? 'not-allowed' : 'pointer',
              }}
            >
              {penWidth === 6 ? '細ペン' : '太ペン'}
            </button>
          )}

          <button
            type="button"
            disabled={isLocked}
            onClick={handleClear}
            style={{
              padding: '0.25rem 0.625rem',
              fontSize: '0.75rem',
              fontWeight: 'bold',
              backgroundColor: '#fef2f2',
              color: '#dc2626',
              border: '0.0625rem solid #fecaca',
              borderRadius: '0.5rem',
              cursor: isLocked ? 'not-allowed' : 'pointer',
            }}
          >
            🗑️ 消去
          </button>
        </div>
      </div>

      {/* 手入力モード専用のテキスト入力欄 */}
      {inputMode === 'text' && !isLocked && (
        <div style={{ marginBottom: '0.75rem' }}>
          <textarea
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            placeholder="ここに回答を入力（改行もOK・文字数に合わせて自動調整されます）"
            rows={2}
            maxLength={60}
            autoFocus
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '0.625rem 0.75rem',
              fontSize: '1rem',
              fontWeight: 'bold',
              border: '0.125rem solid #3b82f6',
              borderRadius: '0.625rem',
              resize: 'none',
              fontFamily: 'inherit',
            }}
          />
        </div>
      )}

      {/* フリップ本体（手書きキャンバス 兼 手入力プレビュー） */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '2 / 1',
          borderRadius: '0.75rem',
          overflow: 'hidden',
          border: isLocked
            ? '0.1875rem solid #16a34a'
            : '0.1875rem solid #1e293b',
          backgroundColor: '#ffffff',
        }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            touchAction: inputMode === 'draw' ? 'none' : 'auto',
            cursor: isLocked
              ? 'default'
              : inputMode === 'draw'
              ? 'crosshair'
              : 'default',
          }}
        />

        {/* 手入力モードで未入力時のガイド表示 */}
        {inputMode === 'text' && !textValue.trim() && !isLocked && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              color: '#94a3b8',
              fontSize: '0.875rem',
              fontWeight: 'bold',
            }}
          >
            上の入力欄に文字を打つとここに表示されます
          </div>
        )}
      </div>

      {/* 決定 / 修正ボタン */}
      <div style={{ marginTop: '0.875rem', textAlign: 'center' }}>
        {isLocked ? (
          <button
            type="button"
            onClick={onUnlock}
            style={{
              width: '100%',
              padding: '0.75rem',
              fontSize: '0.9375rem',
              fontWeight: 'bold',
              backgroundColor: '#f1f5f9',
              color: '#334155',
              border: '0.125rem solid #94a3b8',
              borderRadius: '0.75rem',
              cursor: 'pointer',
            }}
          >
            🔓 ロック解除して書き直す
          </button>
        ) : (
          <button
            type="button"
            onClick={handleConfirmSubmit}
            style={{
              width: '100%',
              padding: '0.875rem',
              fontSize: '1rem',
              fontWeight: 'bold',
              backgroundColor: '#16a34a',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.75rem',
              boxShadow: '0 0.25rem 0.75rem rgba(22, 163, 74, 0.3)',
              cursor: 'pointer',
            }}
          >
            ✅ この回答で決定！（ロックする）
          </button>
        )}
      </div>
    </div>
  );
}