"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2, Upload } from "lucide-react";

import {
  LOGO_ACCEPT,
  OrganizationLogoPreview,
} from "@/components/organization/organization-logo-preview";
import { Button } from "@/components/ui/button";
import {
  deleteBranchLogo,
  uploadBranchLogo,
} from "@/service/credit-branches/credit-branches";
import { fetchBranchLogoBlob } from "@/service/upload";
import { useAppStore } from "@/store/app";

interface Props {
  branchId: string;
  hasLogo: boolean;
  logoUpdatedAt?: string | null;
}

/**
 * A credit branch's own logo, printed on its invoices instead of the
 * organization's. It saves as soon as a file is chosen.
 */
export function BranchLogoField({ branchId, hasLogo, logoUpdatedAt }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const addErrorToast = useAppStore((s) => s.addErrorToast);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!hasLogo) return;
    let active = true;
    let objectUrl: string | null = null;
    void fetchBranchLogoBlob(branchId, logoUpdatedAt).then((url) => {
      if (!active) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      objectUrl = url;
      setPreviewUrl(url);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [branchId, hasLogo, logoUpdatedAt]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["credit-branches"] });
    void queryClient.invalidateQueries({ queryKey: ["invoice"] });
  };

  const upload = useMutation({
    mutationFn: (file: File) => uploadBranchLogo(branchId, file),
    onSuccess: () => {
      addToast({ title: "Logo saved" });
      refresh();
    },
    onError: (e) =>
      addErrorToast({
        title: "Couldn't save the logo",
        sub: e instanceof Error ? e.message : "Something went wrong",
      }),
  });
  const remove = useMutation({
    mutationFn: () => deleteBranchLogo(branchId),
    onSuccess: () => {
      addToast({ title: "Logo removed" });
      refresh();
    },
    onError: (e) =>
      addErrorToast({
        title: "Couldn't remove the logo",
        sub: e instanceof Error ? e.message : "Something went wrong",
      }),
  });
  const busy = upload.isPending || remove.isPending;

  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium leading-none">Logo</span>
      <div className="flex flex-wrap items-center gap-3">
        <OrganizationLogoPreview
          previewUrl={hasLogo ? previewUrl : null}
          alt="Branch logo"
        />
        <div className="grid gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={LOGO_ACCEPT}
            className="sr-only"
            aria-label="Choose a logo file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload.mutate(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="size-4" />
            {upload.isPending
              ? "Saving…"
              : hasLogo
                ? "Change logo"
                : "Upload logo"}
          </Button>
          {hasLogo ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              <Trash2 className="size-4" />
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        PNG or JPG, up to 3MB, at least 200×80 pixels. Printed on this
        branch&apos;s invoices; without one, they show the branch&apos;s
        initials.
      </p>
    </div>
  );
}
