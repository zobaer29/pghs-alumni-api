import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { PostStatus, Role } from "@prisma/client";
import { CreatePostDto, ReviewPostDto, UpdatePostDto } from "./dto/post.dto";

import { pagination } from "../common/pagination";
import { publicUser } from "../common/privacy";

@Injectable()
export class PostsService {
  constructor(private prisma: PrismaService) {}

  async createPost(dto: CreatePostDto, authorId: string) {
    const author = await this.prisma.user.findUnique({
      where: { id: authorId },
      include: { profile: true },
    });

    if (!author) {
      throw new NotFoundException("User not found.");
    }

    // Auto-approve rule: Verified Alumni or Admin
    const isAutoApproved =
      author.profile?.verifiedAlumni || author.role === Role.ADMIN;

    const initialStatus = isAutoApproved
      ? PostStatus.APPROVED
      : PostStatus.PENDING;

    const post = await this.prisma.post.create({
      data: {
        authorId,
        content: dto.content,
        imageUrl: dto.imageUrl || null,
        status: initialStatus,
      },
      include: {
        author: {
          select: {
            id: true,
            role: true,
            profile: true,
          },
        },
      },
    });

    return {
      message: isAutoApproved
        ? "Post published successfully."
        : "Post submitted successfully and is pending admin review.",
      post: { ...post, author: publicUser(post.author) },
      autoApproved: isAutoApproved,
    };
  }

  async getFeed(
    currentUserId: string,
    page: number | string = 1,
    limit: number | string = 10,
    scope: "all" | "mine" = "all",
  ) {
    const bounds = pagination(page, limit);
    page = bounds.pageNum;
    limit = bounds.limitNum;
    const skip = bounds.skip;
    const where =
      scope === "mine"
        ? { authorId: currentUserId }
        : { status: PostStatus.APPROVED };

    const [posts, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          author: {
            select: {
              id: true,
              role: true,
              profile: true,
            },
          },
        },
      }),
      this.prisma.post.count({ where }),
    ]);

    return {
      posts: posts.map((post) => ({
        ...post,
        author: publicUser(post.author),
      })),
      scope,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updatePost(
    id: string,
    dto: UpdatePostDto,
    actorId: string,
    actorRole: Role,
  ) {
    const post = await this.prisma.post.findUnique({
      where: { id },
      include: { author: { include: { profile: true } } },
    });

    if (!post) {
      throw new NotFoundException("Post not found.");
    }

    if (actorRole !== Role.ADMIN && post.authorId !== actorId) {
      throw new ForbiddenException(
        "You do not have permission to edit this post.",
      );
    }

    const isAutoApproved =
      post.author.profile?.verifiedAlumni || actorRole === Role.ADMIN;
    const updatedPost = await this.prisma.post.update({
      where: { id },
      data: {
        content: dto.content,
        ...(dto.imageUrl !== undefined
          ? { imageUrl: dto.imageUrl || null }
          : {}),
        status: isAutoApproved ? PostStatus.APPROVED : PostStatus.PENDING,
        reviewedById: isAutoApproved ? post.reviewedById : null,
        reviewNote: isAutoApproved ? post.reviewNote : null,
      },
      include: {
        author: { select: { id: true, role: true, profile: true } },
      },
    });

    return {
      message: isAutoApproved
        ? "Post updated successfully."
        : "Post updated and submitted for admin review.",
      post: { ...updatedPost, author: publicUser(updatedPost.author) },
    };
  }

  async getModerationQueue(
    page: number | string = 1,
    limit: number | string = 20,
  ) {
    const bounds = pagination(page, limit);
    page = bounds.pageNum;
    limit = bounds.limitNum;
    const skip = bounds.skip;

    const [posts, total] = await Promise.all([
      this.prisma.post.findMany({
        where: { status: PostStatus.PENDING },
        skip,
        take: limit,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          author: {
            select: {
              id: true,
              email: true,
              role: true,
              profile: true,
            },
          },
        },
      }),
      this.prisma.post.count({ where: { status: PostStatus.PENDING } }),
    ]);

    return {
      posts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async reviewPost(
    targetPostId: string,
    dto: ReviewPostDto,
    reviewerId: string,
  ) {
    const post = await this.prisma.post.findUnique({
      where: { id: targetPostId },
    });
    if (!post) {
      throw new NotFoundException("Post not found.");
    }

    const updatedPost = await this.prisma.$transaction(async (tx) => {
      const result = await tx.post.update({
        where: { id: targetPostId },
        data: {
          status: dto.status,
          reviewedById: reviewerId,
          reviewNote: dto.reviewNote,
        },
      });
      await tx.actorAuditLog.create({
        data: {
          actorId: reviewerId,
          action: `POST_${dto.status}`,
          targetType: "Post",
          targetId: targetPostId,
          note: dto.reviewNote || `Post review decision: ${dto.status}`,
        },
      });
      return result;
    });

    return {
      message: `Post marked as ${dto.status}.`,
      post: updatedPost,
    };
  }

  async deletePost(id: string, actorId: string, actorRole: Role) {
    const post = await this.prisma.post.findUnique({ where: { id } });
    if (!post) {
      throw new NotFoundException("Post not found.");
    }

    if (actorRole !== Role.ADMIN && post.authorId !== actorId) {
      throw new ForbiddenException(
        "You do not have permission to delete this post.",
      );
    }

    await this.prisma.post.delete({ where: { id } });
    return { message: "Post deleted successfully." };
  }
}
