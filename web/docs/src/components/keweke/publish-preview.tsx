import { Button, Kbd, KbdGroup } from "@jfa.dev/common/ui";
import { Check, CloudUpload, Copy } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { createPortal } from "react-dom";

import { DocsLink } from "./docs-link";
import { PreviewShell } from "./preview-shell";

export function PublishButtonPreview() {
  return (
    <PreviewShell>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2 sm:px-4">
        <div className="flex items-center gap-3">
          <span className="font-sans text-sm font-black tracking-tighter text-primary">
            /KEWEKE
          </span>
          <span className="hidden font-sans text-xs tracking-wide text-muted-foreground sm:inline">
            Yet another collaborative shopping list
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            aria-label="Publish list to a remote list"
            size="lg"
            variant="ghost"
            className="gap-1.5 px-2 text-muted-foreground hover:text-foreground"
          >
            <CloudUpload className="size-4" />
            <span className="hidden sm:inline">Publish</span>
            <KbdGroup className="hidden sm:inline-flex">
              <Kbd>⌘</Kbd>
              <Kbd>U</Kbd>
            </KbdGroup>
          </Button>
          <div className="hidden h-8 items-center gap-1.5 sm:flex">
            <span className="font-mono text-xs tracking-wide text-muted-foreground">vs</span>
            <Button
              aria-label="Copy share link"
              size="lg"
              variant="ghost"
              className="gap-1.5 px-2 text-muted-foreground hover:text-foreground"
            >
              <Copy className="size-4" />
              <span>Share</span>
            </Button>
          </div>
        </div>
      </div>
    </PreviewShell>
  );
}

const NUDGE_TOOLTIP_CLASSES =
  "absolute z-50 w-64 rounded-md border border-border bg-popover px-3 py-2 text-left text-xs leading-relaxed text-popover-foreground shadow-lg before:absolute before:-top-1 before:right-3 before:size-2 before:rotate-45 before:border-t before:border-l before:border-border before:bg-popover before:content-[''] sm:before:right-10"; // ui-lint-allow reference-drift: static mock, placed by the preview instead of anchored to the header

function PublishNudgeTooltip({
  anchorRef,
  onDismiss,
}: {
  anchorRef: RefObject<HTMLSpanElement | null>;
  onDismiss: () => void;
}) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (rect) {
        setPos({
          top: rect.bottom + window.scrollY + 8,
          right: document.documentElement.clientWidth - rect.right,
        });
      }
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [anchorRef]);

  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Escape") {
        onDismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  if (!pos) {
    return null;
  }

  return createPortal(
    <div
      className={NUDGE_TOOLTIP_CLASSES}
      id="preview-publish-nudge"
      role="tooltip"
      style={{ top: pos.top, right: pos.right }}
    >
      <button
        aria-label="Dismiss publish tip"
        className="block w-full cursor-pointer text-left"
        onClick={onDismiss}
        type="button"
      >
        Publish to open this list on other devices.
      </button>
      <div className="mt-2 border-t border-border pt-2">
        <DocsLink
          href="/docs/keweke/lists/publishing-a-list#the-dialog--what-you-are-making-public"
          variant="info"
        >
          Publishing
        </DocsLink>
      </div>
    </div>,
    document.body,
  );
}

export function PublishNudgePreview() {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [nudgeVisible, setNudgeVisible] = useState(true);
  const dismissNudge = () => {
    setNudgeVisible(false);
  };

  return (
    <PreviewShell>
      <div className="flex justify-end bg-background p-6">
        <span ref={anchorRef} className="inline-flex">
          <Button
            aria-describedby={nudgeVisible ? "preview-publish-nudge" : undefined}
            aria-label="Publish list to a remote list"
            size="lg"
            variant="ghost"
            className="gap-1.5 px-2 text-muted-foreground hover:text-foreground"
            onClick={dismissNudge}
          >
            <CloudUpload className="size-4" />
            <span>Publish</span>
          </Button>
        </span>
        {nudgeVisible ? (
          <PublishNudgeTooltip anchorRef={anchorRef} onDismiss={dismissNudge} />
        ) : null}
      </div>
    </PreviewShell>
  );
}

export function PublishDialogPreview() {
  return (
    <PreviewShell>
      <div className="overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-xl outline-none">
        <div className="border-b px-4 py-4">
          <h2 className="text-lg font-semibold tracking-tight">Publish this list?</h2>
        </div>
        <div className="space-y-5 p-4">
          <p className="text-sm leading-6 text-muted-foreground">
            Anyone with the ID or alias can open it.{" "}
            <DocsLink
              className="align-baseline"
              href="/docs/keweke/lists/publishing-a-list#the-dialog--what-you-are-making-public"
            >
              Publishing a list
            </DocsLink>
          </p>
          <p className="border border-primary/30 bg-primary/5 p-3 text-sm leading-5 text-foreground">
            This list will be available on other devices, and you’ll be able to edit it there.
          </p>
          <div className="space-y-2 border border-border bg-muted/40 p-3 text-sm">
            <div className="flex gap-3">
              <span className="w-12 shrink-0 text-muted-foreground">ID</span>
              <span className="min-w-0 font-mono break-all">
                0199c2f0-8a1b-7c3d-9e4f-2a1b3c4d5e6f
              </span>
            </div>
            <div className="flex gap-3">
              <span className="w-12 shrink-0 text-muted-foreground">Alias</span>
              <span className="min-w-0 font-mono break-all">weekend-groceries-a3k</span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost">Cancel</Button>
            <Button>Publish list</Button>
          </div>
        </div>
      </div>
    </PreviewShell>
  );
}

export function RemoteListPreview() {
  return (
    <PreviewShell>
      <div className="flex flex-col">
        <div className="flex items-center justify-between border-b bg-background px-3 py-2 sm:px-4">
          <span className="text-xs text-muted-foreground">Remote · public</span>
          <span className="font-mono text-xs tracking-wide text-muted-foreground">
            Anyone with the link can open it
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2 sm:px-4">
          {/* ui-lint-allow reference-drift: status row, unrelated to the OpenGraph row it resembles */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="size-2 rounded-full bg-success" />
            Live
            <span className="hidden sm:inline">· WebSocket connected</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              aria-label="Copy share link"
              size="lg"
              variant="ghost"
              className="gap-1.5 px-2 text-muted-foreground hover:text-foreground"
            >
              <Copy className="size-4" />
              Share
            </Button>
            <span className="font-mono text-xs tracking-wide text-muted-foreground">vs</span>
            <Button
              aria-label="Publish list to a remote list"
              size="lg"
              variant="ghost"
              className="gap-1.5 px-2 text-muted-foreground opacity-30 hover:text-foreground"
            >
              <CloudUpload className="size-4" />
              Publish
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-between border-b bg-muted/20 px-4 py-3">
          <span className="font-serif text-sm font-medium">Weekend groceries</span>
          <span className="type-label inline-flex items-center gap-1.5 text-muted-foreground">
            <Copy className="size-3" /> Share
            <Check className="size-3 text-success" />
            Copied
          </span>
        </div>
        <p className="bg-background px-4 py-3 font-mono text-xs leading-relaxed text-muted-foreground">
          Your browser keeps a cached copy in IndexedDB — offline opens still work, and reconnecting
          replays mutations. If the owner deletes the list, your cached copy is removed on next
          sync.
        </p>
      </div>
    </PreviewShell>
  );
}
