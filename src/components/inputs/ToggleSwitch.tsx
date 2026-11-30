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
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus-ring ${
            value ? 'bg-jade' : 'bg-line-strong'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-toggle-thumb transition-transform ${
              value ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>
    </div>
  );
};

export default ToggleSwitch;
