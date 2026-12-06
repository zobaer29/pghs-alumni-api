import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { Type, Transform } from "class-transformer";
import {
  IsIn,
  IsArray,
  ArrayMaxSize,
  IsInt,
  Min,
  Max,
  ValidateNested,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";
import { Role } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { GetUser } from "../auth/decorators/get-user.decorator";
import { cleanHtml } from "../common/html";
import { pagination } from "../common/pagination";
import { PageQueryDto } from "../common/query.dto";

class CategoryParams {
  @IsIn(["night-tournament", "reunion", "iftar"])
  category: string;
}
class PostParams extends CategoryParams {
  @IsString()
  @MaxLength(100)
  id: string;
}
class TournamentPhotoDto {
  @IsUrl({
    protocols: ["http", "https"],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(2048)
  url: string;

  @IsIn(["winner", "runner-up", "organizer", "batch", "moment"])
  kind: string;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1950)
  @Max(2100)
  batchYear?: number | null;

  @IsString()
  @MaxLength(200)
  caption: string;
}

class SignaturePostDto {
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1950)
  @Max(2100)
  tournamentYear?: number | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => TournamentPhotoDto)
  photos?: TournamentPhotoDto[];

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80000)
  description: string;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({
    protocols: ["http", "https"],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(2048)
  coverUrl?: string | null;
}

class SignatureQuery extends PageQueryDto {
  @ValidateIf((_, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1950)
  @Max(2100)
  year?: number;
}

const photoData = (photos?: TournamentPhotoDto[]) =>
  photos?.map((photo) => ({
    url: photo.url,
    kind: photo.kind,
    caption: photo.caption,
    batchYear: photo.batchYear ?? null,
  }));

@Controller("api/signature-events/:category/posts")
export class SignaturePostsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list(@Param() params: CategoryParams, @Query() query: SignatureQuery) {
    const { skip, limitNum } = pagination(query.page, query.limit);
    const posts = await this.prisma.signaturePost.findMany({
      where: {
        category: params.category,
        ...(query.year ? { tournamentYear: query.year } : {}),
      },
      skip,
      take: limitNum + 1,
      orderBy: [
        { tournamentYear: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
        { id: "desc" },
      ],
    });
    const editions = await this.prisma.signaturePost.findMany({
      where: { category: params.category, tournamentYear: { not: null } },
      select: { tournamentYear: true },
      distinct: ["tournamentYear"],
      orderBy: { tournamentYear: "desc" },
    });
    return {
      years: editions.map((edition) => edition.tournamentYear),
      posts: posts
        .slice(0, limitNum)
        .map((post) => ({ ...post, description: cleanHtml(post.description) })),
      hasMore: posts.length > limitNum,
    };
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  create(
    @Param() params: CategoryParams,
    @Body() body: SignaturePostDto,
    @GetUser("userId") userId: string,
  ) {
    return this.prisma.signaturePost.create({
      data: {
        ...body,
        photos: photoData(body.photos),
        category: params.category,
        description: cleanHtml(body.description),
        createdById: userId,
      },
    });
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async update(@Param() params: PostParams, @Body() body: SignaturePostDto) {
    const result = await this.prisma.signaturePost.updateMany({
      where: { id: params.id, category: params.category },
      data: {
        ...body,
        photos: photoData(body.photos),
        description: cleanHtml(body.description),
      },
    });
    if (!result.count) throw new NotFoundException("Post not found.");
    return { updated: true };
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async remove(@Param() params: PostParams) {
    const result = await this.prisma.signaturePost.deleteMany({
      where: { id: params.id, category: params.category },
    });
    if (!result.count) throw new NotFoundException("Post not found.");
    return { deleted: true };
  }
}
