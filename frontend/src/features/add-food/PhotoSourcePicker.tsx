import type { CameraSupport } from '../../media/camera';

interface Props {
  /** null until detection finishes (a few milliseconds); Camera waits for it. */
  support: CameraSupport | null;
  /** A phone or tablet: the photo library and Files are offered apart, as the device's own pickers are. */
  touch: boolean;
  disabled: boolean;
  onTakePhoto: () => void;
  onChooseExisting: () => void;
  onChooseFile: () => void;
}

const glyph = (path: string) => (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
    <path d={path} />
  </svg>
);

/**
 * Where the photo comes from (feature 002 FR-001, laid out by 010): Camera, Choose an existing photo and Files on a
 * phone; Camera and Browse files on a desktop.
 */
export function PhotoSourcePicker({ support, touch, disabled, onTakePhoto, onChooseExisting, onChooseFile }: Props) {
  const noCamera = support === 'no-camera';
  return (
    <div className="stack">
      <div className="option-list">
        <button
          type="button"
          disabled={disabled || noCamera || support === null}
          aria-describedby={noCamera ? 'no-camera-reason' : undefined}
          onClick={onTakePhoto}
        >
          {glyph('M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z')}
          Camera
        </button>
        {touch ? (
          <>
            <button type="button" disabled={disabled} onClick={onChooseExisting}>
              {glyph('M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6')}
              Choose an existing photo
            </button>
            <button type="button" disabled={disabled} onClick={onChooseFile}>
              {glyph('M3 6h6l2 2h10v11H3z')}
              Files
            </button>
          </>
        ) : (
          <button type="button" disabled={disabled} onClick={onChooseExisting}>
            {glyph('M3 6h6l2 2h10v11H3z')}
            Browse files
          </button>
        )}
      </div>
      {support === 'camera-app' && <p className="hint">Camera opens your device&apos;s camera app.</p>}
      {noCamera && (
        <p id="no-camera-reason" className="hint">
          No camera found on this device.
        </p>
      )}
    </div>
  );
}
