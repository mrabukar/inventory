import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { StoreType, UserRole } from "@prisma/client";
import type { CurrentUserPayload } from "../../common/decorators/current-user.decorator";
import { branchLogoObjectKey } from "../../common/storage/branch-logo.constants";
import { ObjectStorageService } from "../../common/storage/object-storage.service";
import { OrganizationLogoService } from "../../common/storage/organization-logo.service";
import { requireOrganizationId } from "../../common/utils/require-organization-id.util";
import { PrismaService } from "../../prisma/prisma.service";

/**
 * A credit branch's own logo, shown on its invoices in place of the
 * organization's. The organization's admin can change any branch's; a branch
 * manager only their own.
 */
@Injectable()
export class BranchLogoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: ObjectStorageService,
    private readonly organizationLogo: OrganizationLogoService,
  ) {}

  private async findBranch(storeId: string, user: CurrentUserPayload) {
    const organizationId = requireOrganizationId(user);
    const store = await this.prisma.store.findFirst({
      where: { id: storeId, organizationId, type: StoreType.credit },
      select: { id: true, logoKey: true },
    });
    if (!store) {
      throw new NotFoundException(
        `Credit branch with id "${storeId}" not found`,
      );
    }
    if (user.role === UserRole.branch_manager && user.storeId !== store.id) {
      throw new ForbiddenException("You cannot access this branch");
    }
    return store;
  }

  async upload(
    storeId: string,
    user: CurrentUserPayload,
    file: Express.Multer.File,
  ) {
    const store = await this.findBranch(storeId, user);
    // Same checks and resizing as the organization's logo.
    const processed = await this.organizationLogo.processUpload(file);
    const key = branchLogoObjectKey(store.id, processed.extension);

    await this.purge(store.id, store.logoKey);
    await this.storage.putObject(key, processed.buffer, processed.contentType);

    return this.prisma.store.update({
      where: { id: store.id },
      data: { logoKey: key, logoUpdatedAt: new Date() },
    });
  }

  async remove(storeId: string, user: CurrentUserPayload) {
    const store = await this.findBranch(storeId, user);
    if (store.logoKey) {
      await this.purge(store.id, store.logoKey);
    }
    return this.prisma.store.update({
      where: { id: store.id },
      data: { logoKey: null, logoUpdatedAt: null },
    });
  }

  async getObject(storeId: string, user: CurrentUserPayload) {
    const store = await this.findBranch(storeId, user);
    if (!store.logoKey) {
      throw new NotFoundException("This branch has no logo");
    }
    const object = await this.storage.getObject(store.logoKey);
    if (!object) {
      throw new NotFoundException("This branch has no logo");
    }
    return object;
  }

  /** Remove the stored file and the other format's, so no stale copy stays behind. */
  private async purge(storeId: string, logoKey?: string | null) {
    const keys = new Set(
      [
        logoKey,
        branchLogoObjectKey(storeId, "jpg"),
        branchLogoObjectKey(storeId, "png"),
      ].filter((key): key is string => Boolean(key)),
    );
    await Promise.all([...keys].map((key) => this.storage.deleteObject(key)));
  }
}
