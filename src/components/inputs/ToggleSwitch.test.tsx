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
