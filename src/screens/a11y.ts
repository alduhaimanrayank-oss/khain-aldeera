import { KeyboardEvent } from "react";

/**
 * Makes a clickable non-<button> element (e.g. a styled .choice div) behave
 * like a button for keyboard users: Enter / Space trigger the action.
 * Spread the returned props and add role="button".
 */
export function activatable(onActivate: () => void) {
  return {
    tabIndex: 0,
    role: "button" as const,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        onActivate();
      }
    },
  };
}
