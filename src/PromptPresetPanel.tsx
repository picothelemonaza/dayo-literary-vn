import { useState } from 'react';
import {
  loadRoleplayPromptPreset,
  savePromptPreset,
  TOGGLEABLE_SECTIONS,
  type PromptPreset,
} from './promptPreset';
import { INTERACTION_STYLE_OPTIONS, type InteractionStyleId } from './faithMagnusPrompt';
import { LIFE_ASPECT_MODULES } from './randomizer';
import { clampVariation } from './variation';

/**
 * Prompt preset editor — the SillyTavern idea in minimal form: the prompt is data the user can
 * switch on/off and extend, instead of code that needs a developer and a deploy.
 *
 * Only sections listed in TOGGLEABLE_SECTIONS can be switched off; player-agency rules and the
 * output contract stay mandatory by design. The flag rows are additive blocks (default off).
 */
const FLAGS: Array<{
  key: keyof Pick<
    PromptPreset,
    'faithMagnus' | 'sonize' | 'faithMode' | 'priority' | 'bannedWords' | 'continuity' | 'randomizer'
  >;
  label: string;
}> = [
  { key: 'faithMagnus', label: 'FaithMagnus (Tâm lý & Đa nhân vật)' },
  { key: 'faithMode', label: 'Faith (*...* & Nội tâm)' },
  { key: 'randomizer', label: 'Life Randomizer (12 khía cạnh)' },
  { key: 'sonize', label: 'Sonize' },
  { key: 'priority', label: 'Priority' },
  { key: 'bannedWords', label: 'Words' },
  { key: 'continuity', label: 'Continuity' },
];

