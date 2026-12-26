/**
 * The Custom Material editor's draft (UI-15 S4b): the background and glyph colours being edited,
 * separate from the applied material, and the pipeline that checks each proposed colour against
 * the other one.
 *
 * - The baseline is a frozen copy of the material given when the hook mounts, never updated:
 *   later changes to the argument are ignored. The dialog mounts the hook on each opening.
 * - A proposal that meets the custom minimum (3:1, unrounded) against the other colour is
 *   accepted at once. Below it, with adjustment off, it is rejected at once and the draft keeps
 *   its colour. With adjustment on, it waits for the next animation frame, where it is replaced
 *   by its nearest valid colour (nearestValidColor), re-checked, and committed only if it passes.
 * - Only the latest proposal waits: any newer proposal, from either colour, and any replacement
 *   supersede it. A superseded proposal never commits and never enters the status.
 * - Refs hold the synchronous truth (draft, adjustment, status, the waiting proposal and its
 *   frame); React state is published from them, so nothing reads a value captured by a render.
 *
 * Callbacks: a synchronous proposal returns its settlement in the ticket and its onSettle is
 * never called. A waiting proposal receives exactly one onSettle: `superseded` (by a newer
 * proposal, a replacement, or withdraw), `rejected` (adjustment switched off), or its final
 * outcome in its own frame. On unmount a waiting proposal
 * is discarded without any callback.
 *
 * Ordering and re-entrancy: each operation first checks its arguments, then drains the waiting
 * proposal (detaching it, recording its settlement and status, and only then calling its
 * callback), repeating while callbacks leave a new one waiting, and only then applies its own
 * change, which calls no callback. A callback may therefore call propose, replaceDraft,
 * resetToBaseline or setAdjust: each such call is a complete operation, and the outer operation
 * applies after it, so the outer propose or replacement wins. setAdjust(false) is the exception
 * by design: it switches adjustment off before rejecting the waiting proposal, so a proposal made
 * from that callback cannot wait, and a nested setAdjust(true) wins and stops the rejection.
 * A proposal never receives a callback before its own ticket is returned.
 * A callback must not answer every `superseded` with a new proposal of its own: each would be
 * superseded in turn by the operation still draining, and the drain would never end.
 *
 * Callback errors: an exception thrown by onSettle is reported (globalThis.reportError, or else
 * rethrown asynchronously) and does not interrupt the operation, whose state is already complete.
 *
 * After unmount every operation throws the same plain Error, whatever its arguments, without
 * scheduling, changing or calling anything.
 *
 * settleNow (UI-15 S5b, CP2) runs the waiting proposal's own frame callback at once, for Apply:
 * without it, Apply could commit an older pair, either before the frame ran (the proposal then
 * dropped on unmount) or after it ran but before React rendered its result.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { nearestValidColor } from '@utils/contrastRegions';
import { contrastRatio, type RgbColor } from '@utils/guideColors';
import { assertMaterial, CUSTOM_MIN_CONTRAST, isMaterial, meetsContrast, type Material } from '@utils/materials';

export type Role = 'background' | 'glyph';
export type ProposalSource = 'surface' | 'range' | 'hex';
export type FinalOutcome = 'accepted' | 'adjusted' | 'rejected' | 'failed';

export interface Settlement {
  id: number;
  role: Role;
  source: ProposalSource;
  outcome: FinalOutcome | 'superseded';
  proposal: RgbColor;
  /** The colour committed, for `accepted` and `adjusted` only */
  result?: RgbColor;
}

/** A settlement that reached a final outcome: `superseded` never enters the status */
export type ProposalStatus = Settlement & { outcome: FinalOutcome };

export type ProposalTicket =
  /** Settled synchronously: onSettle is never called */
  | { id: number; outcome: FinalOutcome; settlement: ProposalStatus }
  /** Settles later, exactly once, through onSettle (unless the hook unmounts first) */
  | { id: number; outcome: 'pending' };

export type DraftStatus = Readonly<Record<Role, ProposalStatus | null>>;

/** The draft and its status as they stand, read from the hook's synchronous truth (settleNow) */
export interface SettledDraft {
  draft: Material;
  status: DraftStatus;
}

