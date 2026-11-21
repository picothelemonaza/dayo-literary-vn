import { useState } from 'react';
import {
  loadPromptPreset,
  savePromptPreset,
  TOGGLEABLE_SECTIONS,
  type PromptPreset,
} from './promptPreset';
import { clampVariation } from './variation';

/**
 * Prompt preset editor — the SillyTavern idea in minimal form: the prompt is data the user can
 * switch on/off and extend, instead of code that needs a developer and a deploy.
 *
 * Only sections listed in TOGGLEABLE_SECTIONS can be switched off; player-agency rules and the
 * output contract stay mandatory by design. The flag rows are additive blocks (default off).
 */
const FLAGS: Array<{ key: keyof Pick<PromptPreset, 'sonize' | 'faithMode' | 'priority' | 'bannedWords' | 'continuity' | 'randomizer'>; label: string }> = [
  { key: 'sonize', label: 'Sonize' },
  { key: 'faithMode', label: 'Faith' },
  { key: 'priority', label: 'Priority' },
  { key: 'bannedWords', label: 'Words' },
  { key: 'continuity', label: 'Continuity' },
  { key: 'randomizer', label: "Gợi ý diễn biến" },
];

function loadInitialPanelPreset(): PromptPreset {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('dayo_prompt_preset') : null;
    if (!raw) {
      return {
        disabledSections: [],
        extraInstructions: '',
        variation: 65,
        randomizer: true,
        bannedWords: true,
      };
    }
  } catch {}
  return loadPromptPreset();
}

export function PromptPresetPanel() {
  const [preset, setPreset] = useState<PromptPreset>(() => loadInitialPanelPreset());
  const [variation, setVariation] = useState<number>(() => clampVariation(loadInitialPanelPreset().variation));
  const [savedAt, setSavedAt] = useState<number>(0);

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
              commit({ ...preset, variation: nextVal > 0 ? nextVal : undefined });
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

      <textarea
        value={preset.extraInstructions}
        onChange={(e) => setPreset({ ...preset, extraInstructions: e.target.value })}
        onBlur={() => commit(preset)}
        rows={3}
        maxLength={2000}
        placeholder="Extra instructions"
        className="w-full px-2.5 py-2 text-[11px] rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] focus:outline-none focus:border-[#E58BB1] resize-y leading-relaxed text-[#5C3244] dark:text-[#F4C2D7]"
      />
    </div>
  );
}