import { Info } from '@components/icons/Info';
import type { HintAnchorProps } from '@hooks/useHintTooltip';

/**
 * The small circled-information icon after a label (UI-15 S5b, CP3c): decorative, never focusable,
 * and its hint's tooltip anchor (useHintTooltip)
 */
export default function HintIcon({ anchor }: { anchor: HintAnchorProps }) {
  return <Info aria-hidden="true" data-hint-icon="" className="size-3.5 shrink-0 text-fg-muted" {...anchor} />;
}
