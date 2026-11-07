import { LoaderCircle } from "lucide-react";
import { displayModelName, runtimeStatus } from "../../lib/display.js";

export function loadingModels(models = []) {
  return models.filter((model) => model.loadStatus || model.load_status
    || ["starting", "loading", "warming", "stopping"].includes(runtimeStatus(model)));
}

export function ModelLoadingStatus({ models = [] }) {
  const pending = loadingModels(models);
  if (!pending.length) return null;
  return (
    <div className="studio-load-plan" role="status" aria-live="polite" data-testid="model-loading-status">
      {pending.map((model) => {
        const stopping = (model.loadStatus || model.load_status)?.status === "stopping" || runtimeStatus(model) === "stopping";
        return <div key={model.key} className="flex min-w-0 items-center gap-2">
          <LoaderCircle size={18} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
          <span className="min-w-0 break-words"><strong>{stopping ? "Cancelling load" : "Loading model"}: {displayModelName(model, models)}</strong><br />
            {stopping ? "Waiting for the model process to stop." : "Preparing the runtime and model. Large models may take several minutes. Cancel loading in My Models."}</span>
        </div>;
      })}
    </div>
  );
}
