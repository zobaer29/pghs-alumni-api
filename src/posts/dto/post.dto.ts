import { Transform } from "class-transformer";
import {
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
  MaxLength,
  IsUrl,
} from "class-validator";
import { PostStatus } from "@prisma/client";

export class CreatePostDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  content: string;

  @IsOptional()
  @Transform(({ value }) => (value === "" ? null : value))
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  imageUrl?: string;
}

export class UpdatePostDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  content: string;

  @IsOptional()
  @Transform(({ value }) => (value === "" ? null : value))
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  imageUrl?: string;
}

export class ReviewPostDto {
  @IsEnum(PostStatus)
  status: PostStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNote?: string;
}
