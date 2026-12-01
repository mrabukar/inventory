export const BRANCH_LOGO_PREFIX = "branch-logos";

export function branchLogoObjectKey(
  storeId: string,
  extension: "jpg" | "png",
): string {
  return `${BRANCH_LOGO_PREFIX}/${storeId}/logo.${extension}`;
}
