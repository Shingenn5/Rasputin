import { useState } from "react";

export function LoadPresetField({ label, hint, value, onChange, presets, numeric = false, min = 1 }) {
  const [custom, setCustom] = useState(false);
  const matched = presets.some(([preset]) => String(preset) === String(value));
  const showCustom = custom || !matched;
  return (
    <div className="studio-load-field">
      <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
      <div className="model-load-presets" role="group" aria-label={`${label} presets`}>
        {presets.map(([preset, name]) => (
          <button key={preset} className={`w2-button${!showCustom && String(value) === String(preset) ? " primary" : ""}`}
            type="button" aria-pressed={!showCustom && String(value) === String(preset)}
            onClick={() => { setCustom(false); onChange({ target: { value: preset } }); }}>{name}</button>
        ))}
        <button className={`w2-button${showCustom ? " primary" : ""}`} type="button" aria-pressed={showCustom}
          onClick={() => setCustom(true)}>Custom</button>
      </div>
      {showCustom && <input className="w2-input" aria-label={`Custom ${label.toLowerCase()}`}
        type={numeric ? "number" : "text"} min={numeric ? min : undefined} step={numeric ? 1 : undefined}
        value={value} onChange={onChange} />}
    </div>
  );
}
