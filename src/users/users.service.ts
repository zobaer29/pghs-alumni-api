import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { UserStatus, Role } from "@prisma/client";
import { UpdateProfileDto } from "./dto/profile.dto";
import { UsersQueryDto } from "../common/query.dto";
import { Prisma } from "@prisma/client";
import { UpdateUserStatusDto, UpdateUserRoleDto } from "./dto/user.dto";

import { pagination } from "../common/pagination";
import { publicUser } from "../common/privacy";

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  private async protectSuperAdmin(
    tx: Prisma.TransactionClient,
    userId: string,
  ) {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (user?.role === Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        "Super administrator accounts cannot be changed here.",
      );
    }
  }

  private async authorizeAdminControl(
    tx: Prisma.TransactionClient,
    actorId: string,
    targetUserId: string,
  ) {
    const [actor, target] = await Promise.all([
      tx.user.findUnique({ where: { id: actorId } }),
      tx.user.findUnique({ where: { id: targetUserId } }),
    ]);
    if (!target) throw new NotFoundException("User not found.");
    if (
      actor?.status !== UserStatus.APPROVED ||
      !([Role.ADMIN, Role.SUPER_ADMIN] as Role[]).includes(actor.role) ||
      (actor.role !== Role.SUPER_ADMIN && target.role !== Role.MEMBER)
    ) {
      throw new ForbiddenException(
        "Only super administrators can manage administrator accounts.",
      );
    }
    await this.protectSuperAdmin(tx, targetUserId);
  }

  async getUsers(query: UsersQueryDto, userRole: Role) {
    const { pageNum, limitNum, skip } = pagination(query.page, query.limit);

    const where: Prisma.UserWhereInput = {};

    if (query.status) {
      if (([Role.ADMIN, Role.SUPER_ADMIN] as Role[]).includes(userRole)) {
        where.status = query.status;
      } else {
        where.status = UserStatus.APPROVED;
      }
    } else if (!([Role.ADMIN, Role.SUPER_ADMIN] as Role[]).includes(userRole)) {
      where.status = UserStatus.APPROVED;
    }

    if (query.batchYear) {
      where.profile = {
        batchYear: Number(query.batchYear),
      };
    }

    if (query.search) {
      where.OR = [
        ...(([Role.ADMIN, Role.SUPER_ADMIN] as Role[]).includes(userRole)
          ? [
              {
                email: { contains: query.search, mode: "insensitive" as const },
              },
            ]
          : [
              {
                AND: [
                  { profile: { hideEmail: false } },
                  {
                    email: {
                      contains: query.search,
                      mode: "insensitive" as const,
                    },
                  },
                ],
              },
            ]),
        {
          profile: {
            fullName: { contains: query.search, mode: "insensitive" as const },
          },
        },
        {
          profile: {
            occupation: {
              contains: query.search,
              mode: "insensitive" as const,
            },
          },
        },
      ];
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limitNum,
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
          profile: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      users: ([Role.ADMIN, Role.SUPER_ADMIN] as Role[]).includes(userRole)
        ? users
        : users.map(publicUser),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    };
  }

  async updateUserStatus(
    targetUserId: string,
    dto: UpdateUserStatusDto,
    actorId: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
    });
    if (!user) {
      throw new NotFoundException("User not found.");
    }

    const isApproval = dto.status === UserStatus.APPROVED;

    const updatedUser = await this.prisma.$transaction(
      async (tx) => {
        await this.authorizeAdminControl(tx, actorId, targetUserId);
        const result = await tx.user.update({
          where: { id: targetUserId },
          data: {
            status: dto.status,
            emailVerified: isApproval ? true : undefined,
            profile: {
              update: {
                verifiedAlumni: isApproval ? true : undefined,
              },
            },
          },
          include: { profile: true },
        });
        await tx.actorAuditLog.create({
          data: {
            actorId,
            action: `USER_STATUS_UPDATE_${dto.status}`,
            targetType: "User",
            targetId: targetUserId,
            note: dto.note || `User status changed to ${dto.status}`,
          },
        });
        return result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return {
      message: `User status updated to ${dto.status}.`,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        emailVerified: updatedUser.emailVerified,
        role: updatedUser.role,
        status: updatedUser.status,
        profile: updatedUser.profile,
      },
    };
  }

  async updateUserRole(
    targetUserId: string,
    dto: UpdateUserRoleDto,
    actorId: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
    });
    if (!user) {
      throw new NotFoundException("User not found.");
    }

    const updatedUser = await this.prisma.$transaction(
      async (tx) => {
        const actor = await tx.user.findUnique({ where: { id: actorId } });
        if (
          actor?.role !== Role.SUPER_ADMIN ||
          actor.status !== UserStatus.APPROVED
        )
          throw new ForbiddenException(
            "Only super administrators can assign roles.",
          );
        if (!([Role.MEMBER, Role.ADMIN] as Role[]).includes(dto.role))
          throw new ForbiddenException("Only MEMBER or ADMIN may be assigned.");
        await this.protectSuperAdmin(tx, targetUserId);
        const result = await tx.user.update({
          where: { id: targetUserId },
          data: { role: dto.role },
          include: { profile: true },
        });
        await tx.actorAuditLog.create({
          data: {
            actorId,
            action: `USER_ROLE_UPDATE_${dto.role}`,
            targetType: "User",
            targetId: targetUserId,
            note: `User role updated to ${dto.role}`,
          },
        });
        return result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return {
      message: `User role updated to ${dto.role}.`,
      user: {
        id: updatedUser.id,
        role: updatedUser.role,
      },
    };
  }

  async deleteUser(id: string, actorId: string) {
    await this.prisma.$transaction(
      async (tx) => {
        await this.authorizeAdminControl(tx, actorId, id);
        await tx.actorAuditLog.create({
          data: {
            actorId,
            action: "USER_DELETED",
            targetType: "User",
            targetId: id,
          },
        });
        await tx.user.delete({ where: { id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return { message: "User deleted successfully." };
  }

  async updateMyProfile(userId: string, data: UpdateProfileDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundException("User not found.");
    }

    const {
      fullName,
      batchYear,
      rollNumber,
      bio,
      photoUrl,
      coverPhotoUrl,
      occupation,
      organization,
      city,
      country,
      skills,
      linkedinUrl,
      facebookUrl,
      isMentor,
      phone,
      hidePhone,
      hideEmail,
    } = data;

    const parsedSkills = Array.isArray(skills) ? skills : undefined;

    await this.prisma.profile.upsert({
      where: { userId },
      create: {
        userId,
        fullName: fullName || "Alumni Member",
        batchYear: batchYear ? Number(batchYear) : 2020,
        rollNumber,
        bio,
        photoUrl,
        coverPhotoUrl,
        occupation,
        organization,
        city,
        country,
        skills: parsedSkills || [],
        linkedinUrl,
        facebookUrl,
        isMentor: isMentor,
        phone,
        hidePhone: hidePhone !== undefined ? hidePhone : true,
        hideEmail: hideEmail !== undefined ? hideEmail : true,
      },
      update: {
        fullName: fullName !== undefined ? fullName : undefined,
        batchYear: batchYear ? Number(batchYear) : undefined,
        rollNumber: rollNumber !== undefined ? rollNumber : undefined,
        bio: bio !== undefined ? bio : undefined,
        photoUrl: photoUrl !== undefined ? photoUrl : undefined,
        coverPhotoUrl: coverPhotoUrl !== undefined ? coverPhotoUrl : undefined,
        occupation: occupation !== undefined ? occupation : undefined,
        organization: organization !== undefined ? organization : undefined,
        city: city !== undefined ? city : undefined,
        country: country !== undefined ? country : undefined,
        skills: parsedSkills !== undefined ? parsedSkills : undefined,
        linkedinUrl: linkedinUrl !== undefined ? linkedinUrl : undefined,
        facebookUrl: facebookUrl !== undefined ? facebookUrl : undefined,
        isMentor: isMentor !== undefined ? isMentor : undefined,
        phone: phone !== undefined ? phone : undefined,
        hidePhone: hidePhone !== undefined ? hidePhone : undefined,
        hideEmail: hideEmail !== undefined ? hideEmail : undefined,
      },
    });

    const updatedUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        profile: true,
      },
    });

    return {
      message: "Profile updated successfully.",
      user: updatedUser,
    };
  }
}
