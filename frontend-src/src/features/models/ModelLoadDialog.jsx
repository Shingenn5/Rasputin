import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Cpu, Gauge, Layers, MemoryStick, SlidersHorizontal } from "lucide-react";
import { api } from "../../api/client.js";
import { LoadPresetField } from "./LoadPresetField.jsx";
import { Modal } from "../../components/Modal.jsx";
import { displayModelName } from "../../lib/display.js";
import { firstLoadCanResolvePlacement } from "./modelEcosystem.js";

const DEFAULT_PROFILE = {
  contextLength: 8192,
  memoryMode: "gpu_preferred",
  gpuLayers: "auto",
  splitMode: "auto",
  tensorSplit: "",
  mainGpu: "",
  kvOffload: "auto",
  cacheTypeK: "",
  cacheTypeV: "",
  flashAttention: "auto",
  batchSize: 512,
  ubatchSize: 256,
  parallelSlots: 1,
  threads: "",
  threadsBatch: "",
  cpuMoe: "auto",
  nCpuMoe: "",
};
const CONTEXT_PRESETS = [2048, 4096, 8192, 16384, 32768, 65536, 131072];

function savedProfile(modelKey) {
  try {
    const value = JSON.parse(localStorage.getItem("rasputin:model-load:" + modelKey) || "null");
    return value && typeof value === "object" ? { ...DEFAULT_PROFILE, ...value } : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

function optionalNumber(value) {
  if (value === "" || value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function cleanProfile(profile) {
  return {
    contextLength: optionalNumber(profile.contextLength),
    memoryMode: profile.memoryMode,
    gpuLayers: profile.gpuLayers === "auto" ? "auto" : optionalNumber(profile.gpuLayers),
    splitMode: profile.splitMode,
    tensorSplit: profile.tensorSplit || undefined,
    mainGpu: profile.mainGpu === "" ? undefined : profile.mainGpu,
    kvOffload: profile.kvOffload,
    cacheTypeK: profile.cacheTypeK || undefined,
    cacheTypeV: profile.cacheTypeV || undefined,
    flashAttention: profile.flashAttention,
    batchSize: optionalNumber(profile.batchSize),
    ubatchSize: optionalNumber(profile.ubatchSize),
    parallelSlots: optionalNumber(profile.parallelSlots) || 1,
    threads: optionalNumber(profile.threads),
    threadsBatch: optionalNumber(profile.threadsBatch),
    cpuMoe: profile.cpuMoe,
    nCpuMoe: optionalNumber(profile.nCpuMoe),
  };
}

function Field({ label, hint, children }) {
  return (
    <label className="studio-load-field">
      <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
      {children}
    </label>
  );
}

function Select({ value, onChange, children, label }) {
  return <select className="w2-input" value={value} onChange={onChange} aria-label={label}>{children}</select>;
}

export function ModelLoadDialog({ model, models, hardware, onClose, onLoad }) {
  const [detectedHardware, setDetectedHardware] = useState(null);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [remember, setRemember] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [previewResult, setPreviewResult] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [runtimeStatus, setRuntimeStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [customContext, setCustomContext] = useState(false);

  const modelKey = model?.key || "";
  const hardwareSnapshot = hardware || detectedHardware;
  const modelName = displayModelName(model, models);
  const cleaned = useMemo(() => cleanProfile(profile), [profile]);
  const previewKey = JSON.stringify({ model, hardware: hardwareSnapshot, runtimeStatus, profile: cleaned });
  const preview = previewResult?.key === previewKey ? previewResult.value : null;
  const previewPending = !preview;

  useEffect(() => {
    if (!modelKey || hardware) return undefined;
    setDetectedHardware(null);
    const controller = new AbortController();
    api("/api/warsat/hardware?native_models=true", { signal: controller.signal })
      .then(setDetectedHardware)
      .catch((error) => { if (!controller.signal.aborted) setPreviewError(error.message || "Unable to detect hardware. Try opening Models and refreshing hardware."); });
    return () => controller.abort();
  }, [modelKey, hardware]);

  useEffect(() => {
    if (!modelKey) return;
    setLoadError("");
    const next = savedProfile(modelKey);
    setProfile(next);
    setCustomContext(!CONTEXT_PRESETS.includes(Number(next.contextLength)));
    setRemember(localStorage.getItem("rasputin:model-load:remember:" + modelKey) === "1");
  }, [modelKey]);

  useEffect(() => {
    if (!model) return undefined;
    let disposed = false;
    api("/api/runtime/llamacpp/status")
      .then((status) => { if (!disposed) setRuntimeStatus(status); })
      .catch(() => { if (!disposed) setRuntimeStatus(null); });
    return () => { disposed = true; };
  }, [modelKey]);

  useEffect(() => {
    if (!model) return undefined;
    const controller = new AbortController();
    let disposed = false;
    const timer = window.setTimeout(() => {
      setPreviewError("");
      api("/api/model-catalog/load-plan-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          profile: cleaned,
          hardware: hardwareSnapshot || {},
          model,
          modelPath: model.hostModelPath || model.host_model_path || model.path || model.model_path || model.modelPath,
          capabilities: runtimeStatus?.capabilities || runtimeStatus?.runtimeCapabilities || runtimeStatus?.runtime_capabilities || {},
        }),
      }).then((value) => {
        if (!disposed) setPreviewResult({ key: previewKey, value });
      }).catch((error) => {
        if (!disposed && error?.name !== "AbortError") setPreviewError(error?.message || "Unable to preview this load profile.");
      });
    }, 250);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [model, hardwareSnapshot, runtimeStatus, cleaned, previewKey]);

  const set = (key) => (event) => setProfile((current) => ({ ...current, [key]: event.target.value }));
  const requiredMemoryMb = preview?.resolvedSettings?.requiredMemoryMb ?? preview?.resolved_settings?.required_memory_mb;
  const provisionalFirstLoad = firstLoadCanResolvePlacement(preview, runtimeStatus, hardwareSnapshot, cleaned);
  const blocked = previewPending || Boolean(((preview?.blocked || preview?.accepted === false) && !provisionalFirstLoad) || previewError);

  const handleLoad = async () => {
    if (blocked || loading) return;
    setLoading(true);
    setLoadError("");
    try {
      if (remember) {
        localStorage.setItem("rasputin:model-load:" + modelKey, JSON.stringify(profile));
        localStorage.setItem("rasputin:model-load:remember:" + modelKey, "1");
      } else {
        localStorage.removeItem("rasputin:model-load:remember:" + modelKey);
        localStorage.removeItem("rasputin:model-load:" + modelKey);
      }
      await onLoad(model, cleaned);
      onClose();
    } catch (error) {
      setLoadError(error?.message || "Unable to load this model. Review the settings and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={Boolean(model)} onClose={onClose} title={modelName || "Load model"} size="lg" className="studio-load-modal">
      {loadError && <p role="alert" className="models-discover-error">{loadError}</p>}
      <div className="studio-load-summary">
        <div><MemoryStick size={18} /><span><small>Estimated memory</small><strong>{Number.isFinite(requiredMemoryMb) ? `${(requiredMemoryMb / 1024).toFixed(2)} GB` : "Auto-fit"}</strong></span></div>
        <div><Gauge size={18} /><span><small>Inference engine</small><strong>llama.cpp</strong></span></div>
        <div><Layers size={18} /><span><small>Placement</small><strong>{profile.memoryMode === "cpu_only" ? "System RAM" : profile.splitMode === "layer" ? "Combined GPU pool" : "Automatic"}</strong></span></div>
      </div>

      <div className="model-load-presets" role="group" aria-label="Model load presets">
        <button className="w2-button" type="button" onClick={() => { setCustomContext(false); setProfile({ ...DEFAULT_PROFILE }); }}>Automatic defaults</button>
        <button className="w2-button" type="button" onClick={() => { setCustomContext(false); setProfile((current) => ({ ...current, contextLength: 4096, batchSize: 256, ubatchSize: 128, cacheTypeK: "q8_0", cacheTypeV: "q8_0" })); }}>Lower memory</button>
        <button className="w2-button" type="button" onClick={() => setProfile((current) => ({ ...current, memoryMode: "cpu_only", gpuLayers: "0", kvOffload: "off" }))}>CPU only</button>
      </div>
      <p className="model-load-guidance">Adjust runtime settings before loading. Weight precision comes from the GGUF variant; changing it requires a different file. Placement is checked before launch.</p>
      <div className="studio-load-form">
        <Field label="Context length" hint="Larger contexts use more memory. Placement is checked for your selection.">
          <Select label="Context length preset" value={customContext ? "custom" : String(profile.contextLength)} onChange={(event) => {
            const custom = event.target.value === "custom";
            setCustomContext(custom);
            if (!custom) setProfile((current) => ({ ...current, contextLength: Number(event.target.value) }));
          }}>
            {CONTEXT_PRESETS.map((tokens) => <option key={tokens} value={tokens}>{tokens / 1024}K tokens{tokens === 8192 ? " (default)" : ""}</option>)}
            <option value="custom">Custom</option>
          </Select>
        </Field>
        {customContext && <Field label="Custom context length" hint="Enter the maximum number of tokens">
          <input className="w2-input" aria-label="Custom context length" type="number" min="512" step="512" value={profile.contextLength} onChange={set("contextLength")} />
        </Field>}
        <Field label="Memory mode" hint="Choose automatic GPU fit, pooled RAM + VRAM, or CPU only">
          <Select value={profile.memoryMode} onChange={set("memoryMode")} label="Memory mode">
            <option value="gpu_preferred">Prefer GPU automatically</option>
            <option value="hybrid">Pool system RAM and VRAM</option>
            <option value="cpu_only">System RAM / CPU only</option>
          </Select>
        </Field>
        <LoadPresetField label="GPU offload layers" hint="Auto uses the largest fitting GPU first" value={profile.gpuLayers} onChange={set("gpuLayers")}
          presets={[["auto", "Auto"], [0, "CPU only"], [16, "16"], [32, "32"], [64, "64"]]} min={0} />
        <LoadPresetField label="CPU thread pool" hint="Auto lets llama.cpp choose" value={profile.threads} onChange={set("threads")}
          presets={[["", "Auto"], [4, "4"], [8, "8"], [16, "16"]]} numeric min={1} />
        <LoadPresetField label="Evaluation batch size" hint="Prompt-processing batch" value={profile.batchSize} onChange={set("batchSize")}
          presets={[[128, "128"], [256, "256"], [512, "512"], [1024, "1024"]]} numeric min={1} />
        <LoadPresetField label="Physical batch size" hint="Micro-batch used by the runtime" value={profile.ubatchSize} onChange={set("ubatchSize")}
          presets={[[64, "64"], [128, "128"], [256, "256"], [512, "512"]]} numeric min={1} />
        <LoadPresetField label="Concurrent predictions" hint="Parallel llama.cpp slots" value={profile.parallelSlots} onChange={set("parallelSlots")}
          presets={[[1, "1"], [2, "2"], [4, "4"]]} numeric min={1} />
        <Field label="KV cache offload" hint="Move the conversation cache to GPU memory">
          <Select value={profile.kvOffload} onChange={set("kvOffload")} label="KV cache offload">
            <option value="auto">Automatic</option>
            <option value="on">On</option>
            <option value="off">Off</option>
          </Select>
        </Field>
        <LoadPresetField label="K cache quantization" hint="Cache precision: 16-bit, 8-bit or 4-bit. Custom accepts f16, q8_0 or q4_0." value={profile.cacheTypeK} onChange={set("cacheTypeK")}
          presets={[["", "Auto"], ["f16", "16-bit"], ["q8_0", "8-bit"], ["q4_0", "4-bit"]]} min={1} />
        <LoadPresetField label="V cache quantization" hint="Lower precision reduces cache memory. Custom accepts f16, q8_0 or q4_0." value={profile.cacheTypeV} onChange={set("cacheTypeV")}
          presets={[["", "Auto"], ["f16", "16-bit"], ["q8_0", "8-bit"], ["q4_0", "4-bit"]]} min={1} />
      </div>

      <button type="button" className="studio-load-advanced-toggle" aria-expanded={advanced} onClick={() => setAdvanced((value) => !value)}>
        <SlidersHorizontal size={15} /> {advanced ? "Hide advanced settings" : "Show advanced settings"}
      </button>

      {advanced && (
        <div className="studio-load-form studio-load-form-advanced">
          <Field label="GPU split mode" hint="Layer splitting pools VRAM across compatible GPUs">
            <Select value={profile.splitMode} onChange={set("splitMode")} label="GPU split mode">
              <option value="auto">Automatic</option>
              <option value="none">Single GPU</option>
              <option value="layer">Layer split / combined VRAM</option>
              <option value="row">Row split (experimental)</option>
            </Select>
          </Field>
          <LoadPresetField label="Tensor split" hint="Relative GPU weights; custom uses comma-separated values" value={profile.tensorSplit} onChange={set("tensorSplit")}
          presets={[["", "Auto"], ["1,1", "Equal: 2 GPUs"], ["1,1,1", "Equal: 3 GPUs"]]} min={1} />
          <LoadPresetField label="Main GPU" hint="Device index used for single-GPU placement" value={profile.mainGpu} onChange={set("mainGpu")}
          presets={[["", "Auto"], ["0", "GPU 0"], ["1", "GPU 1"]]} numeric min={0} />
          <Field label="Flash attention" hint="Use supported optimized attention kernels">
            <Select value={profile.flashAttention} onChange={set("flashAttention")} label="Flash attention">
              <option value="auto">Automatic</option><option value="on">On</option><option value="off">Off</option>
            </Select>
          </Field>
          <LoadPresetField label="Batch threads" hint="Threads used for prompt processing" value={profile.threadsBatch} onChange={set("threadsBatch")}
          presets={[["", "Auto"], [4, "4"], [8, "8"], [16, "16"]]} numeric min={1} />
          <Field label="CPU MoE" hint="Offload mixture-of-experts tensors when supported">
            <Select value={profile.cpuMoe} onChange={set("cpuMoe")} label="CPU MoE">
              <option value="auto">Automatic</option><option value="on">On</option><option value="off">Off</option>
            </Select>
          </Field>
        </div>
      )}

      {(preview?.deviceAllocation || preview?.device_allocation)?.length > 0 && (
        <div className="studio-load-plan">
          <strong>Planned allocation</strong>
          {(preview.deviceAllocation || preview.device_allocation).map((device, index) => (
            <span key={device.deviceId || device.device_id || index}>{device.name || "GPU " + (device.deviceId ?? device.device_id ?? index)} · {Number(device.memoryMb ?? device.memory_mb ?? device.allocatedMb ?? device.allocated_mb ?? 0).toFixed(0)} MB</span>
          ))}
        </div>
      )}

      {provisionalFirstLoad && (
        <div className="studio-load-plan" role="status">
          <strong>First-load placement check</strong>
          <span>The GPUs have enough combined free memory. Rasputin will install the matching llama.cpp runtime, confirm layer-split support, and re-check placement before launch.</span>
        </div>
      )}
      {!provisionalFirstLoad && (preview?.blockReasons || preview?.block_reasons)?.length > 0 && (
        <div className="studio-load-warning" role="alert"><AlertTriangle size={16} /><span>{(preview.blockReasons || preview.block_reasons).join(" ")}</span></div>
      )}
      {previewPending && !previewError && <p role="status">Checking placement for these settings…</p>}
      {previewError && <div className="studio-load-warning" role="alert"><AlertTriangle size={16} /><span>{previewError}</span></div>}

      {runtimeStatus?.state === "install_required" && !loading && (
        <p role="status">First load will detect your NVIDIA driver, download and verify one compatible llama.cpp runtime, then reuse it for later loads.</p>
      )}
      <p role="status" data-testid="model-warmup-status">{loading ? "Starting background load…" : "Loading continues in the background after this dialog closes. Loading status stays visible in Models and beside System status; cancel in My Models. Large models may take several minutes."}</p>
      <footer className="studio-load-footer">
        <label><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> Remember settings for this model</label>
        <span />
        <button type="button" className="w2-button" onClick={onClose}>Cancel</button>
        <button type="button" className="w2-button primary" disabled={blocked || loading} onClick={handleLoad}>
          <Cpu size={15} /> {loading ? "Starting…" : "Load model"}
        </button>
      </footer>
    </Modal>
  );
}
