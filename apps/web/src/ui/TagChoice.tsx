import { useState } from 'react';
import type { SourceKey } from '../domain/evidence';
import { Citation, type Sourcing } from './Citation';

const WALKTHROUGH = 'WO-1042';

/** Asks for the equipment tag. Nothing is chosen in advance. */
export function TagChoice({ orderId, choices, sourcing, disabled, keep, onKeep, onConfirm, picked = null }: {
  orderId: string;
  choices: { tag: string; description: string; source: SourceKey }[];
  sourcing: Sourcing;
  disabled: boolean;
  /** The tag confirmed before, when it is being changed. */
  keep: string | null;
  onKeep: () => void;
  onConfirm: (tag: string) => void;
  /** Only for a picture of the card, which nobody can click. */
  picked?: string | null;
}) {
  const [tag, setTag] = useState<string | null>(picked);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (tag) onConfirm(tag);
      }}
    >
      <fieldset className="follow-choices">
        <legend>The order does not say, so you choose.</legend>
        {choices.map((asset) => (
          <div key={asset.tag} className="follow-choice">
            <label>
              <input type="radio" name="tag" value={asset.tag} checked={tag === asset.tag} onChange={() => setTag(asset.tag)} />
              <span><b>{asset.tag}</b> <span>{asset.description}</span></span>
            </label>
            <Citation source={asset.source} iconOnly {...sourcing} />
          </div>
        ))}
      </fieldset>
      {orderId === WALKTHROUGH && (
        <p className="follow-hint">For this walkthrough: Alex has checked the pump, and its nameplate reads P-204.</p>
      )}
      <div className="act">
        <button type="submit" className="btn primary" disabled={!tag || disabled}>{tag ? `Confirm ${tag}` : 'Confirm tag'}</button>
        {keep && <button type="button" className="btn" onClick={onKeep}>Keep {keep}</button>}
        {!keep && !tag && <p>Needed before you can send: equipment tag.</p>}
      </div>
    </form>
  );
}