export interface MaterialDraftEditor {
  draft: Material;
  /** A frozen copy of the material given when the hook mounted */
  baseline: Material;
  /** Whether a proposal below the minimum is adjusted (on) or rejected (off); off at mount */
  adjust: boolean;
  /** @throws RangeError for a value that is not a boolean; Error after unmount */
  setAdjust(on: boolean): void;
  /** @throws RangeError for an unknown role or source, or a colour that is not opaque integer RGB; Error after unmount */
  propose(role: Role, color: RgbColor, source: ProposalSource, onSettle?: (settlement: Settlement) => void): ProposalTicket;
  /**
   * Withdraws the proposal with this id if it is the one waiting: it settles as `superseded`
   * (its onSettle called once), with no commit and no status. Any other proposal is untouched.
   * @returns true if it was withdrawn; false if no waiting proposal has this id (unknown,
   * settled or superseded)
   * @throws RangeError for an id that is not a safe integer; Error after unmount
   */
  withdraw(id: number): boolean;
  /** The newest final outcome per role */
  status: DraftStatus;
  /**
   * Replaces both colours in one update and clears the status
   * @throws RangeError for an invalid material, changing nothing; Error after unmount
   */
  replaceDraft(material: Material): void;
  /** replaceDraft(baseline). @throws Error after unmount */
  resetToBaseline(): void;
  /** Increases on each replacement, so fields can remount from the new pair */
  replacementId: number;
  /**
   * Settles the waiting proposal now, exactly as its frame would (accepted, adjusted, rejected or
   * failed, with its one onSettle), cancelling that frame, and returns the draft and status as
   * they then stand, from the hook's synchronous truth rather than a render. For an action that
   * must use the latest draft, such as the dialog's Apply: a proposal still waiting would
   * otherwise be dropped, and a settled one, or its outcome, may not have been rendered yet. With
   * nothing waiting, it returns the draft and status unchanged. A proposal that a settlement
   * callback leaves waiting is settled too, before it returns.
   * @throws Error after unmount
   */
  settleNow(): SettledDraft;
}

interface Proposal {
  id: number;
  role: Role;
  source: ProposalSource;
  color: RgbColor;
}

interface PendingProposal extends Proposal {
  token: number;
  onSettle?: (settlement: Settlement) => void;
}

const ROLES: readonly string[] = ['background', 'glyph'];
const SOURCES: readonly string[] = ['surface', 'range', 'hex'];
const EMPTY_STATUS: DraftStatus = Object.freeze({ background: null, glyph: null });

const other = (role: Role): Role => (role === 'background' ? 'glyph' : 'background');
const freezeColor = ({ r, g, b }: RgbColor): RgbColor => Object.freeze({ r, g, b });
const freezeCopy = (material: Material): Material =>
  Object.freeze({ background: freezeColor(material.background), glyph: freezeColor(material.glyph) });
// The materials module's strict opaque-colour check, applied to one colour
const isOpaqueColor = (color: unknown) => isMaterial({ background: color, glyph: color });
const meets = (color: RgbColor, reference: RgbColor) => meetsContrast(contrastRatio(color, reference), CUSTOM_MIN_CONTRAST);
const summary = (p: Proposal) => ({ id: p.id, role: p.role, source: p.source, proposal: p.color });

// Reports a callback's exception without interrupting the operation that called it
const reportCallbackError = (error: unknown) => {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else
    setTimeout(() => {
      throw error;
    });
};

/**
 * @throws RangeError for an invalid initial material (assertMaterial)
 */