export function PromptPresetPanel() {
  const [preset, setPreset] = useState<PromptPreset>(() => loadRoleplayPromptPreset(false));
  const [variation, setVariation] = useState<number>(() =>
    clampVariation(loadRoleplayPromptPreset(false).variation),
  );
  const [savedAt, setSavedAt] = useState<number>(0);
  const [showAspects, setShowAspects] = useState<boolean>(false);

  const commit = (next: PromptPreset) => {
    setPreset(next);
    savePromptPreset(next);
    setSavedAt(Date.now());
  };

  const toggleSection = (id: string) => {
    const disabled = preset.disabledSections.includes(id)
      ? preset.disabledSections.filter((item) => item !== id)
      : [...preset.disabledSections, id];
    commit({ ...preset, disabledSections: disabled });
  };

  const disabledAspects = new Set(preset.disabledLifeAspects || []);
  const activeAspectCount = LIFE_ASPECT_MODULES.length - disabledAspects.size;

  const toggleLifeAspect = (aspectId: string) => {
    const nextDisabled = new Set(preset.disabledLifeAspects || []);
    if (nextDisabled.has(aspectId)) {
      nextDisabled.delete(aspectId);
    } else {
      nextDisabled.add(aspectId);
    }
    const list = [...nextDisabled];
    const nextPreset: PromptPreset = { ...preset };
    if (list.length > 0) {
      nextPreset.disabledLifeAspects = list;
    } else {
      delete nextPreset.disabledLifeAspects;
    }
    commit(nextPreset);
  };

  const enableAllLifeAspects = () => {
    const nextPreset: PromptPreset = { ...preset };
    delete nextPreset.disabledLifeAspects;
    commit(nextPreset);
  };

  return (
    <div className="pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
      <div className="flex justify-between items-center mb-1.5">
        <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7] text-xs">Prompt preset</span>
        <span className="text-[10px] text-[#A87289]">
          {savedAt > 0 ? 'Saved' : preset.disabledSections.length > 0 ? 'Custom' : 'Default'}
        </span>
      </div>

      <div className="flex flex-col gap-1 mb-2">
        {FLAGS.map(({ key, label }) => (
          <label
            key={key}
            className="flex items-center gap-2 text-[11px] text-[#6E4253] dark:text-[#E7B9CE] cursor-pointer"
          >
            <input
              type="checkbox"
              checked={preset[key] === true}
              onChange={() => commit({ ...preset, [key]: preset[key] !== true })}
              className="accent-[#E895B7] cursor-pointer"
            />
            <span>{label}</span>
          </label>
        ))}

        <div className="flex items-center gap-2 text-[11px] text-[#6E4253] dark:text-[#E7B9CE] py-0.5">
          <span className="shrink-0">Tương tác:</span>
          <select
            value={preset.interactionStyle || 'natural'}
            onChange={(e) =>
              commit({ ...preset, interactionStyle: e.target.value as InteractionStyleId })
            }
            className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] rounded-lg bg-white dark:bg-[#1C1018] border border-[#F5C6DA] dark:border-[#523042] text-[#5C3244] dark:text-[#F4C2D7] focus:outline-none focus:border-[#E58BB1] cursor-pointer"
          >
            {INTERACTION_STYLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {preset.randomizer === true && (
          <div className="my-1 rounded-xl border border-[#F5C6DA]/80 dark:border-[#523042] bg-white/60 dark:bg-white/5 p-1.5">
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => setShowAspects((prev) => !prev)}
                className="text-[11px] font-medium text-[#6E4253] dark:text-[#F4C2D7] hover:underline cursor-pointer text-left"
              >
                {showAspects ? '▾' : '▸'} Khía cạnh đời sống ({activeAspectCount}/
                {LIFE_ASPECT_MODULES.length})
              </button>
              {disabledAspects.size > 0 && (
                <button
                  type="button"
                  onClick={enableAllLifeAspects}
                  className="text-[10px] text-[#B85680] dark:text-[#F4C2D7] hover:underline cursor-pointer"
                >
                  Bật đủ {LIFE_ASPECT_MODULES.length}
                </button>
              )}
            </div>
            {showAspects && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {LIFE_ASPECT_MODULES.map((aspect) => {
                  const active = !disabledAspects.has(aspect.id);
                  return (
                    <button
                      key={aspect.id}
                      type="button"
                      title={aspect.description}
                      onClick={() => toggleLifeAspect(aspect.id)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FCE7F1] dark:bg-[#4B273A] border-[#E895B7] text-[#5C3244] dark:text-[#F7D4E3]'
                          : 'bg-transparent border-[#E5D2DB] dark:border-[#3D2532] text-[#A87289] line-through opacity-65'
                      }`}
                    >
                      {aspect.shortLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <label className="flex items-center gap-2 text-[11px] text-[#6E4253] dark:text-[#E7B9CE]">
          <span>Variation</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={variation}
            onChange={(e) => {
              const nextVal = Number(e.target.value);
              setVariation(nextVal);
              commit({ ...preset, variation: nextVal });
            }}
            className="flex-1 accent-[#E895B7] cursor-pointer"
          />
          <span className="tabular-nums w-8 text-right">{variation}</span>
        </label>
        {TOGGLEABLE_SECTIONS.map((id) => {
          const disabled = preset.disabledSections.includes(id);
          return (
            <label
              key={id}
              className="flex items-center gap-2 text-[11px] text-[#6E4253] dark:text-[#E7B9CE] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={!disabled}
                onChange={() => toggleSection(id)}
                className="accent-[#E895B7] cursor-pointer"
              />
              <span>{id}</span>
            </label>
          );
        })}
      </div>

      <div className="mb-2">
        <label className="block text-[10px] font-medium text-[#8C4E68] dark:text-[#E0B2C7] mb-1">
          Khóa xưng hô cố định (tùy chọn)
        </label>
        <input
          type="text"
          value={preset.pronounLock || ''}
          onChange={(e) => {
            const val = e.target.value.slice(0, 400);
            const nextPreset: PromptPreset = { ...preset };
            if (val.trim()) nextPreset.pronounLock = val;
            else delete nextPreset.pronounLock;
            commit(nextPreset);
          }}
          maxLength={400}
          placeholder="VD: Cảnh Thần xưng em - gọi chị; ngôi kể gọi Linh là cô"
          className="w-full px-2.5 py-1.5 text-[11px] rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] focus:outline-none focus:border-[#E58BB1] text-[#5C3244] dark:text-[#F4C2D7]"
        />
      </div>

      <textarea
        value={preset.extraInstructions}
        onChange={(e) => commit({ ...preset, extraInstructions: e.target.value })}
        onBlur={() => commit(preset)}
        rows={3}
        maxLength={2000}
        placeholder="Extra instructions"
        className="w-full px-2.5 py-2 text-[11px] rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] focus:outline-none focus:border-[#E58BB1] resize-y leading-relaxed text-[#5C3244] dark:text-[#F4C2D7]"
      />
    </div>
  );
}
