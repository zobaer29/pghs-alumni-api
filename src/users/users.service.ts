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

  private async protectLastAdmin(tx: Prisma.TransactionClient, userId: string) {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (user?.role === Role.ADMIN && user.status === UserStatus.APPROVED) {
      const admins = await tx.user.count({
        where: { role: Role.ADMIN, status: UserStatus.APPROVED },
      });
      if (admins <= 1)
        throw new ForbiddenException(
          "At least one approved administrator must remain.",
        );
    }
  }

  async getUsers(query: UsersQueryDto, userRole: Role) {
    const { pageNum, limitNum, skip } = pagination(query.page, query.limit);

    const where: Prisma.UserWhereInput = {};

    if (query.status) {
      if (userRole === Role.ADMIN) {
        where.status = query.status;
      } else {
        where.status = UserStatus.APPROVED;
      }
    } else if (userRole !== Role.ADMIN) {
      where.status = UserStatus.APPROVED;
    }

    if (query.batchYear) {
      where.profile = {
        batchYear: Number(query.batchYear),
      };
    }

    if (query.search) {
      where.OR = [
        ...(userRole === Role.ADMIN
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
      users: userRole === Role.ADMIN ? users : users.map(publicUser),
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
        if (dto.status !== UserStatus.APPROVED)
          await this.protectLastAdmin(tx, targetUserId);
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
        if (dto.role !== Role.ADMIN)
          await this.protectLastAdmin(tx, targetUserId);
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
        await this.protectLastAdmin(tx, id);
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
