import React, { useState } from 'react';
import {
  Type,
  RotateCcw,
  Sparkles,
  Sliders,
  Palette,
  Sun,
  Moon,
  Check,
} from 'lucide-react';
import {
  RoleplayFormatConfig,
  DEFAULT_ROLEPLAY_FORMAT_CONFIG,
} from './types';

interface RoleplayFormatSettingsProps {
  config: RoleplayFormatConfig;
  onChange: (newConfig: RoleplayFormatConfig) => void;
  isDarkTheme?: boolean;
}

// Bảng màu preset tinh tế cho Roleplay
const COLOR_PALETTES = [
  {
    name: 'Hoa Đào (Mặc định)',
    actionLight: '#B85D82',
    actionDark: '#F4B8D1',
    dialogueLight: '#8C2550',
    dialogueDark: '#FFB8D6',
    normalLight: '#4F283B',
    normalDark: '#F7E8EF',
  },
  {
    name: 'Tím Oải Hương (Lavender)',
    actionLight: '#7E57C2',
    actionDark: '#B39DDB',
    dialogueLight: '#512DA8',
    dialogueDark: '#D1C4E9',
    normalLight: '#311B92',
    normalDark: '#EDE7F6',
  },
  {
    name: 'Mực Cổ Điển (Classic Novel)',
    actionLight: '#616161',
    actionDark: '#BDBDBD',
    dialogueLight: '#111827',
    dialogueDark: '#F9FAFB',
    normalLight: '#374151',
    normalDark: '#E5E7EB',
  },
  {
    name: 'Hoàng Hôn (Amber Sunset)',
    actionLight: '#D97706',
    actionDark: '#FCD34D',
    dialogueLight: '#B45309',
    dialogueDark: '#FDE68A',
    normalLight: '#78350F',
    normalDark: '#FEF3C7',
  },
  {
    name: 'Ngọc Bích (Emerald Calm)',
    actionLight: '#059669',
    actionDark: '#6EE7B7',
    dialogueLight: '#047857',
    dialogueDark: '#A7F3D0',
    normalLight: '#064E3B',
    normalDark: '#ECFDF5',
  },
  {
    name: 'Đại Dương (Ocean Blue)',
    actionLight: '#2563EB',
    actionDark: '#93C5FD',
    dialogueLight: '#1D4ED8',
    dialogueDark: '#BFDBFE',
    normalLight: '#1E3A8A',
    normalDark: '#EFF6FF',
  },
];

