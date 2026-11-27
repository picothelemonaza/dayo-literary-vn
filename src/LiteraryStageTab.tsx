import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Edit3,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  LITERARY_STAGE_MAX_CONTENT,
  type LiteraryStageItem,
  addLiteraryStageItem,
  deleteLiteraryStageItem,
  moveLiteraryStageItem,
  updateLiteraryStageItem,
} from './literaryStage';

interface LiteraryStageTabProps {
  items: LiteraryStageItem[];
  activeSessionId: string | null;
  activeSessionTitle: string;
  onChange: (next: LiteraryStageItem[]) => void;
  onBackToChat: () => void;
}

export function LiteraryStageTab({
  items,
  activeSessionId,
  activeSessionTitle,
  onChange,
  onBackToChat,
}: LiteraryStageTabProps) {
  const [newContent, setNewContent] = useState('');
  const [newScope, setNewScope] = useState<'global' | 'session'>('global');
  const [filterMode, setFilterMode] = useState<'all' | 'enabled' | 'session'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newContent.trim();
    if (!trimmed) return;
    const next = addLiteraryStageItem({
      content: trimmed,
      scope: newScope === 'session' && activeSessionId ? 'session' : 'global',
      sessionId: activeSessionId,
      sessionTitle: activeSessionTitle,
    });
    onChange(next);
    setNewContent('');
  };

  const handleStartEdit = (item: LiteraryStageItem) => {
    setEditingId(item.id);
    setEditingText(item.content);
  };

  const handleSaveEdit = (id: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    onChange(updateLiteraryStageItem(id, { content: trimmed }));
    setEditingId(null);
    setEditingText('');
  };

  const filteredItems = items.filter((item) => {
    if (filterMode === 'enabled') return item.enabled;
    if (filterMode === 'session') return item.scope === 'session' && item.sessionId === activeSessionId;
    return true;
  });

  const activeCount = items.filter(
    (item) => item.enabled && (item.scope === 'global' || (activeSessionId && item.sessionId === activeSessionId))
  ).length;

  return (
    <div className="dayo-page flex-1 overflow-y-auto p-3.5 sm:p-10">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#F7D4E3]/70 dark:border-[#4A2C3B]/70">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToChat}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/85 dark:bg-white/10 border border-[#F5C6DA] dark:border-white/20 text-xs sm:text-sm font-semibold text-[#5C3A47] dark:text-[#FCEBF2] hover:bg-[#FFE8F2] dark:hover:bg-white/15 cursor-pointer shadow-2xs transition-all"
            >
              <ChevronLeft className="w-4 h-4 text-[#C96990] dark:text-[#F4C2D7]" />
              <span>Quay lại khung chat</span>
            </button>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-[#5C3A47] dark:text-white flex items-center gap-2">
                <Wand2 className="w-5 h-5 text-[#E58BB1]" />
                <span>Stage of Literary</span>
              </h1>
              <p className="text-[11px] sm:text-xs text-[#9E6B80] dark:text-[#C79EB0]">
                Ghi chú cải thiện văn phong & diễn xuất roleplay — tự động giữ lại khi Regenerate.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[11px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-purple-500" />
            <span>IndexedDB Auto-Saved · {activeCount} đang áp dụng</span>
          </div>
        </div>

        {/* Form thêm mới */}
        <form
          onSubmit={handleAdd}
          className="p-4 sm:p-5 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] shadow-2xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#6E4253] dark:text-[#F4C2D7] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E58BB1]" />
              <span>Thêm điểm cần cải thiện</span>
            </span>
            <span className="text-[10px] text-[#A87289] tabular-nums">
              {newContent.length}/{LITERARY_STAGE_MAX_CONTENT}
            </span>
          </div>

          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            rows={3}
            maxLength={LITERARY_STAGE_MAX_CONTENT}
            placeholder="Ví dụ: Bớt lặp tên quán cà phê và màu áo; thoại của nhân vật B cần cộc lốc, né tránh hơn; không viết quá dài đoạn tả thời tiết..."
            className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm bg-[#FFF9FB] dark:bg-[#1B1016] border border-[#F5C6DA] dark:border-[#523042] text-[#5C3A47] dark:text-[#FCEBF2] focus:outline-none focus:border-[#E58BB1] resize-y leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setNewScope('global')}
                className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-colors ${
                  newScope === 'global'
                    ? 'bg-[#F9BDD7] text-[#5C3244] border-[#E58BB1]'
                    : 'bg-white/60 dark:bg-white/5 text-[#8C4F6B] dark:text-[#E8D4DD] border-[#F5C6DA] dark:border-[#523042]'
                }`}
              >
                Áp dụng mọi cuộc chat
              </button>
              {activeSessionId && (
                <button
                  type="button"
                  onClick={() => setNewScope('session')}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-colors ${
                    newScope === 'session'
                      ? 'bg-[#F9BDD7] text-[#5C3244] border-[#E58BB1]'
                      : 'bg-white/60 dark:bg-white/5 text-[#8C4F6B] dark:text-[#E8D4DD] border-[#F5C6DA] dark:border-[#523042]'
                  }`}
                >
                  Chỉ cuộc chat hiện tại
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={!newContent.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#E58BB1] hover:bg-[#D9779B] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer shadow-2xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm vào Stage</span>
            </button>
          </div>
        </form>

        {/* Bộ lọc */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `Tất cả (${items.length})` },
              { id: 'enabled', label: `Đang bật (${items.filter((i) => i.enabled).length})` },
              ...(activeSessionId
                ? [{ id: 'session' as const, label: `Cuộc chat này (${items.filter((i) => i.scope === 'session' && i.sessionId === activeSessionId).length})` }]
                : []),
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                filterMode === f.id
                  ? 'bg-[#5C3A47] dark:bg-[#F9BDD7] text-white dark:text-[#5C3244] border-transparent'
                  : 'bg-white/80 dark:bg-[#24151E] text-[#8C4F6B] dark:text-[#E5C5D3] border-[#F5C6DA] dark:border-[#523042]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Danh sách mục */}
        {filteredItems.length === 0 ? (
          <div className="p-8 rounded-3xl bg-white/75 dark:bg-[#24151E]/80 border border-dashed border-[#F5C6DA] dark:border-[#523042] text-center text-xs text-[#9E6B80] dark:text-[#C79EB0]">
            Chưa có ghi chú nào trong mục này. Bạn có thể bấm nút <strong>Stage</strong> cạnh nút Regenerate ở bất kỳ tin nhắn nào để thêm nhanh.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item, idx) => (
              <div
                key={item.id}
                className={`p-4 rounded-3xl border transition-all ${
                  item.enabled
                    ? 'bg-white/95 dark:bg-[#24151E] border-[#F5C6DA] dark:border-[#523042] shadow-2xs'
                    : 'bg-white/50 dark:bg-[#24151E]/40 border-[#F7D4E3]/60 dark:border-[#4A2C3B]/50 opacity-65'
                }`}
              >
                {editingId === item.id ? (
                  <div className="space-y-2">
                    <textarea
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      rows={3}
                      maxLength={LITERARY_STAGE_MAX_CONTENT}
                      className="w-full px-3 py-2 rounded-2xl text-xs sm:text-sm bg-[#FFF9FB] dark:bg-[#1B1016] border border-[#E58BB1] text-[#5C3A47] dark:text-white focus:outline-none resize-y"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1 rounded-xl bg-black/5 dark:bg-white/5 text-[11px] font-semibold text-[#8C4F6B] dark:text-[#E8D4DD] cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(item.id)}
                        className="px-3.5 py-1 rounded-xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[11px] font-semibold text-[#5C3244] border border-[#F2A7C6] cursor-pointer"
                      >
                        Lưu
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={() => onChange(updateLiteraryStageItem(item.id, { enabled: !item.enabled }))}
                      className="mt-1 accent-[#E58BB1] cursor-pointer shrink-0"
                      title={item.enabled ? 'Đang bật trong prompt' : 'Đang tắt'}
                    />

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <p className="text-xs sm:text-sm text-[#5C3A47] dark:text-[#FCEBF2] whitespace-pre-wrap break-words leading-relaxed">
                        {item.content}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#9E6B80] dark:text-[#C79EB0]">
                        <button
                          type="button"
                          onClick={() => {
                            if (item.scope === 'global' && !activeSessionId) return;
                            const nextScope = item.scope === 'global' ? 'session' : 'global';
                            onChange(
                              updateLiteraryStageItem(item.id, {
                                scope: nextScope,
                                ...(nextScope === 'session' && activeSessionId
                                  ? { sessionId: activeSessionId, sessionTitle: activeSessionTitle }
                                  : {}),
                              })
                            );
                          }}
                          className="px-2 py-0.5 rounded-full bg-[#FFF0F6] dark:bg-[#38202E] border border-[#F5C6DA] dark:border-[#523042] font-semibold cursor-pointer"
                          title="Bấm để chuyển phạm vi áp dụng"
                        >
                          {item.scope === 'session'
                            ? `Cuộc chat: ${item.sessionTitle || item.sessionId || 'Hiện tại'}`
                            : 'Mọi cuộc chat'}
                        </button>
                        <span>Cập nhật {new Date(item.updatedAt).toLocaleString('vi-VN')}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onChange(moveLiteraryStageItem(item.id, 'up'))}
                        disabled={idx === 0}
                        className="p-1 rounded-lg text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                        title="Đưa lên"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onChange(moveLiteraryStageItem(item.id, 'down'))}
                        disabled={idx === filteredItems.length - 1}
                        className="p-1 rounded-lg text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                        title="Đưa xuống"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        className="p-1 rounded-lg text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        title="Chỉnh sửa"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onChange(deleteLiteraryStageItem(item.id))}
                        className="p-1 rounded-lg text-[#8C4F6B] dark:text-[#F4C2D7] hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        title="Xóa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface LiteraryStageQuickModalProps {
  isOpen: boolean;
  targetMsgId: string | null;
  activeSessionId: string | null;
  activeSessionTitle: string;
  items: LiteraryStageItem[];
  isGenerating: boolean;
  onClose: () => void;
  onSaveOnly: (content: string, scope: 'global' | 'session', sourceMsgId: string | null) => void;
  onSaveAndRegenerate: (content: string, scope: 'global' | 'session', targetMsgId: string) => void;
  onToggleItem: (id: string) => void;
  onOpenFullTab: () => void;
}

export function LiteraryStageQuickModal({
  isOpen,
  targetMsgId,
  activeSessionId,
  items,
  isGenerating,
  onClose,
  onSaveOnly,
  onSaveAndRegenerate,
  onToggleItem,
  onOpenFullTab,
}: LiteraryStageQuickModalProps) {
  const [content, setContent] = useState('');
  const [scope, setScope] = useState<'global' | 'session'>('session');

  if (!isOpen) return null;

  const effectiveScope = scope === 'session' && activeSessionId ? 'session' : 'global';

  const handleSave = () => {
    const trimmed = content.trim();
    if (!trimmed) return;
    onSaveOnly(trimmed, effectiveScope, targetMsgId);
    setContent('');
    onClose();
  };

  const handleSaveRegen = () => {
    if (!targetMsgId || isGenerating) return;
    const trimmed = content.trim();
    onSaveAndRegenerate(trimmed, effectiveScope, targetMsgId);
    setContent('');
    onClose();
  };

  const relevantItems = items.filter(
    (item) => item.scope === 'global' || (activeSessionId && item.sessionId === activeSessionId)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] shadow-xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[#E58BB1]" />
            <h3 className="text-sm font-bold text-[#5C3A47] dark:text-white">Stage of Literary</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0] leading-relaxed">
          Nhập điều bạn muốn AI cải thiện cho lượt này và các lượt sau (lưu bền vào IndexedDB, không mất khi Regenerate).
        </p>

        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          maxLength={LITERARY_STAGE_MAX_CONTENT}
          placeholder="Ví dụ: Thoại ngắn và gắt hơn, bỏ bớt tả đồ vật trên bàn, giữ đúng nhịp căng thẳng..."
          className="w-full px-3 py-2.5 rounded-2xl text-xs sm:text-sm bg-[#FFF9FB] dark:bg-[#1B1016] border border-[#F5C6DA] dark:border-[#523042] text-[#5C3A47] dark:text-[#FCEBF2] focus:outline-none focus:border-[#E58BB1] resize-y"
          autoFocus
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            {activeSessionId && (
              <button
                type="button"
                onClick={() => setScope('session')}
                className={`px-2.5 py-1 rounded-xl border font-semibold cursor-pointer ${
                  effectiveScope === 'session'
                    ? 'bg-[#F9BDD7] text-[#5C3244] border-[#E58BB1]'
                    : 'bg-white/60 dark:bg-white/5 text-[#8C4F6B] dark:text-[#E8D4DD] border-[#F5C6DA] dark:border-[#523042]'
                }`}
              >
                Cuộc chat này
              </button>
            )}
            <button
              type="button"
              onClick={() => setScope('global')}
              className={`px-2.5 py-1 rounded-xl border font-semibold cursor-pointer ${
                effectiveScope === 'global'
                  ? 'bg-[#F9BDD7] text-[#5C3244] border-[#E58BB1]'
                  : 'bg-white/60 dark:bg-white/5 text-[#8C4F6B] dark:text-[#E8D4DD] border-[#F5C6DA] dark:border-[#523042]'
              }`}
            >
              Mọi cuộc chat
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullTab();
            }}
            className="text-[#C96990] dark:text-[#F2A7C6] font-semibold hover:underline cursor-pointer"
          >
            Mở tab chỉnh sửa đầy đủ →
          </button>
        </div>

        {relevantItems.length > 0 && (
          <div className="max-h-32 overflow-y-auto space-y-1.5 pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
            <div className="text-[10px] font-semibold text-[#9E6B80] dark:text-[#C79EB0]">
              Đang lưu trong Index ({relevantItems.filter((i) => i.enabled).length}/{relevantItems.length} bật):
            </div>
            {relevantItems.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-2 text-[11px] text-[#5C3A47] dark:text-[#FCEBF2] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={item.enabled}
                  onChange={() => onToggleItem(item.id)}
                  className="mt-0.5 accent-[#E58BB1] cursor-pointer shrink-0"
                />
                <span className={item.enabled ? '' : 'line-through opacity-50'}>{item.content}</span>
              </label>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-2xl bg-black/5 dark:bg-white/5 text-xs font-semibold text-[#8C4F6B] dark:text-[#E8D4DD] cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!content.trim()}
            className="px-3.5 py-2 rounded-2xl bg-[#FFF0F6] dark:bg-[#38202E] border border-[#F5C6DA] dark:border-[#523042] disabled:opacity-40 text-xs font-semibold text-[#5C3244] dark:text-[#F4C2D7] cursor-pointer"
          >
            Lưu vào Index
          </button>
          {targetMsgId && (
            <button
              type="button"
              onClick={handleSaveRegen}
              disabled={isGenerating || (!content.trim() && relevantItems.filter((i) => i.enabled).length === 0)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#E58BB1] hover:bg-[#D9779B] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer shadow-2xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{content.trim() ? 'Lưu & Regenerate' : 'Regenerate với Stage'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
