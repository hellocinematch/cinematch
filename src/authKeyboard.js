/**
 * The auth screen sits in a fixed shell, so the iPhone keyboard covers
 * the password fields and the gold button unless this screen scrolls them
 * clear. The website uses the shrinking visual viewport. The iPhone app
 * does not resize, so it also reads the keyboard height.
 */

import { Capacitor } from "@capacitor/core";

let active = null;
let keyboardHeight = 0;
let frame = 0;

function authField(target) {
  if (!(target instanceof HTMLElement)) return null;
  if (!target.closest(".auth")) return null;
  if (!target.matches("input, textarea")) return null;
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

function fit(input) {
  const scroller = input.closest(".auth");
  if (!scroller) return;
  const covered = overlap();
  scroller.style.setProperty("--auth-keyboard", covered > 0 ? `${covered}px` : "0px");
  document.documentElement.classList.toggle("auth-keyboard-open", covered > 0);
  if (covered <= 0) return;

  const field = input.closest(".auth-field") || input;
  const button = scroller.querySelector(".auth-btn");
  const limit = visibleLimit() - 12;
  const back = scroller.querySelector(".auth-back");
  const topLimit = Math.max(
    scroller.getBoundingClientRect().top + 8,
    back ? back.getBoundingClientRect().bottom + 8 : 0,
  );
  const room = limit - topLimit;

  let fieldRect = field.getBoundingClientRect();
  let buttonRect = button ? button.getBoundingClientRect() : null;
  const blockTop = fieldRect.top;
  const blockBottom = buttonRect ? Math.max(fieldRect.bottom, buttonRect.bottom) : fieldRect.bottom;

  if (buttonRect && blockBottom - blockTop <= room) {
    if (blockBottom > limit + 2) scroller.scrollTop += blockBottom - limit;
  } else if (fieldRect.bottom > limit + 2) {
    scroller.scrollTop += fieldRect.bottom - limit;
  }

  fieldRect = field.getBoundingClientRect();
  if (fieldRect.top < topLimit) scroller.scrollTop -= topLimit - fieldRect.top;

  fieldRect = field.getBoundingClientRect();
  if (fieldRect.bottom > limit + 2) scroller.scrollTop += fieldRect.bottom - limit;
}

function scheduleFit() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      if (active && document.contains(active)) fit(active);
    });
  });
}

function release(input) {
  const scroller = input?.closest?.(".auth") || document.querySelector(".auth");
  if (scroller) scroller.style.setProperty("--auth-keyboard", "0px");
  document.documentElement.classList.remove("auth-keyboard-open");
  keyboardHeight = 0;
}

export async function initAuthKeyboard() {
  document.addEventListener("focusin", (event) => {
    const field = authField(event.target);
    if (!field) return;
    active = field;
    scheduleFit();
  });

  document.addEventListener("focusout", (event) => {
    if (event.target !== active) return;
    const leaving = event.target;
    window.setTimeout(() => {
      if (authField(document.activeElement)) {
        active = document.activeElement;
        scheduleFit();
        return;
      }
      if (active === leaving) active = null;
      release(leaving);
    }, 50);
  });

  window.visualViewport?.addEventListener("resize", scheduleFit);
  window.visualViewport?.addEventListener("scroll", scheduleFit);

  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") return;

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
      if (active) release(active);
    });
  } catch {
    /* Keyboard height stays 0; the visual viewport still applies on the website */
  }
}
