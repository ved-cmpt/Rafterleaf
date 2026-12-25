import { useState } from 'react';
import type { SourceKey } from '../domain/evidence';
import { Citation } from './Citation';
import type { OpenSource } from './Investigation';

/** Asks for the equipment tag. Nothing is chosen in advance. */
export function TagChoice({ orderId, zone, choices, open, selected, busy = false, onConfirm }: {
  orderId: string;
  zone: string;
  choices: { tag: string; description: string; source: SourceKey }[];
  open: OpenSource;
  selected: SourceKey;
  busy?: boolean;
  onConfirm: (tag: string) => void;
}) {
  const [tag, setTag] = useState<string | null>(null);
  return (
    <form
      className="ask"
      onSubmit={(e) => {
        e.preventDefault();
        if (tag) onConfirm(tag);
      }}
    >
      <fieldset>
        <legend>Which equipment tag should I use for the follow-up?</legend>
        <p>
          Zone {zone} has {choices.length} assets and no record says which one {orderId} is for. You need to confirm it.
        </p>
        {choices.map((asset) => (
          <div key={asset.tag} className="choice">
            <label>
              <input type="radio" name="tag" value={asset.tag} checked={tag === asset.tag} onChange={() => setTag(asset.tag)} />
              <span><strong>{asset.tag}</strong> {asset.description}</span>
            </label>
            <Citation source={asset.source} open={open} selected={selected} />
          </div>
        ))}
        {orderId === 'WO-1042' && (
          <p className="hint">For this walkthrough: Alex has checked the pump, and its nameplate reads P-204.</p>
        )}
      </fieldset>
      <button type="submit" className="btn primary" disabled={!tag || busy}>{tag ? `Confirm ${tag}` : 'Confirm tag'}</button>
    </form>
  );
}
