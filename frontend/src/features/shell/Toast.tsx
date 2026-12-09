import { useEffect, useState } from 'react';

export interface ToastMessage {
  /** Rises with each message, so the same words shown twice still restart the timer. */
  id: number;
  text: string;
  /** Takes back what was just done, e.g. a one-tap log (010). */
  undo?: () => Promise<void>;
}

const SHOWN_MS = 6000;

/** A short confirmation above the tab bar, read out politely, gone after a few seconds. */
export function Toast({ message, onDone }: { message: ToastMessage | null; onDone: () => void }) {
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onDone, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [message, onDone]);

  if (!message) return null;

  const undo = async () => {
    if (!message.undo) return;
    setUndoing(true);
    try {
      await message.undo();
    } finally {
      setUndoing(false);
      onDone();
    }
  };

  return (
    <div role="status" className="toast">
      <span>{message.text}</span>
      {message.undo && (
        <button type="button" className="toast-undo" disabled={undoing} onClick={() => void undo()}>
          Undo
        </button>
      )}
    </div>
  );
}
