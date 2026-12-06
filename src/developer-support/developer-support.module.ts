import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Module,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { Transform } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { DeveloperSupportStatus, Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthModule } from "../auth/auth.module";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { GetUser } from "../auth/decorators/get-user.decorator";
import { PageQueryDto } from "../common/query.dto";
import { pagination } from "../common/pagination";

export class CreateDeveloperSupportDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsInt()
  @Min(1)
  @Max(100000)
  amount: number;

  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(/^[A-Z0-9]{10}$/)
  transactionId: string;
}

export class ReviewDeveloperSupportDto {
  @IsIn([DeveloperSupportStatus.VERIFIED, DeveloperSupportStatus.REJECTED])
  status: DeveloperSupportStatus;
}

@Controller("api/developer-support")
export class DeveloperSupportController {
  constructor(private prisma: PrismaService) {}

  @Post()
  async create(@Body() dto: CreateDeveloperSupportDto) {
    const record = await this.prisma.developerSupport.create({ data: dto });
    return { id: record.id, status: record.status };
  }

  @Get("summary")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  async summary() {
    const groups = await this.prisma.developerSupport.groupBy({
      by: ["status"],
      _sum: { amount: true },
      _count: { _all: true },
    });
    return groups.map((group) => ({
      status: group.status,
      amount: group._sum.amount || 0,
      count: group._count._all,
    }));
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  findAll(@Query() query: PageQueryDto) {
    const { skip, limitNum } = pagination(query.page, query.limit);
    return this.prisma.developerSupport.findMany({
      skip,
      take: limitNum,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  review(
    @Param("id") id: string,
    @Body() dto: ReviewDeveloperSupportDto,
    @GetUser("userId") actorId: string,
  ) {
    if (!["VERIFIED", "REJECTED"].includes(dto.status)) {
      throw new BadRequestException("Choose Verify or Reject.");
    }
    return this.prisma.$transaction(async (tx) => {
      // Match pending status in the write so concurrent reviews cannot alter history.
      const where = { id, status: DeveloperSupportStatus.PENDING };
      const record =
        dto.status === DeveloperSupportStatus.REJECTED
          ? await tx.developerSupport.delete({ where })
          : await tx.developerSupport.update({
              where,
              data: { status: DeveloperSupportStatus.VERIFIED },
            });
      await tx.actorAuditLog.create({
        data: {
          actorId,
          action: `DEVELOPER_SUPPORT_${dto.status}`,
          targetType: "DeveloperSupport",
          targetId: id,
        },
      });
      return dto.status === DeveloperSupportStatus.REJECTED
        ? { id: record.id, deleted: true }
        : record;
    });
  }
}

@Module({
  imports: [AuthModule],
  controllers: [DeveloperSupportController],
})
export class DeveloperSupportModule {}