export const RoleplayFormatSettings: React.FC<RoleplayFormatSettingsProps> = ({
  config,
  onChange,
  isDarkTheme = false,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'action' | 'dialogue' | 'normal'>('all');
  const [previewTheme, setPreviewTheme] = useState<'auto' | 'light' | 'dark'>('auto');

  const activeIsDark = previewTheme === 'auto' ? isDarkTheme : previewTheme === 'dark';

  const updateSubConfig = (
    section: 'action' | 'dialogue' | 'normal',
    field: string,
    val: any
  ) => {
    const updated = {
      ...config,
      [section]: {
        ...config[section],
        [field]: val,
      },
    };
    onChange(updated);
  };

  const applyPalette = (p: (typeof COLOR_PALETTES)[0]) => {
    const updated: RoleplayFormatConfig = {
      ...config,
      action: {
        ...config.action,
        colorLight: p.actionLight,
        colorDark: p.actionDark,
      },
      dialogue: {
        ...config.dialogue,
        colorLight: p.dialogueLight,
        colorDark: p.dialogueDark,
      },
      normal: {
        ...config.normal,
        colorLight: p.normalLight,
        colorDark: p.normalDark,
      },
    };
    onChange(updated);
  };

  const handleReset = () => {
    onChange({ ...DEFAULT_ROLEPLAY_FORMAT_CONFIG });
  };

  return (
    <div className="space-y-5 text-[#5C3A47] dark:text-[#FCEBF2]">
      {/* Header & Quick Reset */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#F5C6DA] dark:border-[#523042]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#F9C6DC]/40 dark:bg-[#4A2538]/60 flex items-center justify-center text-[#B85D82] dark:text-[#F4B8D1]">
            <Type className="w-4 h-4 stroke-[2.5]" />
          </div>
          <div>
            <h4 className="text-sm font-bold tracking-tight">Định Dạng Roleplay</h4>
            <p className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0]">
              Tùy biến màu sắc, cỡ chữ và độ giãn dòng cho hành động, lời thoại và chữ thường.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="px-2.5 py-1.5 rounded-xl border border-[#F5C6DA] dark:border-[#523042] bg-white/60 dark:bg-black/20 hover:bg-[#F9C6DC]/30 dark:hover:bg-white/5 text-[11px] font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] flex items-center gap-1.5 transition-colors cursor-pointer"
          title="Khôi phục cài đặt mặc định"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Mặc định</span>
        </button>
      </div>

      {/* Live Preview Box */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold px-1">
          <span className="flex items-center gap-1.5 text-[#8C4F6B] dark:text-[#F4C2D7]">
            <Sparkles className="w-3.5 h-3.5" />
            Xem trước văn bản trực tiếp
          </span>
          <div className="flex items-center gap-1 bg-black/5 dark:bg-white/5 p-0.5 rounded-lg text-[10px]">
            <button
              type="button"
              onClick={() => setPreviewTheme('light')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-all ${
                previewTheme === 'light' ? 'bg-white text-zinc-900 shadow-2xs font-bold' : 'opacity-60'
              }`}
            >
              <Sun className="w-3 h-3 inline mr-1" />
              Sáng
            </button>
            <button
              type="button"
              onClick={() => setPreviewTheme('dark')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-all ${
                previewTheme === 'dark' ? 'bg-zinc-800 text-white shadow-2xs font-bold' : 'opacity-60'
              }`}
            >
              <Moon className="w-3 h-3 inline mr-1" />
              Tối
            </button>
            <button
              type="button"
              onClick={() => setPreviewTheme('auto')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-all ${
                previewTheme === 'auto' ? 'bg-[#F9C6DC] dark:bg-[#4A2538] font-bold text-[#5C3244] dark:text-white' : 'opacity-60'
              }`}
            >
              Auto
            </button>
          </div>
        </div>

        <div
          className={`p-4 rounded-2xl border transition-all shadow-2xs ${
            activeIsDark
              ? 'bg-[#23141E] border-[#523042] text-[#FCEBF2]'
              : 'bg-white/95 border-[#F5C6DA] text-[#4F283B]'
          }`}
          style={{
            lineHeight: config.baseLineHeight || 1.65,
          }}
        >
          {/* Normal */}
          <span
            style={{
              color: activeIsDark ? config.normal.colorDark : config.normal.colorLight,
              fontSize: `${config.normal.fontSize || config.baseFontSize}px`,
              fontStyle: config.normal.isItalic ? 'italic' : 'normal',
              fontWeight: config.normal.isBold ? 700 : 400,
            }}
          >
            Ánh hoàng hôn buông xuống căn phòng nhỏ mang theo hương hoa nhài thoang thoảng.{' '}
          </span>

          {/* Action */}
          <span
            style={{
              color: activeIsDark ? config.action.colorDark : config.action.colorLight,
              fontSize: `${config.action.fontSize || config.baseFontSize}px`,
              fontStyle: config.action.isItalic ? 'italic' : 'normal',
              fontWeight: config.action.isBold ? 700 : 400,
            }}
          >
            *Khẽ nghiêng đầu mỉm cười, đôi mắt ánh lên nét dịu dàng quen thuộc.*{' '}
          </span>

          {/* Dialogue */}
          <span
            style={{
              color: activeIsDark ? config.dialogue.colorDark : config.dialogue.colorLight,
              fontSize: `${config.dialogue.fontSize || config.baseFontSize}px`,
              fontStyle: config.dialogue.isItalic ? 'italic' : 'normal',
              fontWeight: config.dialogue.isBold ? 700 : 400,
            }}
          >
            "Cảm ơn bạn đã luôn ở đây lắng nghe mình. Hôm nay của bạn thế nào rồi?"
          </span>
        </div>
      </div>

      {/* Preset Palettes */}
      <div className="space-y-2">
        <label className="text-xs font-semibold flex items-center gap-1.5 text-[#8C4F6B] dark:text-[#F4C2D7]">
          <Palette className="w-3.5 h-3.5" />
          Bảng màu phong cách nhanh
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {COLOR_PALETTES.map((p) => {
            const isMatch =
              config.action.colorLight === p.actionLight &&
              config.dialogue.colorLight === p.dialogueLight;
            return (
              <button
                key={p.name}
                type="button"
                onClick={() => applyPalette(p)}
                className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                  isMatch
                    ? 'border-[#B85D82] dark:border-[#F4B8D1] bg-[#F9C6DC]/20 dark:bg-[#4A2538]/40 ring-1 ring-[#B85D82]'
                    : 'border-[#F5C6DA]/70 dark:border-[#523042]/70 bg-white/50 dark:bg-black/20 hover:bg-[#F9C6DC]/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold truncate">{p.name}</span>
                  {isMatch && <Check className="w-3 h-3 text-[#B85D82] dark:text-[#F4B8D1]" />}
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/10 shrink-0"
                    style={{ backgroundColor: activeIsDark ? p.actionDark : p.actionLight }}
                    title="Hành động"
                  />
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/10 shrink-0"
                    style={{ backgroundColor: activeIsDark ? p.dialogueDark : p.dialogueLight }}
                    title="Lời thoại"
                  />
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/10 shrink-0"
                    style={{ backgroundColor: activeIsDark ? p.normalDark : p.normalLight }}
                    title="Chữ thường"
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabs Chỉnh Chi Tiết */}
      <div className="space-y-4 pt-2">
        <div className="flex items-center gap-1.5 border-b border-[#F5C6DA] dark:border-[#523042] pb-1 overflow-x-auto">
          {[
            { id: 'all', label: 'Cài đặt chung' },
            { id: 'action', label: '* * Hành động' },
            { id: 'dialogue', label: '" " Thoại' },
            { id: 'normal', label: 'Chữ thường' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${
                activeTab === tab.id
                  ? 'bg-[#B85D82] dark:bg-[#F4B8D1] text-white dark:text-[#4A2538] shadow-2xs'
                  : 'text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Cài đặt chung */}
        {activeTab === 'all' && (
          <div className="space-y-4 p-3.5 rounded-2xl bg-black/5 dark:bg-white/5 border border-[#F5C6DA]/60 dark:border-[#523042]/60">
            {/* Cỡ chữ chung */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" />
                  Cỡ chữ chung
                </span>
                <span className="font-mono font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                  {config.baseFontSize || 15}px
                </span>
              </div>
              <input
                type="range"
                min={12}
                max={22}
                step={0.5}
                value={config.baseFontSize || 15}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  onChange({
                    ...config,
                    baseFontSize: val,
                    action: { ...config.action, fontSize: Math.max(11, val - 0.5) },
                    dialogue: { ...config.dialogue, fontSize: Math.min(24, val + 0.5) },
                    normal: { ...config.normal, fontSize: val },
                  });
                }}
                className="w-full accent-[#B85D82] cursor-pointer"
              />
            </div>

            {/* Khoảng cách dòng chung */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" />
                  Khoảng cách dòng (Line Height)
                </span>
                <span className="font-mono font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                  {config.baseLineHeight || 1.65}x
                </span>
              </div>
              <input
                type="range"
                min={1.2}
                max={2.4}
                step={0.05}
                value={config.baseLineHeight || 1.65}
                onChange={(e) => onChange({ ...config, baseLineHeight: parseFloat(e.target.value) })}
                className="w-full accent-[#B85D82] cursor-pointer"
              />
            </div>
          </div>
        )}

        {/* Tab 2: Hành động (* *) */}
        {activeTab === 'action' && (
          <div className="space-y-4 p-3.5 rounded-2xl bg-black/5 dark:bg-white/5 border border-[#F5C6DA]/60 dark:border-[#523042]/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                Định dạng Hành động (*nội dung*)
              </span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.action.isItalic}
                    onChange={(e) => updateSubConfig('action', 'isItalic', e.target.checked)}
                    className="accent-[#B85D82] rounded"
                  />
                  <span>In nghiêng</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.action.isBold}
                    onChange={(e) => updateSubConfig('action', 'isBold', e.target.checked)}
                    className="accent-[#B85D82] rounded"
                  />
                  <span>In đậm</span>
                </label>
              </div>
            </div>

            {/* Cỡ chữ */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span>Cỡ chữ hành động</span>
                <span className="font-mono font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                  {config.action.fontSize || config.baseFontSize || 14.5}px
                </span>
              </div>
              <input
                type="range"
                min={11}
                max={24}
                step={0.5}
                value={config.action.fontSize || config.baseFontSize || 14.5}
                onChange={(e) => updateSubConfig('action', 'fontSize', parseFloat(e.target.value))}
                className="w-full accent-[#B85D82] cursor-pointer"
              />
            </div>

            {/* Màu sắc Light & Dark */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1 text-[#8C4F6B] dark:text-[#F4C2D7]">
                  <Sun className="w-3 h-3" /> Màu theme sáng
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.action.colorLight}
                    onChange={(e) => updateSubConfig('action', 'colorLight', e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer border border-[#F5C6DA] p-0.5 bg-white"
                  />
                  <input
                    type="text"
                    value={config.action.colorLight}
                    onChange={(e) => updateSubConfig('action', 'colorLight', e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-mono rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-[#1E1119]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1 text-[#8C4F6B] dark:text-[#F4C2D7]">
                  <Moon className="w-3 h-3" /> Màu theme tối
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.action.colorDark}
                    onChange={(e) => updateSubConfig('action', 'colorDark', e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer border border-[#523042] p-0.5 bg-[#281722]"
                  />
                  <input
                    type="text"
                    value={config.action.colorDark}
                    onChange={(e) => updateSubConfig('action', 'colorDark', e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-mono rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-[#1E1119]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Thoại (" ") */}
        {activeTab === 'dialogue' && (
          <div className="space-y-4 p-3.5 rounded-2xl bg-black/5 dark:bg-white/5 border border-[#F5C6DA]/60 dark:border-[#523042]/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                Định dạng Lời thoại ("nội dung")
              </span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.dialogue.isBold}
                    onChange={(e) => updateSubConfig('dialogue', 'isBold', e.target.checked)}
                    className="accent-[#B85D82] rounded"
                  />
                  <span>In đậm</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.dialogue.isItalic}
                    onChange={(e) => updateSubConfig('dialogue', 'isItalic', e.target.checked)}
                    className="accent-[#B85D82] rounded"
                  />
                  <span>In nghiêng</span>
                </label>
              </div>
            </div>

            {/* Cỡ chữ */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span>Cỡ chữ lời thoại</span>
                <span className="font-mono font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                  {config.dialogue.fontSize || config.baseFontSize || 15.5}px
                </span>
              </div>
              <input
                type="range"
                min={11}
                max={24}
                step={0.5}
                value={config.dialogue.fontSize || config.baseFontSize || 15.5}
                onChange={(e) => updateSubConfig('dialogue', 'fontSize', parseFloat(e.target.value))}
                className="w-full accent-[#B85D82] cursor-pointer"
              />
            </div>

            {/* Màu sắc Light & Dark */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1 text-[#8C4F6B] dark:text-[#F4C2D7]">
                  <Sun className="w-3 h-3" /> Màu theme sáng
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.dialogue.colorLight}
                    onChange={(e) => updateSubConfig('dialogue', 'colorLight', e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer border border-[#F5C6DA] p-0.5 bg-white"
                  />
                  <input
                    type="text"
                    value={config.dialogue.colorLight}
                    onChange={(e) => updateSubConfig('dialogue', 'colorLight', e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-mono rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-[#1E1119]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1 text-[#8C4F6B] dark:text-[#F4C2D7]">
                  <Moon className="w-3 h-3" /> Màu theme tối
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.dialogue.colorDark}
                    onChange={(e) => updateSubConfig('dialogue', 'colorDark', e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer border border-[#523042] p-0.5 bg-[#281722]"
                  />
                  <input
                    type="text"
                    value={config.dialogue.colorDark}
                    onChange={(e) => updateSubConfig('dialogue', 'colorDark', e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-mono rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-[#1E1119]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Chữ thường (Dẫn truyện) */}
        {activeTab === 'normal' && (
          <div className="space-y-4 p-3.5 rounded-2xl bg-black/5 dark:bg-white/5 border border-[#F5C6DA]/60 dark:border-[#523042]/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                Định dạng Chữ thường (Dẫn truyện)
              </span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.normal.isItalic}
                    onChange={(e) => updateSubConfig('normal', 'isItalic', e.target.checked)}
                    className="accent-[#B85D82] rounded"
                  />
                  <span>In nghiêng</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.normal.isBold}
                    onChange={(e) => updateSubConfig('normal', 'isBold', e.target.checked)}
                    className="accent-[#B85D82] rounded"
                  />
                  <span>In đậm</span>
                </label>
              </div>
            </div>

            {/* Cỡ chữ */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span>Cỡ chữ thường</span>
                <span className="font-mono font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                  {config.normal.fontSize || config.baseFontSize || 15}px
                </span>
              </div>
              <input
                type="range"
                min={11}
                max={24}
                step={0.5}
                value={config.normal.fontSize || config.baseFontSize || 15}
                onChange={(e) => updateSubConfig('normal', 'fontSize', parseFloat(e.target.value))}
                className="w-full accent-[#B85D82] cursor-pointer"
              />
            </div>

            {/* Màu sắc Light & Dark */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1 text-[#8C4F6B] dark:text-[#F4C2D7]">
                  <Sun className="w-3 h-3" /> Màu theme sáng
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.normal.colorLight}
                    onChange={(e) => updateSubConfig('normal', 'colorLight', e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer border border-[#F5C6DA] p-0.5 bg-white"
                  />
                  <input
                    type="text"
                    value={config.normal.colorLight}
                    onChange={(e) => updateSubConfig('normal', 'colorLight', e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-mono rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-[#1E1119]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1 text-[#8C4F6B] dark:text-[#F4C2D7]">
                  <Moon className="w-3 h-3" /> Màu theme tối
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={config.normal.colorDark}
                    onChange={(e) => updateSubConfig('normal', 'colorDark', e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer border border-[#523042] p-0.5 bg-[#281722]"
                  />
                  <input
                    type="text"
                    value={config.normal.colorDark}
                    onChange={(e) => updateSubConfig('normal', 'colorDark', e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-mono rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-[#1E1119]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
