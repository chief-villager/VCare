import * as Dialog from "@radix-ui/react-dialog";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

/** The last minute before an idle tab signs out. Closing it in any way counts as staying. */
export function IdleWarning({ open, onStay }: { open: boolean; onStay: () => void }) {
  const { t } = useTranslation();
  // It opens by itself, with no trigger to give focus back to, so focus goes back to wherever it
  // was when it opened.
  const returnFocusTo = useRef<Element | null>(null);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(stillOpen) => {
        if (!stillOpen) onStay();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-text/40" />
        <Dialog.Content
          // Called before focus moves into the dialog.
          onOpenAutoFocus={() => {
            returnFocusTo.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (returnFocusTo.current instanceof HTMLElement) returnFocusTo.current.focus();
            returnFocusTo.current = null;
          }}
          className="fixed top-1/2 left-1/2 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-surface p-6 text-text shadow-lg"
        >
          <Dialog.Title className="text-xl font-semibold">{t("idle.title")}</Dialog.Title>
          <Dialog.Description className="mt-2">{t("idle.body")}</Dialog.Description>
          <button
            type="button"
            onClick={onStay}
            className="mt-6 rounded-md bg-accent px-4 py-2 font-semibold text-on-accent"
          >
            {t("idle.stay")}
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
