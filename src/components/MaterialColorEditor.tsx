/**
 * The Custom Material editor's controls (UI-15 S4b): one shared "Adjust to meet contrast" switch,
 * before the background and glyph colour fields, all working on one draft (useMaterialDraft).
 *
 * - The switch reflects and sets the draft's adjustment mode, for both fields. It starts off with
 *   each mount of the draft and is never saved.
 * - The fields stay mounted across a replacement of the draft (resetToBaseline, replaceDraft):
 *   each resets its own memory, text, error and announcements on the new replacementId, so a
 *   focused control keeps its focus.
 * - Not mounted in the application yet: the dialog, preview, Reset, Apply and Cancel are S5b's.
 */
import { useId } from 'react';
import ColorField from '@/components/inputs/ColorField';
import ToggleSwitch from '@/components/inputs/ToggleSwitch';
import type { MaterialDraftEditor } from '@hooks/useMaterialDraft';

interface MaterialColorEditorProps {
  editor: MaterialDraftEditor;
}

const MaterialColorEditor = ({ editor }: MaterialColorEditorProps) => {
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
          Changes the colour you pick as little as possible, keeping its hue.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorField role="background" editor={editor} />
        <ColorField role="glyph" editor={editor} />
      </div>
    </div>
  );
};

export default MaterialColorEditor;
