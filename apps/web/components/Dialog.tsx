"use client";

import React, { useLayoutEffect, useRef } from "react";

/** Native modal focus containment, Escape handling and return to the opener. */
export function Dialog({
  label, onClose, children, className = "",
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`tf-dialog ${className}`}
      aria-label={label}
      onKeyDown={event => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
