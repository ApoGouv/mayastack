/**
 * The Custom Material editor's controls (UI-15 S4b): one shared "Adjust to meet contrast" switch,
 * before the background and glyph colour fields, all working on one draft (useMaterialDraft).
 *
 * - The switch reflects and sets the draft's adjustment mode, for both fields. It starts off with
 *   each mount of the draft and is never saved.
 * - The fields stay mounted across a replacement of the draft (resetToBaseline, replaceDraft):
 *   each resets its own memory, text, error and announcements on the new replacementId, so a
 *   focused control keeps its focus.
 * - Mounted by the Custom Material dialog (UI-15 S5b), which owns Reset, Apply and Cancel; it is
 *   told of invalid or incomplete hex text through onUnresolvedInputChange, so Apply can wait for it.
 */
import { useId } from 'react';
import ColorField from '@/components/inputs/ColorField';
import ToggleSwitch from '@/components/inputs/ToggleSwitch';
import type { MaterialDraftEditor, Role } from '@hooks/useMaterialDraft';

interface MaterialColorEditorProps {
  editor: MaterialDraftEditor;
  /**
   * Told when a colour's hex input starts or stops holding invalid or incomplete edited text
   * (ColorField's onHexUnresolvedChange), for an action that must wait for it, such as Apply
   */
  onUnresolvedInputChange?: (role: Role, unresolved: boolean) => void;
}

const MaterialColorEditor = ({ editor, onUnresolvedInputChange }: MaterialColorEditorProps) => {
  const hintId = `${useId()}-adjust-hint`;

  return (
    <div className="space-y-4">
      <div>
        <ToggleSwitch
          label="Adjust to meet contrast"
          value={editor.adjust}
          onChange={editor.setAdjust}
          describedBy={hintId}
        />
        <p id={hintId} className="text-sm text-fg-muted">
          Makes a small colour adjustment to meet the 3:1 contrast minimum.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorField
          role="background"
          editor={editor}
          onHexUnresolvedChange={onUnresolvedInputChange && ((unresolved) => onUnresolvedInputChange('background', unresolved))}
        />
        <ColorField
          role="glyph"
          editor={editor}
          onHexUnresolvedChange={onUnresolvedInputChange && ((unresolved) => onUnresolvedInputChange('glyph', unresolved))}
        />
      </div>
    </div>
  );
};

export default MaterialColorEditor;
