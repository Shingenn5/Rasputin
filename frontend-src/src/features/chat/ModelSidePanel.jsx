import { useId, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";

import { Modal } from "../../components/Modal.jsx";
import { filterChatModels } from "./chatModelChoices.js";

const actions = { ready: "Ready", loading: "Loading…", stopping: "Stopping…", downloaded: "Load model", unchecked: "Untested" };

export function ModelSidePanel({ panelRef, choices, selectedModel, setSelectedModel, close, onOpenModels, onDiscover, onLoadModel, returnFocusRef }) {
  const [query, setQuery] = useState("");
  const filterId = useId();
  const searchRef = useRef(null);
  const items = filterChatModels(choices, query);
  const listRef = useRef(null);

  function handleNavigation(event) {
    if (event.nativeEvent.isComposing) return;
    const fromSearch = event.target === searchRef.current;
    const rows = Array.from(listRef.current.querySelectorAll("button:enabled"));
    if (fromSearch && event.key === "Enter" && items.length === 1 && rows.length === 1) {
      event.preventDefault();
      rows[0].click();
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(event.key) || !rows.length) return;
    const index = rows.indexOf(event.target);
    if (index === -1 && !fromSearch) return;
    event.preventDefault();
    if (event.key === "ArrowDown") rows[Math.min(index + 1, rows.length - 1)].focus();
    else if (fromSearch) rows.at(-1).focus();
    else (rows[index - 1] || searchRef.current).focus();
  }
  return (
    <Modal open onClose={close} title="Select a model to load" size="lg" className="studio-model-picker ras-studio-overlay" initialFocusRef={searchRef} returnFocusRef={returnFocusRef}>
      <div ref={panelRef} data-testid="model-side-panel" onKeyDown={handleNavigation}>
        <div className="studio-model-picker-search">
          <label htmlFor={filterId} className="sr-only">Filter available models</label>
          <Search size={16} aria-hidden="true" />
          <input ref={searchRef} id={filterId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, source or role" />
          {query && <button type="button" className="studio-model-filter-clear" aria-label="Clear model filter" onClick={() => { setQuery(""); searchRef.current?.focus(); }}><X size={15} aria-hidden="true" /></button>}
        </div>
        <div className="studio-model-picker-head"><strong>Your models</strong><span role="status">{items.filter(item => item.state === "ready").length} ready · {items.length} shown</span></div>
        <div ref={listRef} className="studio-model-picker-list">
          {!items.length && (
            <p className="model-panel-empty" role="status">
              {choices.length
                ? "No available chat model matches this search. Try another name or clear the filter."
                : "No chat models are ready or downloaded yet."}
            </p>
          )}
          {items.map(({ model, name, detail, state }) => {
            const selected = model.key === selectedModel;
            return (
              <button
                key={model.key}
                type="button"
                className={selected ? "model-choice is-active" : "model-choice"}
                data-testid="model-option"
                aria-pressed={selected}
                disabled={state === "loading" || state === "stopping" || state === "unchecked"}
                onClick={() => state === "downloaded" ? onLoadModel(model) : setSelectedModel(model.key)}
              >
                <span className={"model-choice-status status-" + (state === "ready" ? "reachable" : state)} aria-hidden="true" />
                <span>
                  <strong>{name}</strong>
                  {detail && <small>{detail}</small>}
                </span>
                <em>{actions[state]}</em>
                <Check size={17} className="model-choice-check" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <footer className="studio-model-picker-footer">
          {!onOpenModels && !choices.length && <span>Ask an administrator to load a model.</span>}
          {onDiscover && <button type="button" className="w2-button" onClick={() => { close(); onDiscover(); }}>Browse Model Hub</button>}
          {onOpenModels && <button type="button" className="w2-button" onClick={() => { close(); onOpenModels(); }}>Manage models</button>}
        </footer>
      </div>
    </Modal>
  );
}
