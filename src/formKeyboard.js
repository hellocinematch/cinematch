/**
 * The iPhone app leaves the page still and draws the keyboard on top.
 * Circle sheets and other entry fields stay covered unless this lifts the
 * sheet and scrolls the focused field clear. The website uses the shrinking
 * visual viewport. Auth and review already have their own handlers.
 */

import { Capacitor } from "@capacitor/core";

const SKIP_TYPES = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "hidden", "range", "color"]);

let active = null;
let keyboardHeight = 0;
let frame = 0;
let paddedScroller = null;
let paddedScrollerValue = "";

function formField(target) {
  if (!(target instanceof HTMLElement)) return null;
  if (!target.matches("input, textarea")) return null;
  if (target.readOnly || target.disabled) return null;
  if (target instanceof HTMLInputElement && SKIP_TYPES.has(target.type)) return null;
  if (target.closest(".auth")) return null;
  if (target.classList.contains("review-text")) return null;
  return target;
}

function overlap() {
  const vv = window.visualViewport;
  const fromViewport = vv ? Math.max(0, window.innerHeight - (vv.offsetTop + vv.height)) : 0;
  return Math.max(fromViewport, keyboardHeight);
}

function visibleLimit() {
  const vv = window.visualViewport;
  const full = window.innerHeight;
  if (!vv) return full - keyboardHeight;
  return Math.min(vv.offsetTop + vv.height, full - keyboardHeight);
}

function setSheetKeyboard(px) {
  document.documentElement.style.setProperty("--sheet-keyboard", px > 0 ? `${px}px` : "0px");
  document.documentElement.classList.toggle("keyboard-open", px > 0);
}

function nearestScroller(el) {
  let node = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 2) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function restoreScrollerPad() {
  if (!paddedScroller) return;
  paddedScroller.style.paddingBottom = paddedScrollerValue;
  paddedScroller = null;
  paddedScrollerValue = "";
}

function padScroller(scroller, covered) {
  if (!scroller || covered <= 0) {
    restoreScrollerPad();
    return;
  }
  if (paddedScroller && paddedScroller !== scroller) restoreScrollerPad();
  if (paddedScroller !== scroller) {
    paddedScroller = scroller;
    paddedScrollerValue = scroller.style.paddingBottom;
  }
  scroller.style.paddingBottom = `${covered}px`;
}

function scrollClear(scroller, target, limit) {
  const rect = target.getBoundingClientRect();
  if (rect.bottom > limit + 2) {
    const delta = rect.bottom - limit;
    if (scroller) scroller.scrollTop += delta;
    else window.scrollBy(0, delta);
  }
  const topLimit = (scroller ? scroller.getBoundingClientRect().top : 0) + 8;
  const next = target.getBoundingClientRect();
  if (next.top < topLimit && scroller) scroller.scrollTop -= topLimit - next.top;
}

function fit(field) {
  const covered = overlap();
  const sheet = field.closest(".circles-sheet, .circles-confirm");
  if (sheet) {
    restoreScrollerPad();
    setSheetKeyboard(covered);
    if (covered <= 0) return;
    scrollClear(sheet, field, visibleLimit() - 12);
    return;
  }

  setSheetKeyboard(0);
  const scroller = nearestScroller(field);
  padScroller(scroller, covered);
  if (covered <= 0) return;

  const block = field.closest(".search-box") || field;
  const limit = visibleLimit() - 12;
  scrollClear(scroller, block, limit);

  const suggest = field.closest(".discover")?.querySelector(".search-suggest");
  if (suggest) scrollClear(scroller, suggest, limit);
}

function scheduleFit() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      if (active && document.contains(active)) fit(active);
    });
  });
}

function release() {
  active = null;
  keyboardHeight = 0;
  setSheetKeyboard(0);
  restoreScrollerPad();
}

export async function initFormKeyboard() {
  document.addEventListener("focusin", (event) => {
    const field = formField(event.target);
    if (!field) return;
    active = field;
    scheduleFit();
  });

  document.addEventListener("focusout", (event) => {
    if (event.target !== active) return;
    const leaving = event.target;
    window.setTimeout(() => {
      const next = formField(document.activeElement);
      if (next) {
        active = next;
        scheduleFit();
        return;
      }
      if (active === leaving) release();
    }, 50);
  });

  document.addEventListener("input", () => {
    if (active) scheduleFit();
  });

  window.visualViewport?.addEventListener("resize", scheduleFit);
  window.visualViewport?.addEventListener("scroll", scheduleFit);

  if (!Capacitor.isNativePlatform()) return;

  try {
    const { Keyboard } = await import("@capacitor/keyboard");
    await Keyboard.addListener("keyboardWillShow", (info) => {
      keyboardHeight = Number(info?.keyboardHeight) || 0;
      scheduleFit();
    });
    await Keyboard.addListener("keyboardDidShow", (info) => {
      keyboardHeight = Number(info?.keyboardHeight) || keyboardHeight;
      scheduleFit();
    });
    await Keyboard.addListener("keyboardWillHide", () => {
      keyboardHeight = 0;
      if (active) scheduleFit();
      else release();
    });
  } catch {
    /* Keyboard height stays 0; the visual viewport still applies on the website */
  }
}
