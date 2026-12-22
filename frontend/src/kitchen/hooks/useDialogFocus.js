import { useLayoutEffect, useRef } from "react";

const focusable = 'button, a[href], input, select, textarea, [tabindex], [contenteditable="true"]';

export function useDialogFocus(open, close) {
  const ref = useRef(null);
  const closeRef = useRef(close);
  useLayoutEffect(() => { closeRef.current = close; });
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    const targets = () => [...dialog.querySelectorAll(focusable)].filter(el =>
      el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length && !el.closest("[inert]"));
    if (!dialog.contains(previous)) (targets()[0] || dialog).focus({ preventScroll: true });
    function keydown(event) {
      if (event.defaultPrevented || event.isComposing || event.target.closest('[role="dialog"]') !== dialog) return;
      if (event.key === "Escape" && closeRef.current) {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
      if (event.key !== "Tab") return;
      const controls = targets();
      const first = controls[0] || dialog;
      const last = controls.at(-1) || dialog;
      if (event.target === dialog || event.target === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    // A save or a tab change may remove the currently focused control.
    const observer = new MutationObserver(() => {
      if (document.activeElement === document.body && dialog.isConnected) dialog.focus({ preventScroll: true });
    });
    observer.observe(dialog, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    document.addEventListener("keydown", keydown);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", keydown);
      if (previous?.isConnected && (dialog.contains(document.activeElement) || document.activeElement === document.body)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open]);
  return ref;
}
