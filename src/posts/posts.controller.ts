import { FeedQueryDto, PageQueryDto } from "../common/query.dto";
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import { PostsService } from "./posts.service";
import { CreatePostDto, ReviewPostDto, UpdatePostDto } from "./dto/post.dto";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { ApprovedGuard } from "../auth/guards/approved.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { GetUser } from "../auth/decorators/get-user.decorator";
import { Role } from "@prisma/client";

@Controller("api/posts")
@UseGuards(JwtAuthGuard)
export class PostsController {
  constructor(private postsService: PostsService) {}

  @UseGuards(ApprovedGuard)
  @Get()
  async getFeed(
    @GetUser("userId") userId: string,
    @Query() query: FeedQueryDto,
  ) {
    return this.postsService.getFeed(
      userId,
      query.page,
      query.limit,
      query.scope,
    );
  }

  @UseGuards(ApprovedGuard)
  @Post()
  async createPost(
    @Body() dto: CreatePostDto,
    @GetUser("userId") authorId: string,
  ) {
    return this.postsService.createPost(dto, authorId);
  }

  @UseGuards(ApprovedGuard)
  @Patch(":id")
  async updatePost(
    @Param("id") id: string,
    @Body() dto: UpdatePostDto,
    @GetUser("userId") actorId: string,
    @GetUser("role") actorRole: Role,
  ) {
    return this.postsService.updatePost(id, dto, actorId, actorRole);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Get("moderation")
  async getModerationQueue(@Query() query: PageQueryDto) {
    return this.postsService.getModerationQueue(query.page, query.limit);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(":id/review")
  async reviewPost(
    @Param("id") id: string,
    @Body() dto: ReviewPostDto,
    @GetUser("userId") reviewerId: string,
  ) {
    return this.postsService.reviewPost(id, dto, reviewerId);
  }

  @Delete(":id")
  async deletePost(
    @Param("id") id: string,
    @GetUser("userId") actorId: string,
    @GetUser("role") actorRole: Role,
  ) {
    return this.postsService.deletePost(id, actorId, actorRole);
  }
}
