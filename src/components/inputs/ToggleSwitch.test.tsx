// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ToggleSwitch from './ToggleSwitch';

afterEach(cleanup);

describe('ToggleSwitch', () => {
  it('without describedBy: a labelled switch with no aria-describedby', () => {
    const onChange = vi.fn();
    render(<ToggleSwitch label="Show Grid:" value={false} onChange={onChange} />);
    const toggle = screen.getByRole('switch', { name: 'Show Grid:' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.hasAttribute('aria-describedby')).toBe(false);

    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('turns off when on', () => {
    const onChange = vi.fn();
    render(<ToggleSwitch label="Show Grid:" value onChange={onChange} />);
    const toggle = screen.getByRole('switch', { name: 'Show Grid:' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('with describedBy: aria-describedby names the given element, which describes the switch', () => {
    render(
      <>
        <ToggleSwitch label="Adjust" value={false} onChange={() => {}} describedBy="hint" />
        <p id="hint">A description.</p>
      </>,
    );
    const toggle = screen.getByRole('switch', { name: 'Adjust' });
    expect(toggle.getAttribute('aria-describedby')).toBe('hint');
    expect(document.getElementById(toggle.getAttribute('aria-describedby')!)?.textContent).toBe('A description.');
  });

  it('with labelAddon: shows it after the label, outside it, so the name and the switch are unchanged (UI-15 S5b, CP3c)', () => {
    const onChange = vi.fn();
    render(
      <ToggleSwitch
        label="Adjust"
        value={false}
        onChange={onChange}
        describedBy="hint"
        labelAddon={<svg data-testid="addon" aria-hidden="true" />}
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Adjust' });
    const label = document.querySelector('label')!;
    const addon = screen.getByTestId('addon');
    expect(label.textContent).toBe('Adjust');
    expect(label.contains(addon)).toBe(false);
    expect(label.compareDocumentPosition(addon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.getAttribute('aria-describedby')).toBe('hint');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
    // Clicking the label still operates the switch
    fireEvent.click(label);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('without labelAddon: the label alone, as before', () => {
    render(<ToggleSwitch label="Show Grid:" value={false} onChange={() => {}} />);
    const label = document.querySelector('label')!;
    expect(label.parentElement!.className).toContain('justify-between');
  });

  it('with labelAreaProps: pointer handlers on the label and addon together, never the switch (UI-15 S5b, CP3c refinements)', () => {
    const onMouseEnter = vi.fn();
    const onMouseLeave = vi.fn();
    const onChange = vi.fn();
    render(
      <ToggleSwitch
        label="Adjust"
        value={false}
        onChange={onChange}
        labelAddon={<svg data-testid="addon" aria-hidden="true" />}
        labelAreaProps={{ onMouseEnter, onMouseLeave }}
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Adjust' });
    const label = document.querySelector('label')!;
    const area = label.parentElement!;
    expect(area.contains(screen.getByTestId('addon'))).toBe(true);
    expect(area.contains(toggle)).toBe(false);

    // The switch: neither handler
    fireEvent.mouseEnter(toggle);
    fireEvent.mouseLeave(toggle);
    expect(onMouseEnter).not.toHaveBeenCalled();
    expect(onMouseLeave).not.toHaveBeenCalled();
    // The label, then the addon, within the same area: entered once, left once
    fireEvent.mouseEnter(label);
    fireEvent.mouseLeave(area);
    expect(onMouseEnter).toHaveBeenCalledTimes(1);
    expect(onMouseLeave).toHaveBeenCalledTimes(1);
    fireEvent.mouseEnter(screen.getByTestId('addon'));
    expect(onMouseEnter).toHaveBeenCalledTimes(2);
    // The switch still works, and its name is the label alone
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  describe('the thumb’s indicator dot (UI-15 S7)', () => {
    /** The switch's visual parts: its track, its thumb (the knob) and the thumb's dot */
    const partsOf = (toggle: HTMLElement) => {
      const track = toggle.querySelector<HTMLElement>('[data-toggle-track]')!;
      const thumb = toggle.querySelector<HTMLElement>('[data-toggle-thumb]')!;
      return { track, thumb, dot: thumb.querySelector<HTMLElement>('[data-toggle-indicator]')! };
    };
    const classesOf = (element: Element) => [...element.classList];

    it.each([
      // The knob's centre on the 44 px track's start (off, 11 px into the 66 px control) or end
      // (on, 55 px): its 20 px box moved 1 px (centre 11) or 45 px (centre 55)
      [false, 'bg-rubine', 'bg-accent-fg', 'translate-x-px'],
      [true, 'bg-accent-fg', 'bg-rubine', 'translate-x-11.25'],
    ])('on %s: a decorative 4 px dot, centred in the solid thumb, in its state’s colour', (value, colour, other, place) => {
      render(<ToggleSwitch label="Show Grid:" value={value} onChange={() => {}} />);
      const toggle = screen.getByRole('switch', { name: 'Show Grid:' });
      const { track, thumb, dot } = partsOf(toggle);
      expect(dot).not.toBeNull();
      expect(dot.getAttribute('aria-hidden')).toBe('true');
      expect(dot.textContent).toBe('');
      // 4 px, scaled back by the thumb's 1.1 so it shows at 4 px
      expect(classesOf(dot)).toEqual(expect.arrayContaining(['size-1', 'scale-[calc(1/1.1)]', 'rounded-full', colour]));
      expect(classesOf(dot)).not.toContain(other);
      // The thumb: a 20 px box scaled by 1.1, solid, centring the dot, in its state's place
      expect(classesOf(thumb)).toEqual(
        expect.arrayContaining(['size-5', 'scale-110', 'rounded-full', 'bg-toggle-thumb', 'items-center', 'justify-center', place])
      );
      expect(thumb.children).toHaveLength(1);
      // The narrow 44 × 8 px track, 11 px in from each side and 7 px down, in its state's colour
      expect(classesOf(track)).toEqual(
        expect.arrayContaining(['absolute', 'inset-x-2.75', 'top-1.75', 'h-2', 'rounded-full', value ? 'bg-jade' : 'bg-line-strong'])
      );
      expect(track.children).toHaveLength(0);
      // The track before the thumb, which paints over it
      expect([...toggle.children]).toEqual([track, thumb]);
    });

    it.each([false, true])('on %s: the focus ring on the 66 × 22 px control that spans the knob’s travel, which draws nothing itself', (value) => {
      render(<ToggleSwitch label="Show Grid:" value={value} onChange={() => {}} />);
      const toggle = screen.getByRole('switch', { name: 'Show Grid:' });
      expect(classesOf(toggle)).toEqual(
        expect.arrayContaining(['h-5.5', 'w-16.5', 'rounded-full', 'overflow-visible', 'focus-ring'])
      );
      // Never clips the knob or its shadow, and has no background or shadow of its own
      expect(classesOf(toggle).some((name) => /^overflow-(hidden|clip)/.test(name))).toBe(false);
      expect(classesOf(toggle).some((name) => /^(bg|shadow|inset-shadow|ring|inset-ring)-/.test(name))).toBe(false);
      // The focus ring on the switch alone, never on its parts
      const { track, thumb, dot } = partsOf(toggle);
      for (const part of [track, thumb, dot]) expect(classesOf(part)).not.toContain('focus-ring');
      // No interactive element inside the switch
      expect(toggle.querySelector('button, a, input, [tabindex]')).toBeNull();
    });

    it('follows the state, leaving the name, role, checked state and operation as they were', () => {
      const onChange = vi.fn();
      const { rerender } = render(<ToggleSwitch label="Adjust" value={false} onChange={onChange} describedBy="hint" />);
      const toggle = screen.getByRole('switch', { name: 'Adjust' });
      expect(toggle.getAttribute('aria-checked')).toBe('false');
      expect(classesOf(partsOf(toggle).dot)).toContain('bg-rubine');
      fireEvent.click(toggle);
      expect(onChange).toHaveBeenCalledWith(true);

      rerender(<ToggleSwitch label="Adjust" value onChange={onChange} describedBy="hint" />);
      // The same switch, its name still the label alone, with no text from the dot
      expect(screen.getByRole('switch', { name: 'Adjust' })).toBe(toggle);
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      expect(toggle.getAttribute('aria-describedby')).toBe('hint');
      expect(toggle.textContent).toBe('');
      expect(classesOf(partsOf(toggle).dot)).toContain('bg-accent-fg');
      expect(classesOf(partsOf(toggle).track)).toContain('bg-jade');
      fireEvent.click(toggle);
      expect(onChange).toHaveBeenLastCalledWith(false);
    });

    it.each([false, true])('on %s: moves together, one duration and ease-out curve; a flat track and a raised knob', (value) => {
      render(<ToggleSwitch label="Show Grid:" value={value} onChange={() => {}} />);
      const toggle = screen.getByRole('switch', { name: 'Show Grid:' });
      const { track, thumb, dot } = partsOf(toggle);
      // The same duration and curve on all three
      const motion = (element: Element) => classesOf(element).filter((name) => /^(duration|ease)-/.test(name));
      expect(motion(track)).toEqual(['duration-180', 'ease-[cubic-bezier(0.22,1,0.36,1)]']);
      expect(motion(thumb)).toEqual(motion(track));
      expect(motion(dot)).toEqual(motion(track));
      // What each transitions: the track's colour, the thumb's travel, the dot's colour. The
      // switch itself transitions nothing, so its focus ring appears at once
      expect(classesOf(track)).toContain('transition-[background-color]');
      expect(classesOf(toggle).some((name) => /^transition/.test(name))).toBe(false);
      expect(classesOf(thumb)).toContain('transition-transform');
      expect(classesOf(dot)).toContain('transition-[background-color]');
      // A flat track, with no shadow; the knob's soft drop shadow, the same in both states, and
      // in the dark theme only a 1 px inset rim in the decorative line colour
      const shadows = (element: Element) => classesOf(element).filter((name) => /^(dark:)?(inset-)?(shadow|ring)/.test(name));
      expect(shadows(track)).toEqual([]);
      expect(shadows(thumb)).toEqual(['shadow-[0_2px_8px_rgb(0_0_0/0.2)]', 'dark:inset-ring', 'dark:inset-ring-line']);
      // The 20 px knob, scaled to 22 px, over the 44 × 8 px track
      expect(classesOf(track)).toEqual(expect.arrayContaining(['h-2', 'inset-x-2.75']));
      expect(classesOf(thumb)).toEqual(expect.arrayContaining(['size-5', 'scale-110']));
    });

    it('is shown while disabled too, with the switch’s existing disabled styling', () => {
      render(<ToggleSwitch label="Show Grid:" value={false} onChange={() => {}} disabled />);
      const toggle = screen.getByRole('switch', { name: 'Show Grid:' });
      expect(classesOf(partsOf(toggle).dot)).toContain('bg-rubine');
      expect(classesOf(toggle)).toEqual(expect.arrayContaining(['opacity-50', 'cursor-not-allowed']));
    });
  });

  it('disabled: does not call onChange', () => {
    const onChange = vi.fn();
    render(<ToggleSwitch label="Show Grid:" value={false} onChange={onChange} disabled describedBy="hint" />);
    const toggle = screen.getByRole('switch', { name: 'Show Grid:' });
    expect(toggle.hasAttribute('disabled')).toBe(true);
    expect(toggle.getAttribute('aria-describedby')).toBe('hint');
    fireEvent.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
  });
});
