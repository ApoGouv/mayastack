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