export function useMaterialDraft(initialMaterial: Material): MaterialDraftEditor {
  const [baseline] = useState(() => {
    assertMaterial(initialMaterial);
    return freezeCopy(initialMaterial);
  });
  const [draft, setDraft] = useState(baseline);
  const [adjust, setAdjustState] = useState(false);
  const [status, setStatus] = useState(EMPTY_STATUS);
  const [replacementId, setReplacementId] = useState(0);

  const draftRef = useRef(baseline);
  const adjustRef = useRef(false);
  const statusRef = useRef(EMPTY_STATUS);
  const pendingRef = useRef<PendingProposal | null>(null);
  const frameRef = useRef<{ token: number; handle: number } | null>(null);
  const nextIdRef = useRef(0);
  const nextTokenRef = useRef(0);
  const disposedRef = useRef(false);

  const ops = useMemo(() => {
    const assertLive = () => {
      if (disposedRef.current) throw new Error('useMaterialDraft: used after unmount');
    };

    const commit = (role: Role, color: RgbColor) => {
      draftRef.current = Object.freeze({ ...draftRef.current, [role]: color });
      setDraft(draftRef.current);
    };

    // Commits an accepted or adjusted colour and records the status (the newest id wins).
    // Never calls a callback.
    const settle = (p: Proposal, outcome: FinalOutcome, result?: RgbColor): ProposalStatus => {
      const settlement: ProposalStatus = Object.freeze(
        result === undefined ? { ...summary(p), outcome } : { ...summary(p), outcome, result },
      );
      if (result !== undefined) commit(p.role, result);
      // Defensive: settlements already happen in id order (each operation drains before it
      // applies, and a newer proposal supersedes a waiting one), so this never decides today; it
      // keeps the status from going back to an older proposal should that order ever change
      if (p.id > (statusRef.current[p.role]?.id ?? 0)) {
        statusRef.current = Object.freeze({ ...statusRef.current, [p.role]: settlement });
        setStatus(statusRef.current);
      }
      return settlement;
    };

    // Called only once the proposal is detached and its settlement complete. An exception is
    // reported, not thrown, so the operation that called it still completes
    const notify = (p: PendingProposal, settlement: Settlement) => {
      if (!p.onSettle) return;
      try {
        p.onSettle(settlement);
      } catch (error) {
        reportCallbackError(error);
      }
    };

    // Only for a proposal taken from the pending slot
    const settlePending = (p: PendingProposal, outcome: FinalOutcome, result?: RgbColor) => {
      notify(p, settle(p, outcome, result));
    };

    // Cancels the frame and empties the slot. Never calls a callback.
    const takePending = (): PendingProposal | null => {
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current.handle);
        frameRef.current = null;
      }
      const p = pendingRef.current;
      pendingRef.current = null;
      return p;
    };

    // No commit and no status. Repeats while a callback leaves a new proposal waiting, so the
    // slot is empty when it returns
    const supersedePending = () => {
      for (let p = takePending(); p; p = takePending()) {
        notify(p, Object.freeze({ ...summary(p), outcome: 'superseded' }));
      }
    };

    // Repeats only while adjustment is still off: after a nested setAdjust(true), a proposal
    // made in adjust mode waits legitimately
    const rejectPendingWhileOff = () => {
      while (!adjustRef.current) {
        const p = takePending();
        if (!p) return;
        settlePending(p, 'rejected');
      }
    };

    const runFrame = (token: number) => {
      // Only the frame that owns the waiting proposal may take it: a cancelled callback that runs
      // anyway finds a different token, or none, and touches nothing
      const p = pendingRef.current;
      if (frameRef.current?.token !== token || p?.token !== token) return;
      pendingRef.current = null;
      frameRef.current = null;

      const reference = draftRef.current[other(p.role)]; // read when the frame runs
      if (meets(p.color, reference)) return settlePending(p, 'accepted', p.color);
      if (!adjustRef.current) return settlePending(p, 'rejected'); // defensive: switching off settles it already

      let adjusted: RgbColor;
      try {
        adjusted = nearestValidColor(p.color, reference);
      } catch {
        return settlePending(p, 'failed');
      }
      if (isOpaqueColor(adjusted) && meets(adjusted, reference)) settlePending(p, 'adjusted', freezeColor(adjusted));
      else settlePending(p, 'failed');
    };

    const schedule = (p: Proposal, onSettle?: (settlement: Settlement) => void) => {
      const token = ++nextTokenRef.current;
      pendingRef.current = { ...p, token, onSettle };
      frameRef.current = { token, handle: requestAnimationFrame(() => runFrame(token)) };
    };

    // The waiting proposal's own frame callback, run now; its frame is then cancelled, and should
    // its callback still run, it finds no proposal of its own and does nothing (no frame can run
    // during this synchronous call). Repeats while a settlement callback leaves a new proposal
    // waiting (a callback must not answer every settlement with a new waiting proposal, or this
    // never ends)
    const settleNow = (): SettledDraft => {
      assertLive();
      for (let frame = frameRef.current; frame; frame = frameRef.current) {
        runFrame(frame.token);
        // Defensive: a frame always owns the waiting proposal, so runFrame takes it. Should that
        // ever not hold, stop rather than repeat, leaving that frame scheduled to settle it
        if (frameRef.current === frame) break;
        cancelAnimationFrame(frame.handle);
      }
      return { draft: draftRef.current, status: statusRef.current };
    };

    const setAdjust = (on: boolean) => {
      assertLive(); // before the arguments: after unmount, the same Error whatever they are
      if (typeof on !== 'boolean') throw new RangeError(`Invalid adjustment setting: ${String(on)}`);
      // Off before the waiting proposal is rejected, so a proposal made from its callback cannot wait
      adjustRef.current = on;
      setAdjustState(on);
      if (!on) rejectPendingWhileOff();
    };

    const propose = (
      role: Role,
      color: RgbColor,
      source: ProposalSource,
      onSettle?: (settlement: Settlement) => void,
    ): ProposalTicket => {
      assertLive(); // before the arguments
      if (!ROLES.includes(role)) throw new RangeError(`Invalid role: ${String(role)}`);
      if (!SOURCES.includes(source)) throw new RangeError(`Invalid source: ${String(source)}`);
      if (!isOpaqueColor(color)) throw new RangeError(`Invalid colour: ${JSON.stringify(color)}`);
      const frozen = freezeColor(color);

      supersedePending(); // callbacks may re-enter here
      assertLive(); // a callback may have unmounted the hook
      // Applied from here on without callbacks; the id follows any proposal made by a callback
      const id = ++nextIdRef.current;
      const p: Proposal = { id, role, source, color: frozen };
      const reference = draftRef.current[other(role)];
      if (meets(p.color, reference)) return { id, outcome: 'accepted', settlement: settle(p, 'accepted', p.color) };
      if (!adjustRef.current) return { id, outcome: 'rejected', settlement: settle(p, 'rejected') };
      schedule(p, onSettle);
      return { id, outcome: 'pending' };
    };

    // There is only one waiting slot, so matching its id withdraws exactly that proposal and never
    // a newer one, from either colour. The proposal is detached before its callback runs, which
    // may re-enter: a proposal it makes is newer, and stays.
    const withdraw = (id: number): boolean => {
      assertLive(); // before the argument
      if (!Number.isSafeInteger(id)) throw new RangeError(`Invalid proposal id: ${String(id)}`);
      if (pendingRef.current?.id !== id) return false;
      const p = takePending()!;
      notify(p, Object.freeze({ ...summary(p), outcome: 'superseded' }));
      return true;
    };

    const replaceDraft = (material: Material) => {
      assertLive(); // before the argument (resetToBaseline goes through here too)
      assertMaterial(material); // throws before anything changes
      const next = freezeCopy(material); // taken before any callback runs

      supersedePending(); // callbacks may re-enter here
      assertLive();
      // Applied from here on without callbacks
      draftRef.current = next;
      setDraft(next);
      statusRef.current = EMPTY_STATUS;
      setStatus(EMPTY_STATUS);
      setReplacementId((n) => n + 1);
    };

    const resetToBaseline = () => replaceDraft(baseline);

    return { setAdjust, propose, withdraw, replaceDraft, resetToBaseline, settleNow, takePending };
  }, [baseline]);

  // On unmount the waiting proposal is discarded (no callback, no commit, no status) and every
  // operation throws from then on. Setup clears the flag, so Strict Mode's simulated cleanup and
  // setup leave the hook usable.
  useEffect(() => {
    const { takePending } = ops;
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      takePending();
    };
  }, [ops]);

  return {
    draft,
    baseline,
    adjust,
    setAdjust: ops.setAdjust,
    propose: ops.propose,
    withdraw: ops.withdraw,
    status,
    replaceDraft: ops.replaceDraft,
    resetToBaseline: ops.resetToBaseline,
    replacementId,
    settleNow: ops.settleNow,
  };
}
