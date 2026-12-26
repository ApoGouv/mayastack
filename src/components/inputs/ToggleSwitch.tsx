import React, { useId, type HTMLAttributes, type ReactNode } from 'react';

interface ToggleSwitchProps {
  id?: string;
  label?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  /** The id of an element describing the switch, rendered as its aria-describedby */
  describedBy?: string;
  /**
   * Shown right after the label, outside it, so it is never part of the switch's name: such as a
   * decorative information icon (UI-15 S5b, CP3c)
   */
  labelAddon?: ReactNode;
  /**
   * Pointer handlers for the label and its addon together, never the switch: such as a hint shown
   * on hovering the label or its information icon, but not the switch (UI-15 S5b, CP3c)
   */
  labelAreaProps?: Pick<HTMLAttributes<HTMLSpanElement>, 'onMouseEnter' | 'onMouseLeave'>;
}

/**
 * The switch's motion (UI-15 S7): one duration and ease-out curve for the track's colour, the
 * thumb's travel and the indicator dot's colour, so the three arrive together. The global
 * reduced-motion rule (src/index.css) shortens them as every transition
 */
const SWITCH_MOTION = 'duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]';

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  id,
  value,
  label,
  onChange,
  disabled = false,
  describedBy,
  labelAddon,
  labelAreaProps,
}) => {

  const generatedId = useId();
  const switchId = id ?? `toggle-switch-${generatedId}`;
  const labelElement = label && (
    <label
      htmlFor={switchId}
      className={`text-sm text-fg-muted select-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      {label}
    </label>
  );

  return (
    <div
      className="relative inline-flex items-center justify-start gap-[0.7rem] my-[0.625rem] select-none w-full max-w-md"
    >
      <div className="flex items-center justify-between gap-4 w-full">
        {labelAddon || labelAreaProps ? (
          <span className="flex min-w-0 items-center gap-1" {...labelAreaProps}>
            {labelElement}
            {labelAddon}
          </span>
        ) : (
          labelElement
        )}
        
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={value}
          aria-describedby={describedBy}
          onClick={() => !disabled && onChange(!value)}
          disabled={disabled}
          // The control (UI-15 S7 experiment 3, refined): a transparent 66 × 22 px pill that spans
          // the knob's whole travel, so its focus ring encloses the knob instead of running behind
          // it. It draws nothing itself; the track and knob inside it do. Never clips them
          // (overflow-visible)
          className={`relative inline-flex h-5.5 w-16.5 shrink-0 items-center overflow-visible rounded-full focus-ring ${
            disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          {/* The narrow, flat 44 × 8 px track, 11 px in from each side and centred vertically
              (7 px above and below). Its background colour alone transitions */}
          <span
            data-toggle-track=""
            className={`absolute inset-x-2.75 top-1.75 h-2 rounded-full transition-[background-color] ${SWITCH_MOTION} ${
              value ? 'bg-jade' : 'bg-line-strong'
            }`}
          />
          {/* The knob: solid, theme-aware, raised. A 20 px box, centred vertically by the flex
              alignment, scaled to 22 px about its centre (the control's full height), with a soft
              drop shadow; in the dark theme, a 1 px inset rim in the decorative `line` colour
              separates it from the dark card without changing its fill. Its centre is on the
              track's start (off, 11 px) or end (on, 55 px): its box moved 1 px or 45 px (`translate`
              is not scaled), so it spans 0–22 px or 44–66 px. Positioned, so it paints over the
              track. A flex box, only to centre its indicator */}
          <span
            data-toggle-thumb=""
            className={`relative inline-flex size-5 shrink-0 transform scale-110 items-center justify-center rounded-full bg-toggle-thumb shadow-[0_2px_8px_rgb(0_0_0/0.2)] dark:inset-ring dark:inset-ring-line transition-transform ${SWITCH_MOTION} ${
              value ? "translate-x-11.25" : "translate-x-px"
            }`}
          >
            {/* The state's indicator dot (UI-15 S7): decorative, 4 px, accent-fg when on and rubine
                when off. The switch's state is its aria-checked, its thumb's place and its track.
                Scaled back by the thumb's 1.1 about its own centre, so it still shows at 4 px */}
            <span
              aria-hidden="true"
              data-toggle-indicator=""
              className={`size-1 scale-[calc(1/1.1)] rounded-full transition-[background-color] ${SWITCH_MOTION} ${value ? "bg-accent-fg" : "bg-rubine"}`}
            />
          </span>
        </button>
      </div>
    </div>
  );
};

export default ToggleSwitch;
